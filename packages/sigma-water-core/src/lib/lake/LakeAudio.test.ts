import { afterEach, describe, expect, it, vi } from 'vitest';
import { LakeAudio } from './LakeAudio';

class FakeParam {
  value = 0;
  setTargetAtTime(value: number): void { this.value = value; }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  pan = new FakeParam();
  playbackRate = new FakeParam();
  type = '';
  buffer: { duration: number } | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  start = vi.fn();
  connect(node: FakeNode): FakeNode { return node; }
  disconnect(): void {}
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state = 'suspended';
  currentTime = 1;
  sampleRate = 800;
  destination = new FakeNode();
  sources: FakeNode[] = [];
  constructor() { FakeAudioContext.instances.push(this); }
  createGain(): FakeNode { return new FakeNode(); }
  createBiquadFilter(): FakeNode { return new FakeNode(); }
  createStereoPanner(): FakeNode { return new FakeNode(); }
  createBufferSource(): FakeNode {
    const node = new FakeNode();
    this.sources.push(node);
    return node;
  }
  createBuffer(_channels: number, length: number, rate: number) {
    const samples = new Float32Array(length);
    return { duration: length / rate, getChannelData: () => samples };
  }
  async decodeAudioData() { return { duration: 25 }; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  async close() { this.state = 'closed'; }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeAudioContext.instances.length = 0;
});

describe('lake audio', () => {
  it('loads the reference recording once, plays paddle catches and suspends and resumes', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }));
    vi.stubGlobal('fetch', fetch);
    const audio = new LakeAudio('/assets/lake-sounds.mp3');
    const context = FakeAudioContext.instances[0];
    expect(fetch).not.toHaveBeenCalled();

    await audio.setEnabled(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(context.sources[0].loopStart).toBe(10);
    expect(context.sources[0].loopEnd).toBe(24);
    audio.update({
      model: 'lakeKayak', driving: true, speed: 5, throttle: 1, paddling: true,
      paddlePhase: Math.PI / 2, underwater: false, cameraY: 0, waterHeight: 0, cameraZ: 180, wind: 1,
    });
    expect(context.sources).toHaveLength(4);
    expect(context.sources[3].start).toHaveBeenCalled();

    await audio.setEnabled(false);
    expect(context.state).toBe('suspended');
    await audio.setEnabled(true);
    expect(context.state).toBe('running');
    expect(fetch).toHaveBeenCalledTimes(1);
    audio.dispose();
    expect(context.state).toBe('closed');
  });

  it('reports a recording load failure', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    const audio = new LakeAudio('/missing.mp3');
    await expect(audio.setEnabled(true)).rejects.toThrow('Failed to load lake audio (404)');
    audio.dispose();
  });
});
