import { describe, expect, test } from 'vitest';
import { LakeWake } from './LakeWake';

describe('lake wake', () => {
  test('leaves waves and foam in world space as the launch moves', () => {
    const wake = new LakeWake();
    for (let i = 0; i < 90; i++) wake.update(1 / 60, 0, i / 30, 0, 2, 0.8);
    let height = 0, foam = 0;
    for (let x = -2; x <= 2; x += 0.2) {
      for (let z = -2; z <= 3; z += 0.2) {
        const [h, f] = wake.sample(x, z);
        height = Math.max(height, Math.abs(h));
        foam = Math.max(foam, f);
      }
    }
    expect(height).toBeGreaterThan(0.001);
    expect(foam).toBeGreaterThan(0.05);
    expect(wake.sample(100, 100)).toEqual([0, 0]);
  });

  test('does not create a wake for an inactive boat', () => {
    const wake = new LakeWake();
    wake.update(1, 0, 0, 0, 0, 0);
    expect(wake.getRegion()[2]).toBe(0);
    expect(wake.sample(0, 0)).toEqual([0, 0]);
  });
});
