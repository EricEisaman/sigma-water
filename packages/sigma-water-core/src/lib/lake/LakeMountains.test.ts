import { NullEngine, Scene, VertexBuffer } from '@babylonjs/core';
import { createLakeMountains } from './LakeMountains';

test('builds textured, finite granite massifs around the lake', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const mesh = createLakeMountains(scene, '/assets/lake-terrain/rock_boulder_dry_diff.webp');
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind)!;
  expect(mesh.getTotalVertices()).toBeGreaterThan(20000);
  expect(positions.every(Number.isFinite)).toBe(true);
  expect(normals.every(Number.isFinite)).toBe(true);
  expect(uvs.length).toBe(mesh.getTotalVertices() * 2);
  const bounds = mesh.getBoundingInfo().boundingBox;
  expect(bounds.minimum.x).toBeLessThan(-200);
  expect(bounds.maximum.x).toBeGreaterThan(200);
  expect(bounds.maximum.y).toBeGreaterThan(100);
  expect(bounds.maximum.z).toBeGreaterThan(400);
  expect(mesh.isPickable).toBe(false);
  scene.dispose();
  engine.dispose();
});
