import { NullEngine, Scene, VertexBuffer } from '@babylonjs/core';
import { WaterMeshFactory, type IWaterMesh } from './WaterMeshFactory';
import { sampleLakeWaterMeshHeight } from '../lake/LakeWaterMesh';

describe('WaterMeshFactory contracts', () => {
  test('IWaterMesh base contract shape is stable', () => {
    const meshConfig: IWaterMesh = {
      meshType: 'groundStandard',
      width: 3000,
      height: 3000,
      subdivisions: 256,
    };

    expect(meshConfig.width).toBeGreaterThan(0);
    expect(meshConfig.height).toBeGreaterThan(0);
    expect(meshConfig.subdivisions).toBeGreaterThan(0);
  });

  test('needsMeshRecreation compares metadata mesh types', () => {
    const currentMesh = {
      metadata: {
        waterMeshType: 'groundStandard',
      },
    } as any;

    expect(WaterMeshFactory.needsMeshRecreation(currentMesh, 'lake')).toBe(true);
  });

  test('needsMeshRecreation defaults unknown metadata to groundStandard', () => {
    const currentMesh = { metadata: {} } as any;

    expect(WaterMeshFactory.needsMeshRecreation(currentMesh, 'lake')).toBe(true);
  });

  test('the source lake reach is not adaptively replaced by an old rectangular grid', () => {
    const currentMesh = {
      metadata: {
        waterMeshType: 'groundAdaptive',
        waterAdaptiveTier: 'mid',
      },
    } as any;

    expect(
      WaterMeshFactory.needsAdaptiveRetier(currentMesh, 'lake', { x: 0, y: 40, z: 0 })
    ).toBe(false);

    expect(
      WaterMeshFactory.needsAdaptiveRetier(currentMesh, 'lake', { x: 320, y: 80, z: 260 })
    ).toBe(false);
  });

  test('builds the source lake reach stations and tiled shoreline geometry', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const mesh = WaterMeshFactory.createWaterMesh('lake', scene);
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
    expect(mesh.metadata.waterMeshType).toBe('lakeReach');
    expect(mesh.getTotalVertices()).toBe(82659);
    expect(mesh.getIndices()!.length).toBe(483840);
    const indices = mesh.getIndices()!;
    const displacement = (x: number, z: number) => 0.1 * Math.sin(x * 0.2 + z);
    for (const index of [300, 24000, 90000, 180000, 300000, 400000]) {
      const vertices = [indices[index], indices[index + 1], indices[index + 2]]
        .map(i => ({ x: positions[i * 3], y: positions[i * 3 + 1], z: positions[i * 3 + 2] }));
      const weights = [0.2, 0.3, 0.5];
      const x = vertices.reduce((sum, vertex, i) => sum + vertex.x * weights[i], 0);
      const z = vertices.reduce((sum, vertex, i) => sum + vertex.z * weights[i], 0);
      const expected = vertices.reduce((sum, vertex, i) =>
        sum + (vertex.y + displacement(vertex.x, vertex.z)) * weights[i], 0);
      expect(sampleLakeWaterMeshHeight(x, z, displacement)).toBeCloseTo(expected, 4);
    }
    expect(positions[0]).toBeCloseTo(-14.191635289495107, 5);
    expect(positions[1]).toBeCloseTo(-6.176, 5);
    expect(positions[2]).toBeCloseTo(160, 5);
    const lakeEnd = (60909 - 1) * 3;
    expect(positions[lakeEnd]).toBeCloseTo(92.09325697397435, 5);
    expect(positions[lakeEnd + 1]).toBeCloseTo(-6.182, 5);
    expect(positions[lakeEnd + 2]).toBeCloseTo(328, 5);
    expect(positions[60909 * 3 + 2]).toBeCloseTo(96, 5);
    expect(positions[positions.length - 1]).toBeCloseTo(160, 5);
    expect(WaterMeshFactory.needsMeshRecreation(mesh, 'lake')).toBe(false);
    expect(WaterMeshFactory.needsAdaptiveRetier(mesh, 'lake', { x: 0, y: 1, z: 0 })).toBe(false);
    scene.dispose();
    engine.dispose();
  });
});
