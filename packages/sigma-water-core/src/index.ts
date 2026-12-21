export {
  WATER_TYPES,
  SHADER_CONTROL_KEYS,
  Lake,
  getWaterTypeById,
  parseWaterTypeId,
  serializeWaterTypeId,
  type IWater,
  type IWaterType,
  type ShaderControlKey,
  type WaterMeshTypeId,
  type WaterType,
  type WaterTypeId,
} from './water/WaterTypeRegistry';

export {
  getSupportedShaderControlKeys,
  type ShaderContractLanguage,
} from './lib/water/ShaderParameterFilter';
export { SigmaWater, DEFAULT_AMBIENT_LIGHT, DEFAULT_DIRECTIONAL_LIGHT } from './lib/SigmaWater';
export { DEFAULT_VOLUMETRIC_FOG } from './lib/lake/VolumetricFog';
export { type SigmaWaterConfig } from './lib/SigmaWater';
export { type IWaterMesh, type IWaterMeshConfig } from './lib/water/WaterMeshFactory';
export { RippleFluxSimulation } from './lib/water/RippleFluxSimulation';
export {
  BOAT_MODEL_OPTIONS,
  getDefaultBoatYOffset,
  ISLAND_MODEL_OPTIONS,
  normalizeBoatModelId,
  isBoatModelId,
  isIslandModelId,
  type BoatModelId,
  type IslandModelId,
  type ObjectModelOption,
} from './models/objectModels';
export {
  createLakeLaunch,
  type LakeLaunchModel,
  type LakeLaunchOptions,
} from './models/LakeLaunch';
