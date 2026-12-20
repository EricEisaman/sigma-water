/**
 * Shader Definitions - Declarative Registry of All Water Types
 * 
 * Lake shader is the primary water type definition.
 */

import { ShaderRegistryEntry } from '../ShaderRegistry';
import { lakeDefinition } from './lake';

/**
 * All available water type shaders
 */
export const SHADER_DEFINITIONS: ShaderRegistryEntry[] = [
  lakeDefinition,
];

export { 
  lakeDefinition,
};
