import { NullEngine, Scene } from '@babylonjs/core';
import { describe, expect, test } from 'vitest';
import { createLakeKayak } from './LakeKayak';

describe('lake kayak', () => {
  test('builds a paddler and animates the paddle during forward movement', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const kayak = createLakeKayak(scene);
    const paddle = scene.getTransformNodeByName('Paddle');
    expect(paddle).not.toBeNull();
    const shell = scene.getMeshByName('Sierra creek kayak shell');
    expect(shell?.getTotalVertices()).toBeGreaterThan(4000);
    kayak.animate(1, 0, 3);
    const before = paddle!.position.clone();
    kayak.animate(1.08, 0, 3);
    expect(paddle!.position.equals(before)).toBe(false);
    kayak.dispose();
    expect(kayak.root.isDisposed()).toBe(true);
    scene.dispose();
    engine.dispose();
  });
});
