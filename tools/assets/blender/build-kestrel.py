"""
Build the Kestrel 240 car LODs in Blender and export source GLBs.

Run through tools/assets/scripts/build-kestrel.mjs, which supplies a JSON build
config, generated paint/livery textures, and the output directory. The script is
intentionally deterministic: no random numbers, no Date/time calls, and no
external assets beyond the generated textures.

Car-local frame (also the glTF frame): +X left, +Y up, +Z forward.
Blender frame: +X right, +Y forward, +Z up. The glTF exporter maps
Blender (x, y, z) to glTF (x, z, -y), so car_to_blender() is the inverse:
(x, y, z)_car -> (x, -z, y)_blender.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

TAU = math.pi * 2.0

# Body cross-sections in car coordinates. Each row is
# (zM, halfWidthM, bottomYM, topYM). The shell is a rounded superellipse loft.
BODY_STATIONS = [
    (-2.00, 0.48, -0.04, 0.08),
    (-1.94, 0.62, -0.12, 0.14),
    (-1.80, 0.72, -0.18, 0.18),
    (-1.55, 0.77, -0.21, 0.20),
    (-1.10, 0.78, -0.22, 0.21),
    (-0.50, 0.78, -0.22, 0.21),
    (0.10, 0.77, -0.22, 0.21),
    (0.70, 0.76, -0.21, 0.20),
    (1.20, 0.74, -0.19, 0.18),
    (1.60, 0.70, -0.15, 0.15),
    (1.85, 0.60, -0.10, 0.10),
    (2.00, 0.44, -0.03, 0.05),
]

GLASS_STATIONS = [
    (-1.05, 0.50, 0.16, 0.30),
    (-0.80, 0.58, 0.16, 0.44),
    (-0.40, 0.62, 0.16, 0.52),
    (0.10, 0.62, 0.16, 0.53),
    (0.55, 0.58, 0.16, 0.48),
    (0.90, 0.50, 0.16, 0.30),
]

LOD_SETTINGS = {
    0: {
        "body_subdiv": 2,
        "glass_subdiv": 2,
        "body_segments": 32,
        "glass_segments": 24,
        "wheel_segments": 64,
        "wheel_bevel_segments": 2,
        "rim_segments": 48,
        "spoke_count": 5,
        "flare_segments": 16,
        "flare_tube_segments": 6,
    },
    1: {
        "body_subdiv": 1,
        "glass_subdiv": 1,
        "body_segments": 24,
        "glass_segments": 16,
        "wheel_segments": 32,
        "wheel_bevel_segments": 1,
        "rim_segments": 24,
        "spoke_count": 5,
        "flare_segments": 10,
        "flare_tube_segments": 4,
    },
    2: {
        "body_subdiv": 0,
        "glass_subdiv": 0,
        "body_segments": 16,
        "glass_segments": 12,
        "wheel_segments": 16,
        "wheel_bevel_segments": 0,
        "rim_segments": 12,
        "spoke_count": 3,
        "flare_segments": 6,
        "flare_tube_segments": 3,
    },
}


def parse_args() -> tuple[str, str]:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args(argv)
    return args.config, args.out_dir


def car_to_blender(point):
    x, y, z = point
    return (x, -z, y)


def make_material(
    name,
    base_color,
    metallic,
    roughness,
    texture_path=None,
    double_sided=False,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        raise RuntimeError(f"{name}: Principled BSDF node missing")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if texture_path:
        image = bpy.data.images.load(texture_path, check_existing=False)
        image.colorspace_settings.name = "sRGB"
        texture = nodes.new("ShaderNodeTexImage")
        texture.name = f"{name}-base-color"
        texture.image = image
        links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def apply_modifier(obj, modifier_name):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier_name)
    obj.select_set(False)


def add_subsurf(obj, levels):
    if levels <= 0:
        return
    modifier = obj.modifiers.new("Subdivision", "SUBSURF")
    modifier.levels = levels
    modifier.render_levels = levels
    apply_modifier(obj, modifier.name)


def add_bevel(obj, width, segments):
    if segments <= 0 or width <= 0:
        return
    modifier = obj.modifiers.new("Bevel", "BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"
    apply_modifier(obj, modifier.name)


def make_mesh_object(
    name,
    verts_car,
    faces,
    material,
    uvs=None,
    smooth=True,
    matrix=None,
):
    mesh = bpy.data.meshes.new(name)
    verts_blender = [car_to_blender(vertex) for vertex in verts_car]
    mesh.from_pydata(verts_blender, [], faces)
    mesh.validate(verbose=False)
    mesh.update(calc_edges=True)

    if uvs is not None:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for polygon in mesh.polygons:
            for loop_index in polygon.loop_indices:
                vertex_index = mesh.loops[loop_index].vertex_index
                uv_layer.data[loop_index].uv = uvs[vertex_index]

    for polygon in mesh.polygons:
        polygon.use_smooth = smooth

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    if matrix is not None:
        obj.matrix_world = matrix
    return obj


def add_box(
    name,
    center_car,
    size_car,
    material,
    rotation_x=0.0,
    uvs=None,
    smooth=False,
):
    cx, cy, cz = center_car
    sx, sy, sz = size_car
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    local = [
        (-hx, -hy, -hz),
        (hx, -hy, -hz),
        (hx, hy, -hz),
        (-hx, hy, -hz),
        (-hx, -hy, hz),
        (hx, -hy, hz),
        (hx, hy, hz),
        (-hx, hy, hz),
    ]
    if rotation_x:
        rot = Matrix.Rotation(rotation_x, 3, "X")
        local = [tuple(rot @ Vector(point)) for point in local]
    verts = [(cx + x, cy + y, cz + z) for x, y, z in local]
    faces = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    return make_mesh_object(name, verts, faces, material, uvs=uvs, smooth=smooth)


def make_loft(name, stations, segments, material, uvs=None, smooth=True):
    verts = []
    vertex_uvs = []
    faces = []
    for station_index, (z, half_width, bottom, top) in enumerate(stations):
        center_y = (top + bottom) * 0.5
        half_height = (top - bottom) * 0.5
        for segment in range(segments):
            angle = TAU * segment / segments
            cos_a = math.cos(angle)
            sin_a = math.sin(angle)
            # A rounded-rectangle superellipse. The exponent keeps the body
            # broad through the doors instead of collapsing to a cylinder.
            x = half_width * math.copysign(abs(cos_a) ** (2.0 / 3.6), cos_a)
            y = center_y + half_height * math.copysign(
                abs(sin_a) ** (2.0 / 3.6), sin_a
            )
            verts.append((x, y, z))
            if uvs is None:
                vertex_uvs.append(
                    (segment / segments, (z + 2.0) / 4.0)
                )
            else:
                vertex_uvs.append(uvs(station_index, segment, x, y, z))

    for station_index in range(len(stations) - 1):
        row = station_index * segments
        next_row = (station_index + 1) * segments
        for segment in range(segments):
            next_segment = (segment + 1) % segments
            faces.append(
                (
                    row + segment,
                    row + next_segment,
                    next_row + next_segment,
                    next_row + segment,
                )
            )

    first = stations[0]
    last = stations[-1]
    first_center = len(verts)
    verts.append((0.0, (first[3] + first[2]) * 0.5, first[0]))
    vertex_uvs.append((0.5, 0.0))
    last_center = len(verts)
    verts.append((0.0, (last[3] + last[2]) * 0.5, last[0]))
    vertex_uvs.append((0.5, 1.0))

    for segment in range(segments):
        next_segment = (segment + 1) % segments
        faces.append((first_center, next_segment, segment))
        last_row = (len(stations) - 1) * segments
        faces.append(
            (last_center, last_row + segment, last_row + next_segment)
        )

    return make_mesh_object(
        name, verts, faces, material, uvs=vertex_uvs, smooth=smooth
    )


def body_station_at(z_m):
    stations = BODY_STATIONS
    if z_m <= stations[0][0]:
        return stations[0]
    if z_m >= stations[-1][0]:
        return stations[-1]
    for index in range(len(stations) - 1):
        current = stations[index]
        following = stations[index + 1]
        if current[0] <= z_m <= following[0]:
            span = following[0] - current[0]
            fraction = 0.0 if span <= 1e-9 else (z_m - current[0]) / span
            return (
                z_m,
                current[1] + (following[1] - current[1]) * fraction,
                current[2] + (following[2] - current[2]) * fraction,
                current[3] + (following[3] - current[3]) * fraction,
            )
    return stations[-1]


def make_side_stripe(name, material, side, z_start, z_end, y_low, y_high):
    steps = 8
    verts = []
    uvs = []
    faces = []
    for index in range(steps + 1):
        fraction = index / steps
        z = z_start + (z_end - z_start) * fraction
        _, half_width, _, _ = body_station_at(z)
        x = side * (half_width + 0.012)
        verts.append((x, y_low, z))
        uvs.append((fraction, 0.18))
        verts.append((x, y_high, z))
        uvs.append((fraction, 0.36))
    for index in range(steps):
        a = index * 2
        b = a + 1
        c = a + 2
        d = a + 3
        if side > 0:
            faces.append((a, c, d, b))
        else:
            faces.append((a, b, d, c))
    return make_mesh_object(
        name, verts, faces, material, uvs=uvs, smooth=False
    )


def make_top_stripe(name, material, z_start, z_end, half_width, v_low, v_high):
    steps = 8
    verts = []
    uvs = []
    faces = []
    for index in range(steps + 1):
        fraction = index / steps
        z = z_start + (z_end - z_start) * fraction
        _, _, _, top = body_station_at(z)
        y = top + 0.008
        verts.append((-half_width, y, z))
        uvs.append((fraction, v_low))
        verts.append((half_width, y, z))
        uvs.append((fraction, v_high))
    for index in range(steps):
        a = index * 2
        b = a + 1
        c = a + 2
        d = a + 3
        faces.append((a, b, d, c))
    return make_mesh_object(
        name, verts, faces, material, uvs=uvs, smooth=False
    )


def make_light_panel(name, material, z, y_low, y_high, x_inner, x_outer, u0, u1, v0, v1, rear=False):
    verts = [
        (x_inner, y_low, z),
        (x_outer, y_low, z),
        (x_outer, y_high, z),
        (x_inner, y_high, z),
    ]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    faces = [(0, 1, 2, 3)] if not rear else [(3, 2, 1, 0)]
    return make_mesh_object(
        name, verts, faces, material, uvs=uvs, smooth=False
    )


def make_half_torus_flare(
    name,
    material,
    center_car,
    major_radius,
    tube_radius,
    side,
    arc_segments,
    tube_segments,
):
    cx, cy, cz = center_car
    verts = []
    faces = []
    for arc_index in range(arc_segments + 1):
        theta = -math.pi * 0.5 + math.pi * arc_index / arc_segments
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        radial_y = cos_t
        radial_z = sin_t
        base_y = cy + major_radius * radial_y
        base_z = cz + major_radius * radial_z
        for tube_index in range(tube_segments):
            phi = TAU * tube_index / tube_segments
            offset = tube_radius * math.cos(phi)
            axis_offset = side * tube_radius * math.sin(phi)
            verts.append(
                (
                    cx + axis_offset,
                    base_y + offset * radial_y,
                    base_z + offset * radial_z,
                )
            )
    for arc_index in range(arc_segments):
        row = arc_index * tube_segments
        next_row = (arc_index + 1) * tube_segments
        for tube_index in range(tube_segments):
            next_tube = (tube_index + 1) % tube_segments
            faces.append(
                (
                    row + tube_index,
                    next_row + tube_index,
                    next_row + next_tube,
                    row + next_tube,
                )
            )
    return make_mesh_object(
        name, verts, faces, material, smooth=True
    )


def join_objects(objects, name):
    if not objects:
        raise RuntimeError(f"join_objects({name}): no objects")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = name
    joined.select_set(False)
    return joined


def make_wheel_tire(name, material, radius, width, segments, bevel_segments):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=width,
    )
    bmesh.ops.rotate(
        bm,
        cent=(0.0, 0.0, 0.0),
        matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"),
        verts=bm.verts,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    add_bevel(obj, min(width * 0.10, 0.028), bevel_segments)
    return obj


def make_wheel_rim(
    name,
    material,
    radius,
    width,
    segments,
    spoke_count,
):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=width,
    )
    bmesh.ops.rotate(
        bm,
        cent=(0.0, 0.0, 0.0),
        matrix=Matrix.Rotation(math.pi * 0.5, 3, "Y"),
        verts=bm.verts,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    barrel = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(barrel)
    barrel.data.materials.append(material)

    spokes = []
    for spoke_index in range(spoke_count):
        angle = TAU * spoke_index / spoke_count
        spoke = add_box(
            f"{name}-spoke-{spoke_index}",
            (0.0, 0.0, 0.0),
            (width * 0.55, radius * 0.95, radius * 0.16),
            material,
            rotation_x=angle,
            smooth=False,
        )
        # Move the spoke out from the hub along the rotated local Y axis.
        # add_box() builds the mesh in car coordinates, so the object
        # translation must use the same frame before Blender converts it.
        offset_car = (
            0.0,
            radius * 0.46 * math.cos(angle),
            radius * 0.46 * math.sin(angle),
        )
        spoke.location = car_to_blender(offset_car)
        spokes.append(spoke)

    hub = add_box(
        f"{name}-hub",
        (0.0, 0.0, 0.0),
        (width * 0.75, radius * 0.30, radius * 0.30),
        material,
        smooth=False,
    )
    return join_objects([barrel, hub, *spokes], name)


def build_wheel(
    wheel_id,
    wheel,
    rest_length,
    materials,
    lod,
    parent_collection,
):
    settings = LOD_SETTINGS[lod]
    hardpoint = wheel["hardpointM"]
    center = (
        hardpoint[0],
        hardpoint[1] - rest_length,
        hardpoint[2],
    )
    empty = bpy.data.objects.new(wheel_id, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.12
    empty.location = car_to_blender(center)
    parent_collection.objects.link(empty)

    tire = make_wheel_tire(
        f"{wheel_id}-tire",
        materials["wheel"],
        wheel["radiusM"],
        wheel["widthM"],
        settings["wheel_segments"],
        settings["wheel_bevel_segments"],
    )
    rim = make_wheel_rim(
        f"{wheel_id}-rim",
        materials["rim"],
        wheel["radiusM"] * 0.62,
        wheel["widthM"] * 0.72,
        settings["rim_segments"],
        settings["spoke_count"],
    )
    for child in (tire, rim):
        child.parent = empty
        child.matrix_parent_inverse = Matrix.Identity(4)
        child.location = (0.0, 0.0, 0.0)
    return empty, tire, rim


def build_lod(config, lod, out_dir):
    settings = LOD_SETTINGS[lod]
    car = config["car"]
    textures = config["textures"]
    rest_length = car["suspensionRestLengthM"]
    palette = car["visual"]["palette"]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    collection = scene.collection

    def color(hex_value):
        value = hex_value.lstrip("#")
        return tuple(int(value[index : index + 2], 16) / 255.0 for index in (0, 2, 4))

    paint_material = make_material(
        "paint",
        color(palette["paint"]),
        0.35,
        0.32,
        texture_path=textures["paint"],
    )
    livery_material = make_material(
        "livery",
        color(palette["livery"]),
        0.05,
        0.45,
        texture_path=textures["livery"],
        double_sided=True,
    )
    trim_material = make_material(
        "trim", color(palette["accent"]), 0.20, 0.62
    )
    glass_material = make_material(
        "glass", (0.018, 0.045, 0.075), 0.45, 0.12
    )
    wheel_material = make_material(
        "wheel", (0.012, 0.014, 0.018), 0.02, 0.90
    )
    rim_material = make_material(
        "rim", (0.58, 0.62, 0.68), 0.82, 0.24
    )
    materials = {
        "paint": paint_material,
        "livery": livery_material,
        "trim": trim_material,
        "glass": glass_material,
        "wheel": wheel_material,
        "rim": rim_material,
    }

    body = make_loft(
        "body",
        BODY_STATIONS,
        settings["body_segments"],
        paint_material,
    )
    add_subsurf(body, settings["body_subdiv"])

    roof = add_box(
        "roof",
        (0.0, 0.535, -0.10),
        (0.52, 0.03, 0.70),
        paint_material,
        uvs=[
            (0.40, 0.45),
            (0.60, 0.45),
            (0.60, 0.60),
            (0.40, 0.60),
            (0.40, 0.45),
            (0.60, 0.45),
            (0.60, 0.60),
            (0.40, 0.60),
        ],
        smooth=False,
    )
    paint = join_objects([body, roof], "body-paint")

    glass = make_loft(
        "glass",
        GLASS_STATIONS,
        settings["glass_segments"],
        glass_material,
    )
    add_subsurf(glass, settings["glass_subdiv"])

    livery_parts = [
        make_side_stripe(
            "livery-left",
            livery_material,
            1,
            -1.25,
            1.35,
            -0.09,
            0.055,
        ),
        make_side_stripe(
            "livery-right",
            livery_material,
            -1,
            -1.25,
            1.35,
            -0.09,
            0.055,
        ),
        make_top_stripe(
            "livery-hood",
            livery_material,
            0.55,
            1.88,
            0.13,
            0.18,
            0.36,
        ),
        make_light_panel(
            "headlight-left",
            livery_material,
            2.006,
            -0.01,
            0.075,
            0.12,
            0.36,
            0.10,
            0.36,
            0.18,
            0.36,
        ),
        make_light_panel(
            "headlight-right",
            livery_material,
            2.006,
            -0.01,
            0.075,
            -0.36,
            -0.12,
            0.10,
            0.36,
            0.18,
            0.36,
        ),
    ]
    livery = join_objects(livery_parts, "body-livery")

    trim_parts = [
        add_box(
            "front-splitter",
            (0.0, -0.24, 1.97),
            (1.30, 0.055, 0.22),
            trim_material,
        ),
        add_box(
            "rear-diffuser",
            (0.0, -0.20, -1.97),
            (1.38, 0.08, 0.22),
            trim_material,
        ),
        add_box(
            "side-skirt-left",
            (0.795, -0.20, 0.0),
            (0.06, 0.06, 2.20),
            trim_material,
        ),
        add_box(
            "side-skirt-right",
            (-0.795, -0.20, 0.0),
            (0.06, 0.06, 2.20),
            trim_material,
        ),
        add_box(
            "rear-wing",
            (0.0, 0.54, -1.90),
            (1.34, 0.045, 0.24),
            trim_material,
        ),
        add_box(
            "rear-wing-support-left",
            (0.54, 0.40, -1.90),
            (0.045, 0.28, 0.08),
            trim_material,
        ),
        add_box(
            "rear-wing-support-right",
            (-0.54, 0.40, -1.90),
            (0.045, 0.28, 0.08),
            trim_material,
        ),
        add_box(
            "mirror-left",
            (0.87, 0.23, 0.56),
            (0.14, 0.07, 0.16),
            trim_material,
        ),
        add_box(
            "mirror-right",
            (-0.87, 0.23, 0.56),
            (0.14, 0.07, 0.16),
            trim_material,
        ),
        add_box(
            "mirror-stalk-left",
            (0.80, 0.20, 0.58),
            (0.10, 0.03, 0.045),
            trim_material,
        ),
        add_box(
            "mirror-stalk-right",
            (-0.80, 0.20, 0.58),
            (0.10, 0.03, 0.045),
            trim_material,
        ),
        add_box(
            "grille",
            (0.0, -0.085, 2.006),
            (0.52, 0.10, 0.025),
            trim_material,
        ),
        add_box(
            "taillight-left",
            (0.24, 0.035, -2.006),
            (0.22, 0.065, 0.02),
            trim_material,
        ),
        add_box(
            "taillight-right",
            (-0.24, 0.035, -2.006),
            (0.22, 0.065, 0.02),
            trim_material,
        ),
        add_box(
            "a-pillar-left",
            (0.55, 0.34, 0.60),
            (0.045, 0.28, 0.055),
            trim_material,
        ),
        add_box(
            "a-pillar-right",
            (-0.55, 0.34, 0.60),
            (0.045, 0.28, 0.055),
            trim_material,
        ),
        add_box(
            "b-pillar-left",
            (0.57, 0.34, -0.72),
            (0.045, 0.28, 0.06),
            trim_material,
        ),
        add_box(
            "b-pillar-right",
            (-0.57, 0.34, -0.72),
            (0.045, 0.28, 0.06),
            trim_material,
        ),
    ]
    for wheel in car["wheels"]:
        center = (
            wheel["hardpointM"][0],
            wheel["hardpointM"][1] - rest_length,
            wheel["hardpointM"][2],
        )
        side = 1 if center[0] > 0 else -1
        trim_parts.append(
            make_half_torus_flare(
                f"flare-{wheel['id']}",
                trim_material,
                (center[0] * 0.965, center[1], center[2]),
                0.40,
                0.028,
                side,
                settings["flare_segments"],
                settings["flare_tube_segments"],
            )
        )
    trim = join_objects(trim_parts, "trim")

    wheel_objects = []
    for wheel in car["wheels"]:
        empty, tire, rim = build_wheel(
            wheel["id"],
            wheel,
            rest_length,
            materials,
            lod,
            collection,
        )
        wheel_objects.extend([empty, tire, rim])

    # Keep all car objects in one hierarchy under a named root so the exported
    # GLB has a stable scene node and the runtime can identify the asset.
    root = bpy.data.objects.new("kestrel-240", None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.2
    collection.objects.link(root)
    for obj in [paint, glass, livery, trim, *wheel_objects]:
        if obj.parent is None:
            obj.parent = root
            obj.matrix_parent_inverse = Matrix.Identity(4)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in [root, paint, glass, livery, trim, *wheel_objects]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root

    os.makedirs(out_dir, exist_ok=True)
    output_path = os.path.join(
        out_dir, f"kestrel-240.lod{lod}.source.glb"
    )
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_draco_mesh_compression_enable=False,
        export_extras=False,
    )
    return output_path


def main():
    config_path, out_dir = parse_args()
    with open(config_path, "r", encoding="utf-8") as handle:
        config = json.load(handle)

    for lod in sorted(LOD_SETTINGS):
        path = build_lod(config, lod, out_dir)
        print(f"KESTREL_EXPORTED lod={lod} path={path}", flush=True)


if __name__ == "__main__":
    main()
