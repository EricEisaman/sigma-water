import { DirectionalLight, HemisphericLight, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { SigmaWater } from './SigmaWater';

test('lighting controls update scene lights and reject invalid intensity', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ambient = new HemisphericLight('ambient', Vector3.Up(), scene);
  const directional = new DirectionalLight('sun', Vector3.Down(), scene);
  const water = new SigmaWater({} as HTMLCanvasElement);
  Reflect.set(water, 'ambientLight', ambient);
  Reflect.set(water, 'directionalLight', directional);

  water.updateParameter('ambientLightIntensity', 0.6);
  water.updateParameter('directionalLightIntensity', 2);
  expect(ambient.intensity).toBe(0.6);
  expect(directional.intensity).toBe(2);
  expect(() => water.updateParameter('ambientLightIntensity', -1)).toThrow();
  expect(ambient.intensity).toBe(0.6);
  expect(water.getDebugParameterValue('ambientLightIntensity')).toBe(0.6);
  scene.dispose();
  engine.dispose();
});
