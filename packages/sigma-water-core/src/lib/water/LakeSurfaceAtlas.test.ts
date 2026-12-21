import { describe, expect, test } from 'vitest';
import { sampleLakeAtlasBlue, sampleLakeDisplacement } from './LakeSurfaceAtlas';

describe('lake surface atlas sampling', () => {
  test('matches bilinear texture sampling and wraps at the tile edge', () => {
    const data = new Uint8Array(256 * 256 * 4);
    data[2] = 255;
    expect(sampleLakeAtlasBlue(data, 0.5 / 256, 0.5 / 256)).toBeCloseTo(1);
    expect(sampleLakeAtlasBlue(data, 1 / 256, 1 / 256)).toBeCloseTo(0.25);
    expect(sampleLakeAtlasBlue(data, -0.5 / 256, -0.5 / 256)).toBe(0);
    expect(sampleLakeAtlasBlue(data, 1 + 0.5 / 256, 0.5 / 256)).toBeCloseTo(1);
  });

  test('uses the vertex shader displacement and responds to amplitude', () => {
    const data = new Uint8Array(256 * 256 * 4).fill(255);
    expect(sampleLakeDisplacement(data, 10, 170, 3, 2)).toBeCloseTo(0.076);
    expect(sampleLakeDisplacement(data, 10, 170, 3, 0)).toBe(0);
  });
});
