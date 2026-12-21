import { parseDeclaredShaderContract } from '../ShaderContract';
import { SHADER_DEFINITIONS } from './index';
import { SHADER_CONTROL_KEYS, WATER_TYPES } from '../../../water/WaterTypeRegistry';

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function declaredContracts(definition: (typeof SHADER_DEFINITIONS)[number]) {
  // Phase One: Lake is GLSL only, shader code is directly in vertex/fragment
  const vertex = definition.shader.vertex;
  const fragment = definition.shader.fragment;

  if (!vertex || !fragment) {
    throw new Error(`${definition.id} is missing its GLSL shader`);
  }

  // For phase one (lake/GLSL only), only provide GLSL contract
  return {
    glsl: parseDeclaredShaderContract('glsl', vertex, fragment),
  };
}

describe('shader definition contracts', () => {
  test('matches the per-language declared contract manifest', () => {
    const manifest: Record<string, ReturnType<typeof declaredContracts>> = {};

    for (const definition of SHADER_DEFINITIONS) {
      manifest[definition.id] = declaredContracts(definition);
    }

    expect(manifest).toMatchSnapshot();
  });

  test('aligns listed shader controls with declared uniforms', () => {
    for (const water of WATER_TYPES) {
      const definition = SHADER_DEFINITIONS.find((candidate) => candidate.id === water.id);
      if (!definition) {
        throw new Error(`${water.id} is missing its shader definition`);
      }

      const contracts = declaredContracts(definition);
      const declared = new Set([...contracts.glsl.uniforms]);
      const cpuControlKeys = new Set(water.cpuControlKeys ?? []);
      const listedShaderControls = water.shaderControlKeys.filter(
        (key) => !cpuControlKeys.has(key)
      );

      expect(listedShaderControls.filter((key) => !declared.has(key))).toEqual([]);

      const declaredControlKeys = SHADER_CONTROL_KEYS.filter((key) => declared.has(key));
      expect(
        declaredControlKeys.filter((key) => !water.shaderControlKeys.includes(key))
      ).toEqual([]);
    }
  });

  for (const definition of SHADER_DEFINITIONS) {
    describe(definition.id, () => {
      const contracts = declaredContracts(definition);

      test('lists exactly the uniforms declared in GLSL', () => {
        const declared = sortedUnique([...contracts.glsl.uniforms]);

        expect([...definition.babylon.uniforms].sort()).toEqual(declared);
      });

      test('defaults exactly the listed uniforms', () => {
        expect(Object.keys(definition.defaults).sort()).toEqual(
          [...definition.babylon.uniforms].sort()
        );
      });

      test('lists exactly the samplers declared in GLSL', () => {
        const listed = [...(definition.babylon.samplers ?? [])].sort();

        expect(listed).toEqual(contracts.glsl.samplers);
      });

      test('lists exactly the attributes declared in GLSL', () => {
        expect([...definition.babylon.attributes].sort()).toEqual(contracts.glsl.attributes);
      });
    });
  }
});
