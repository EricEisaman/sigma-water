import { FreeCamera, NullEngine, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { SigmaWater } from './SigmaWater';
import { buildLakeSurfaceAtlasData } from './water/LakeSurfaceAtlas';
import { createLakeLaunch } from '../models/LakeLaunch';

test('switching boat models keeps the current position and resets the height offset', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const water = new SigmaWater({} as HTMLCanvasElement);
  const launch = createLakeLaunch(scene);
  Reflect.set(water, 'scene', scene);
  Reflect.set(water, 'boatModel', launch);
  Reflect.set(water, 'boatRoot', launch.root);
  Reflect.set(water, 'boatMeshes', launch.root.getChildMeshes());
  Reflect.set(water, 'lakeSurfaceAtlasData', buildLakeSurfaceAtlasData());

  try {
    water.updateParameter('boatX', 11.2);
    water.updateParameter('boatZ', 168.2);
    water.updateParameter('boatYOffset', 1);
    launch.root.position = new Vector3(19, launch.root.position.y, 177);

    await water.setBoatModel('lakeKayak');
    let root = Reflect.get(water, 'boatRoot');
    expect(root.position.x).toBeCloseTo(19);
    expect(root.position.z).toBeCloseTo(177);
    expect(water.getDebugParameterValue('boatYOffset')).toBe(0.28);
    expect(root.position.y).toBeCloseTo(Reflect.apply(Reflect.get(water, 'sampleLakeWaterHeight'), water, [19, 177]) + 0.28);

    water.updateParameter('boatYOffset', 0.7);
    expect(root.position.x).toBeCloseTo(19);
    expect(root.position.z).toBeCloseTo(177);
    await water.setBoatModel('lakeLaunch');
    root = Reflect.get(water, 'boatRoot');
    expect(root.position.x).toBeCloseTo(19);
    expect(root.position.z).toBeCloseTo(177);
    expect(water.getDebugParameterValue('boatYOffset')).toBe(0.05);
    expect(root.position.y).toBeCloseTo(Reflect.apply(Reflect.get(water, 'sampleLakeWaterHeight'), water, [19, 177]) + 0.05);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('wheel zoom follows the boat only while driving and respects distance limits', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const water = new SigmaWater({ clientHeight: 600 } as HTMLCanvasElement);
  const root = new TransformNode('boat', scene);
  root.position.set(10, 2, 20);
  const camera = new FreeCamera('camera', new Vector3(10, 2, 30), scene);
  Reflect.set(water, 'camera', camera);
  Reflect.set(water, 'boatRoot', root);
  const wheel = Reflect.get(water, 'handleCanvasWheel');
  const event = { deltaY: -120, deltaMode: 0, ctrlKey: false, preventDefault: vi.fn() };

  try {
    wheel(event);
    expect(Vector3.Distance(camera.position, root.position)).toBe(10);
    expect(event.preventDefault).not.toHaveBeenCalled();

    water.setBoatDriving(true);
    wheel(event);
    expect(Vector3.Distance(camera.position, root.position)).toBeLessThan(10);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(camera.position.x).toBeCloseTo(root.position.x);
    expect(camera.position.y).toBeCloseTo(root.position.y);

    for (let i = 0; i < 50; i++) wheel(event);
    expect(Vector3.Distance(camera.position, root.position)).toBeCloseTo(2);
    event.deltaY = 120;
    for (let i = 0; i < 50; i++) wheel(event);
    expect(Vector3.Distance(camera.position, root.position)).toBeCloseTo(300);

    event.ctrlKey = true;
    event.preventDefault.mockClear();
    wheel(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
