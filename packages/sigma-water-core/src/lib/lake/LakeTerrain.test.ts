import { NullEngine, Scene, StandardMaterial, VertexBuffer } from '@babylonjs/core';
import { createLakeTerrain, createTerrainSampler } from './LakeTerrain';
import { center, ground, level, terrainHeight, width } from './LakeWorld';

test('builds the source bed grid with a submerged lake floor and upward-facing normals', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const mesh = createLakeTerrain(scene, '/shore.webp', '/bed.webp');
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const indices = mesh.getIndices()!;

  expect(positions[2]).toBe(-298);
  expect(positions[0]).toBeCloseTo(center(-298) - width(-298) - 204, 4);
  expect(indices.slice(0, 6)).toEqual([0, 1, 93, 1, 94, 93]);

  const columns = 93;
  let lakeCenter = -1;
  for (let vertex = 46; vertex < positions.length / 3; vertex += columns) {
    if (positions[vertex * 3 + 2] >= 180) {
      lakeCenter = vertex;
      break;
    }
  }
  expect(lakeCenter).toBeGreaterThan(0);
  const x = positions[lakeCenter * 3];
  const y = positions[lakeCenter * 3 + 1];
  const z = positions[lakeCenter * 3 + 2];
  expect(y).toBeCloseTo(ground(x, z), 4);
  expect(y).toBeLessThan(level(z));
  expect(normals[lakeCenter * 3 + 1]).toBeGreaterThan(0);
  const stages = mesh.getVerticesData('lakeStage')!;
  expect(stages[lakeCenter]).toBeCloseTo(level(z), 4);
  const material = mesh.material as StandardMaterial;
  expect(material.getActiveTextures().map(texture => texture.name)).toEqual(
    expect.arrayContaining(['/shore.webp', '/bed.webp'])
  );

  const sample = createTerrainSampler(mesh);
  expect(sample(x, z)).toBeCloseTo(y, 4);
  const a = lakeCenter * 3;
  const b = (lakeCenter + 1) * 3;
  expect(sample((positions[a] + positions[b]) / 2, z))
    .toBeCloseTo((positions[a + 1] + positions[b + 1]) / 2, 4);
  expect(sample(0, 400)).toBeCloseTo(terrainHeight(0, 400), 10);

  scene.dispose();
  engine.dispose();
});
