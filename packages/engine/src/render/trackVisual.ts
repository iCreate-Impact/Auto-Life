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
    group.add(
      createSectionMesh(section, 0x363b42, 0.16, 0.92),
    );
  }
  for (const section of mesh.kerbs) {
    group.add(createSectionMesh(section, 0xb84b3e, 0.24, 0.88));
  }
  for (const section of mesh.walls) {
    group.add(createSectionMesh(section, 0xb9b4a7, 0.18, 0.8));
  }

  return group;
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
