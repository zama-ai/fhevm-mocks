import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { DependencyMap, LoadedPackage } from '../base/npm.ts';
import type { GenerationFamily } from '../base/checks/generations.ts';
import {
  generationFamilies,
  validateGenerationCleartextConfig,
  validateGenerationDependencies,
  validateGenerationMemberFlags,
  validateGenerationMirrorPatch,
  validateGenerationUpgradeSuite,
  validateGenerationVendoredDestinations,
} from '../base/checks/generations.ts';
import { localVendoredManifest } from '../base/checks/vendored.ts';
import { CLEARTEXT_CONFIG_FAMILY, cleartextConfigGenerations } from '../base/generate-cleartext-config.ts';
import { hardhatTemplateV2PackageKey, patchHardhatTemplateV2Manifest } from '../base/mirrors/hardhat-template-v2.ts';
import { loadPackages } from '../base/npm.ts';

const MIRROR_PATCH_LABEL = 'hardhat-template-v2 mirror patch (fhevm-npm/base/mirrors/hardhat-template-v2.ts)';

/**
 * NR-22 to NR-26, the generation pair declared in npm-manifest.json#generations: <vN>'s published payload is
 * the workspace member and <vN-1>'s is not; every dependency on a package of the family targets <vN> and
 * only <vN> itself may also depend on <vN-1> — in committed package.json files and in what the template
 * mirror patch injects; every vendored destination under the family sits in a live generation;
 * cleartext-config.json fans out to exactly the live generations; and the upgrade suite that needs a live
 * <vN-1> is declared by <vN> alone.
 * Read-only, like every check.
 */
export const checkGenerations: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  const families = generationFamilies(context.manifest);
  // The patch applied to an empty manifest yields exactly what it injects, and nothing upstream.
  const injected = patchHardhatTemplateV2Manifest({
    source: {},
    workspaceRoot: context.workspaceRoot,
    npmManifest: context.manifest,
  });
  const violations = [
    ...validateGenerationMemberFlags(context.manifest),
    ...validateGenerationUpgradeSuite(context.manifest, packages),
    ...validateGenerationDependencies(context.manifest, packages),
    ...validateGenerationMirrorPatch({
      manifest: context.manifest,
      packages,
      templateKey: hardhatTemplateV2PackageKey,
      injected: {
        dependencies: injected.dependencies as DependencyMap | undefined,
        devDependencies: injected.devDependencies as DependencyMap | undefined,
      },
      patchLabel: MIRROR_PATCH_LABEL,
    }),
    ...validateGenerationVendoredDestinations(context.manifest, localVendoredManifest(context.manifest).destinations),
    ...validateGenerationCleartextConfig(
      context.manifest,
      CLEARTEXT_CONFIG_FAMILY,
      cleartextConfigGenerations(context.workspaceRoot),
    ),
  ];
  return {
    command: 'check generations',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    checkedItemLabel: 'package(s)',
    verboseSuccesses:
      violations.length === 0
        ? families.map(
            (family: GenerationFamily) =>
              `${family.family}: V(N) is ${family.current}` +
              (family.previous === undefined ? ', no V(N-1)' : `, V(N-1) is ${family.previous}`),
          )
        : undefined,
    violations,
  };
};
