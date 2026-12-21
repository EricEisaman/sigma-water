import {
  BOAT_MODEL_OPTIONS,
  isBoatModelId,
  normalizeBoatModelId,
} from './objectModels';

describe('lake launch boat model compatibility', () => {
  test('exposes the launch and kayak', () => {
    expect(BOAT_MODEL_OPTIONS).toEqual([
      { id: 'lakeLaunch', label: 'Cedar Runabout' },
      { id: 'lakeKayak', label: 'Kayak and Paddler' },
    ]);
    expect(isBoatModelId('lakeLaunch')).toBe(true);
    expect(isBoatModelId('lakeKayak')).toBe(true);
    expect(isBoatModelId('divingBoat')).toBe(false);
    expect(isBoatModelId('zodiacBoat')).toBe(false);
  });

  test.each(['divingBoat', 'zodiacBoat', 'fishingBoat'])(
    'normalizes legacy boat ID %s to lakeLaunch',
    (legacyId) => {
      expect(normalizeBoatModelId(legacyId)).toBe('lakeLaunch');
    },
  );

  test('rejects unknown boat model IDs', () => {
    expect(normalizeBoatModelId('unknownBoat')).toBeNull();
  });
});
