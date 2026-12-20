import { parseDeclaredShaderContract } from '../ShaderContract';
import { SHADER_DEFINITIONS } from './index';

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

function declaredContracts(definition: (typeof SHADER_DEFINITIONS)[number]) {
  const fallback = definition.shader.fallback;

  if (!fallback) {
    throw new Error(`${definition.id} is missing its GLSL fallback shader`);
  }

  return {
    wgsl: parseDeclaredShaderContract(
      'wgsl',
      definition.shader.vertex,
      definition.shader.fragment
    ),
    glsl: parseDeclaredShaderContract('glsl', fallback.vertex, fallback.fragment),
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

  for (const definition of SHADER_DEFINITIONS) {
    describe(definition.id, () => {
      const contracts = declaredContracts(definition);

      test('lists exactly the uniforms declared in either language', () => {
        const declared = sortedUnique([
          ...contracts.wgsl.uniforms,
          ...contracts.glsl.uniforms,
        ]);

        expect([...definition.babylon.uniforms].sort()).toEqual(declared);
      });

      test('lists exactly the samplers declared in each language', () => {
        const listed = [...(definition.babylon.samplers ?? [])].sort();

        expect(listed).toEqual(contracts.wgsl.samplers);
        expect(listed).toEqual(contracts.glsl.samplers);
      });

      test('lists exactly the attributes declared in WGSL', () => {
        expect([...definition.babylon.attributes].sort()).toEqual(contracts.wgsl.attributes);
      });
    });
  }
});
