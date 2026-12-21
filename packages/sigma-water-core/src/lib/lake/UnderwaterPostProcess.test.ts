import { Vector3 } from '@babylonjs/core';
import { updateUnderwaterEffectState, type UnderwaterEffectState } from './UnderwaterPostProcess';

test('activates only below the water surface and produces bubbles when moving', () => {
  let state: UnderwaterEffectState = { amount: 0, movement: 0, bubblePhase: 0, previousPosition: null };
  state = updateUnderwaterEffectState(state, new Vector3(0, 1, 0), 0, true, 0.1);
  expect(state.amount).toBe(0);
  state = updateUnderwaterEffectState(state, new Vector3(0, -0.3, 0), 0, true, 0.1);
  expect(state.amount).toBe(1);
  expect(state.movement).toBeGreaterThan(0);
  const phase = state.bubblePhase;
  for (let i = 0; i < 30; i++) {
    state = updateUnderwaterEffectState(state, new Vector3(0, -0.3, 0), 0, true, 0.1);
  }
  expect(state.movement).toBeLessThan(0.001);
  expect(state.bubblePhase).toBeGreaterThan(phase);
  state = updateUnderwaterEffectState(state, new Vector3(0, -1, 0), null, true, 0.1);
  expect(state.amount).toBe(0);
  expect(state.movement).toBe(0);
  state = updateUnderwaterEffectState(state, new Vector3(0, -1, 0), 0, false, 0.1);
  expect(state.amount).toBe(0);
});
