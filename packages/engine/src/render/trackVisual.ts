import {
  buildTrackMesh,
  type TrackDefinition,
  type TrackMeshSection,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";

/**
 * Placeholder circuit rendering. It consumes the same `buildTrackMesh`
 * triangles as the collider so the visual surface and the driven surface
 * cannot drift apart. Final art from B will replace the materials, not the
 * sampled centreline or the sM mapping.
 */
export function createTrackVisual(track: TrackDefinition): THREE.Group {
  const group = new THREE.Group();
  group.name = `track-${track.id}`;
  const mesh = buildTrackMesh(track);

  for (const section of mesh.road) {
    group.add(createStyledSectionMesh(section));
  }
  for (const section of mesh.runoff) {
    group.add(createStyledSectionMesh(section));
  }
  for (const section of mesh.kerbs) {
    group.add(createSectionMesh(section, 0xb84b3e, 0.24, 0.88));
  }
  for (const section of mesh.pitLane) {
    const pit = createSectionMesh(section, 0x4b4f55, 0.08, 0.95);
    pit.name = "track-pit-lane";
    group.add(pit);
  }
  for (const section of mesh.pitBoxes) {
    const box = createSectionMesh(section, 0xe9e4d6, 0.12, 0.82);
    box.name = "track-pit-boxes";
    box.castShadow = false;
    box.renderOrder = 1;
    group.add(box);
  }
  for (const section of mesh.walls) {
    group.add(createSectionMesh(section, 0xb9b4a7, 0.18, 0.8));
  }

  return group;
}

interface SurfaceStyle {
  readonly color: number;
  readonly emissiveIntensity: number;
  readonly roughness: number;
}

function createStyledSectionMesh(section: TrackMeshSection): THREE.Mesh {
  const style = surfaceStyle(section.surface);
  return createSectionMesh(
    section,
    style.color,
    style.emissiveIntensity,
    style.roughness,
  );
}

function surfaceStyle(
  surface: Parameters<typeof createSectionMesh>[0]["surface"],
): SurfaceStyle {
  switch (surface) {
    case "wetAsphalt":
      return { color: 0x1e2b37, emissiveIntensity: 0.06, roughness: 0.45 };
    case "gravel":
      return { color: 0x9b8b6a, emissiveIntensity: 0.04, roughness: 1 };
    case "dirt":
      return { color: 0x6c583d, emissiveIntensity: 0.03, roughness: 1 };
    case "grass":
      return { color: 0x3f6b39, emissiveIntensity: 0.03, roughness: 1 };
    case "concrete":
      return { color: 0xa7a49c, emissiveIntensity: 0.08, roughness: 0.86 };
    case "kerb":
      return { color: 0xb84b3e, emissiveIntensity: 0.12, roughness: 0.82 };
    case "asphalt":
    default:
      return { color: 0x363b42, emissiveIntensity: 0.16, roughness: 0.92 };
  }
}

function createSectionMesh(
  section: TrackMeshSection,
  color: number,
  emissiveIntensity: number,
  roughness: number,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(section.mesh.positions, 3),
  );
  geometry.setAttribute(
    "uv",
    new THREE.BufferAttribute(section.mesh.uvs, 2),
  );
  geometry.setIndex(new THREE.BufferAttribute(section.mesh.indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `track-${section.surface}`;
  mesh.castShadow = section.surface !== "asphalt";
  mesh.receiveShadow = true;
  return mesh;
}
