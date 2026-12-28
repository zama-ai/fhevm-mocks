#!/usr/bin/env node
import type { CheckCommand } from './base/command.ts';
import { printReport } from './base/diagnostics.ts';
import { packOne } from './base/pack-tarball.ts';
import { hasDetailedOutput } from './base/verbosity.ts';
import { type CommandName, type ParsedRun, parseCli } from './cli-options.ts';
import { checkWithoutRule, mergePluginEnforcedRules, missingRuleFiles } from './enforced-rules.ts';
import { checkDependencies } from './commands/check-dependencies.ts';
import { checkFoundry } from './commands/check-foundry.ts';
import { checkCel } from './commands/check-cel.ts';
import { checkJsonSchemas } from './commands/check-json-schemas.ts';
import { checkLintPolicy } from './commands/check-lint-policy.ts';
import { checkConsumerLockfiles } from './commands/check-consumer-lockfiles.ts';
import { checkLockfiles } from './commands/check-lockfiles.ts';
import { checkMakefileInstalls } from './commands/check-makefile-installs.ts';
import { checkSafechainExclusions } from './commands/check-safechain-exclusions.ts';
import { checkManifestCoverage } from './commands/check-manifest-coverage.ts';
import { checkPublishedFiles } from './commands/check-published-files.ts';
import { checkNames } from './commands/check-names.ts';
import { checkPackageJsonPaths } from './commands/check-package-json-paths.ts';
import { checkPackageJson } from './commands/check-package-json.ts';
import { checkPinnedDependencies } from './commands/check-pinned-dependencies.ts';
import { checkCommitScope } from './commands/check-commit-scope.ts';
import { checkExtraneous } from './commands/check-extraneous.ts';
import { checkInstalledOptionals } from './commands/check-installed-optionals.ts';
import { checkForgeStdChains } from './commands/check-forge-std-chains.ts';
import { checkDocs } from './commands/check-docs.ts';
import { checkGenerationParity } from './commands/check-generation-parity.ts';
import { checkForgeFhevmStdParity } from './commands/check-forge-fhevm-std-parity.ts';
import { checkSafechain } from './commands/check-safechain.ts';
import { checkScripts } from './commands/check-scripts.ts';
import { checkEnvVars } from './commands/check-env-vars.ts';
import { checkTestPorts } from './commands/check-test-ports.ts';
import { checkTscMode } from './commands/check-tsc-mode.ts';
import { checkTsconfigPaths } from './commands/check-tsconfig-paths.ts';
import { checkFhevmChainsOrigin } from './commands/check-fhevm-chains-origin.ts';
import { checkFhetestDeployments } from './commands/check-fhetest-deployments.ts';
import { checkHostContractVersions } from './commands/check-host-contract-versions.ts';
import { checkFhetestConsistency } from './commands/check-fhetest-consistency.ts';
import { checkRuleCommand } from './commands/check-rule.ts';
import { checkMdLinks } from './commands/check-md-links.ts';
import { checkVendoredOrigin } from './commands/check-vendored-origin.ts';
import { syncFhevmChains } from './commands/sync-fhevm-chains.ts';
import { syncHhV2ConstantsCommand } from './commands/sync-hh-v2-constants.ts'; // hh-v2-constants
import { checkWorkspaces } from './commands/check-workspaces.ts';
import { checkGenerations } from './commands/check-generations.ts';
import { generateChainConstantsCommand } from './commands/generate-chain-constants.ts';
import { generateExportsCommand } from './commands/generate-exports.ts';
import { cleanForgeDependencies } from './commands/clean-forge-dependencies.ts';
import { installForgeDependencies } from './commands/install-forge-dependencies.ts';
import { listConsumers } from './commands/list-consumers.ts';
import { listForgeStdApi } from './commands/list-forge-std-api.ts';
import { listLockfiles } from './commands/list-lockfiles.ts';
import { listPackages } from './commands/list-packages.ts';
import { listVendoredCommand } from './commands/list-vendored.ts';
import { pathStatusCommand } from './commands/path-status.ts';
import { scaffoldCommand } from './commands/scaffold.ts';
import { publishCheck } from './commands/publish-check.ts';
import { commandsCommand } from './commands/commands.ts';
import { regCommand } from './commands/reg.ts';
import { publishOrder } from './commands/publish-order.ts';
import { publishPack } from './commands/publish-pack.ts';
import { publishRehearse } from './commands/publish-rehearse.ts';
import { publishRender } from './commands/publish-render.ts';
import { syncDocVersionsCommand } from './commands/sync-doc-versions.ts';
import { syncErrorPagesCommand } from './commands/sync-error-pages.ts';
import { syncForgeStdDocCommand } from './commands/sync-forge-std-doc.ts';
import { syncVendoredCommand } from './commands/sync-vendored.ts';
import { syncPackageJsonCommand } from './commands/sync-package-json.ts';
import { syncPinnedCommand } from './commands/sync-pinned.ts';
import { bumpVendoredCommand } from './commands/bump-vendored.ts';
import { TEST_ENGINE_COMMAND, testEngineCommand } from './commands/test-engine.ts';
import { testConsumerRegeneratePackageLock } from './commands/test-consumer-regenerate-package-lock.ts';
import { testConsumer } from './commands/test-consumer.ts';
import { updateDependenciesCommand } from './commands/update-dependencies.ts';
import { versionApply } from './commands/version-apply.ts';
import { versionCheck } from './commands/version-check.ts';
import { versionList } from './commands/version-list.ts';
import { versionReleasesCommand } from './commands/version-releases.ts';
import { inspectDistributionGuards } from './base/checks/distribution-guards.ts';
import { inspectNpmEqualsGit } from './base/checks/npm-equals-git.ts';
import { importInto, inspectGitSync } from './base/two-way.ts';
import { DESTINATION_CHECKS } from './base/checks/destinations.ts';
import { consumerTest } from './base/consumer-test.ts';
import { runMirror } from './base/mirror.ts';
import { canPublish } from './base/distribution-guard.ts';
import { normalizeManifestKey } from './base/manifest-key.ts';
import { defaultWorkspaceRoot } from './base/paths.ts';
import { loadNpmManifest } from './manifest.ts';
import { listPathFields } from './base/checks/path-forms.ts';
import { loadWorkspacePlugins } from './plugins/config.ts';
import type { RepoRulesPlugin } from './plugins/contract.ts';

const commands: Readonly<Record<CommandName, CheckCommand>> = {
  names: checkNames,
  dependencies: checkDependencies,
  'pinned-dependencies': checkPinnedDependencies,
  'package-json': checkPackageJson,
  'package-json-paths': checkPackageJsonPaths,
  workspaces: checkWorkspaces,
  scripts: checkScripts,
  lockfiles: checkLockfiles,
  'consumer-lockfiles': checkConsumerLockfiles,
  foundry: checkFoundry,
  'json-schemas': checkJsonSchemas,
  cel: checkCel,
  'lint-policy': checkLintPolicy,
  'manifest-coverage': checkManifestCoverage,
  'published-files': checkPublishedFiles,
  'tsconfig-paths': checkTsconfigPaths,
  'tsc-mode': checkTscMode,
  'test-ports': checkTestPorts,
  'env-vars': checkEnvVars,
  'commit-scope': checkCommitScope,
  generations: checkGenerations,
  'generation-parity': checkGenerationParity,
  'forge-fhevm-std-parity': checkForgeFhevmStdParity,
  extraneous: checkExtraneous,
  'installed-optionals': checkInstalledOptionals,
  'makefile-installs': checkMakefileInstalls,
  'safechain-exclusions': checkSafechainExclusions,
  'forge-std-chains': checkForgeStdChains,
  docs: checkDocs,
};

async function run(options: ParsedRun, plugins: readonly RepoRulesPlugin[]): Promise<void> {
  // Manifest-free: introspects the live CLI Commander trees and command metadata.
  if (options.command === 'commands') {
    process.exitCode = commandsCommand(options.query, plugins);
    return;
  }
  // Manifest-free: it reads the rule books of the repository that holds this tool.
  if (options.command === 'reg') {
    process.exitCode = regCommand(options.query);
    return;
  }
  // Manifest-free: prints every schema string field known to TOPOR-02 with its path pattern or "not a path".
  if (options.command === 'list-path-fields') {
    console.log(listPathFields().join('\n'));
    return;
  }
  // It reads the manifest itself, and still decides when the loader rejects it.
  if (options.command === 'check-rule') {
    process.exitCode = await checkRuleCommand({
      workspaceRoot: options.workspaceRoot,
      ruleId: options.ruleId,
      json: options.json,
      ...(options.pack ? { pack: packOne } : {}),
      ...(options.base === undefined ? {} : { base: options.base }),
    });
    return;
  }
  // Plugin-declared CLI command (e.g. repo-local commands declared on `RepoRulesPlugin.commands`).
  if (options.command === 'plugin-command') {
    const manifest = options.pluginCommand.needsManifest ? loadNpmManifest(options.manifestFile) : undefined;
    await options.pluginCommand.run({
      workspaceRoot: options.workspaceRoot,
      manifest,
      args: options.args,
      options: options.options,
      verbosity: options.verbosity,
    });
    return;
  }
  // Before the workspace manifest is loaded: this one is driven by a package's own export manifest and
  // needs nothing from npm-manifest.json.
  if (options.command === 'generate-exports') {
    generateExportsCommand({ manifestFile: options.exportManifestFile, check: options.check });
    return;
  }
  if (options.command === 'generate-chain-constants') {
    generateChainConstantsCommand({ workspaceRoot: options.workspaceRoot, check: options.check });
    return;
  }
  // Both are manifest-free: they speak to the protocol registry and the workspace-root chains file.
  if (options.command === 'sync-fhevm-chains') {
    await syncFhevmChains({ workspaceRoot: options.workspaceRoot, commit: options.commit, latest: options.latest });
    return;
  }
  // hh-v2-constants: Hardhat 2 only, delete with hardhat/v2. Manifest-free: versions.json and one plugin file.
  if (options.command === 'sync-hh-v2-constants') {
    syncHhV2ConstantsCommand({ workspaceRoot: options.workspaceRoot, check: options.check });
    return;
  }
  // Manifest-free: every .md file git does not ignore, checked by the external mlc binary.
  if (options.command === 'check-md-links') {
    const report = checkMdLinks({ workspaceRoot: options.workspaceRoot, offline: options.offline });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  // Manifest-free and offline: fhetest-deployments.json, fhevm-chains.config.json and ALL_TESTS.json.
  if (options.command === 'check-fhetest-consistency') {
    const report = checkFhetestConsistency(options.workspaceRoot);
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  // Manifest-free: fhetest-deployments.json and the live chains it names.
  if (options.command === 'check-fhetest-deployments') {
    const report = await checkFhetestDeployments({
      workspaceRoot: options.workspaceRoot,
      chain: options.chain,
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  // Reads the manifest itself, for the current generation; fhevm-chains.config.json; and the live chains.
  if (options.command === 'check-host-contract-versions') {
    const report = await checkHostContractVersions({
      workspaceRoot: options.workspaceRoot,
      chain: options.chain,
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'check-fhevm-chains-origin') {
    const report = await checkFhevmChainsOrigin({ workspaceRoot: options.workspaceRoot });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  // Reads the manifest itself: it rewrites the file, so the parsed copy would be stale by the end.
  if (options.command === 'bump-vendored') {
    const report = await bumpVendoredCommand({
      workspaceRoot: options.workspaceRoot,
      manifestFile: options.manifestFile,
      selector: options.selector,
      repository: options.repository,
      tag: options.tag,
      commit: options.commit,
      check: options.check,
      verbose: hasDetailedOutput(options.verbosity),
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  const manifest = loadNpmManifest(options.manifestFile);
  if (options.command === 'sync-package-json') {
    const report = syncPackageJsonCommand({ workspaceRoot: options.workspaceRoot, manifest, check: options.check });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'sync-pinned') {
    const report = syncPinnedCommand({ workspaceRoot: options.workspaceRoot, manifest, check: options.check });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'update-dependencies') {
    const report = await updateDependenciesCommand({
      workspaceRoot: options.workspaceRoot,
      manifest,
      minAgeHours: options.minAgeHours,
      dryRun: options.dryRun,
      verbosity: options.verbosity,
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'check-safechain') {
    const report = await checkSafechain({
      workspaceRoot: options.workspaceRoot,
      manifest,
      minAgeHours: options.minAgeHours,
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'sync-error-pages') {
    syncErrorPagesCommand({ workspaceRoot: options.workspaceRoot, check: options.check });
    return;
  }
  if (options.command === 'sync-doc-versions') {
    syncDocVersionsCommand({ workspaceRoot: options.workspaceRoot, check: options.check });
    return;
  }
  if (options.command === 'sync-forge-std-doc') {
    await syncForgeStdDocCommand({
      workspaceRoot: options.workspaceRoot,
      check: options.check,
      accept: options.accept,
    });
    return;
  }
  if (options.command === 'sync-vendored') {
    const report = syncVendoredCommand({
      workspaceRoot: options.workspaceRoot,
      manifest,
      check: options.check,
      digest: options.digest,
      ci: options.ci,
      local: options.local,
      verbose: hasDetailedOutput(options.verbosity),
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'list-consumers') {
    listConsumers({ workspaceRoot: options.workspaceRoot, manifest });
    return;
  }
  if (options.command === 'list-forge-std-api') {
    listForgeStdApi(options.workspaceRoot);
    return;
  }
  if (options.command === 'path-status') {
    process.exitCode = pathStatusCommand({
      workspaceRoot: options.workspaceRoot,
      manifest,
      path: options.path,
      verbosity: options.verbosity,
      show: options.show,
      json: options.json,
    });
    return;
  }
  if (options.command === 'list-lockfiles') {
    process.exitCode = listLockfiles({
      workspaceRoot: options.workspaceRoot,
      manifest,
      downloaded: options.downloaded,
    });
    return;
  }
  if (options.command === 'list-packages') {
    listPackages({
      workspaceRoot: options.workspaceRoot,
      manifest,
      discovered: options.discovered,
    });
    return;
  }
  if (options.command === 'list-vendored') {
    listVendoredCommand({
      workspaceRoot: options.workspaceRoot,
      manifest,
      pinned: options.pinned,
      local: options.local,
      pins: options.pins,
      reasons: options.reasons,
    });
    return;
  }
  if (options.command === 'scaffold') {
    scaffoldCommand({
      workspaceRoot: options.workspaceRoot,
      manifest,
      selector: options.selector,
      out: options.out,
      registry: options.registry,
      force: options.force,
    });
    return;
  }
  if (options.command === 'check-distribution-guards') {
    const inspection = inspectDistributionGuards(options.workspaceRoot, manifest);
    printReport(
      {
        command: 'check distribution guards',
        checkedPackageKeys: inspection.guarded,
        checkedItemLabel: 'job(s) that write to npmjs.com, guarded',
        verboseSuccesses: inspection.guarded,
        notes: inspection.undecided.map((reason) => `not decided: ${reason}`),
        violations: inspection.violations,
      },
      options.verbosity,
    );
    if (inspection.violations.length > 0) process.exitCode = 1;
    else if (inspection.undecided.length > 0) process.exitCode = 2;
    return;
  }
  if (options.command === 'check-distribution-destination') {
    const inspection = await DESTINATION_CHECKS[options.destination](options.workspaceRoot, manifest, {
      ...(options.key === undefined ? {} : { keys: [options.key] }),
      ...(options.release === undefined ? {} : { release: options.release }),
      ...(options.render === undefined ? {} : { render: options.render }),
    });
    printReport(
      {
        command: `check distribution ${options.destination}`,
        checkedPackageKeys: inspection.checked,
        checkedItemLabel: 'destination(s) and release(s), read over the network,',
        verboseSuccesses: inspection.checked,
        notes: inspection.undecided.map((reason) => `not decided: ${reason}`),
        violations: inspection.violations,
      },
      options.verbosity,
    );
    if (inspection.violations.length > 0) process.exitCode = 1;
    else if (inspection.undecided.length > 0) process.exitCode = 2;
    return;
  }
  if (options.command === 'mirror') {
    process.exitCode = await runMirror({
      workspaceRoot: options.workspaceRoot,
      manifest,
      step: options.step,
      key: options.key,
      ...(options.tag === undefined ? {} : { tag: options.tag }),
      all: options.all,
      options: options.options,
    });
    return;
  }
  if (options.command === 'consumer-test') {
    const result = consumerTest({
      workspaceRoot: options.workspaceRoot,
      manifest,
      key: options.key,
      from: options.from,
      commit: options.commit,
      ...(options.backfill === undefined ? {} : { backfill: options.backfill }),
      keep: options.keep,
    });
    for (const line of result.lines) (result.exitCode === 0 ? console.log : console.error)(line);
    process.exitCode = result.exitCode;
    return;
  }
  if (options.command === 'check-distribution-git-sync') {
    const inspection = await inspectGitSync(options.workspaceRoot, manifest, {
      ...(options.key === undefined ? {} : { keys: [options.key] }),
    });
    printReport(
      {
        command: 'check distribution git-sync',
        checkedPackageKeys: inspection.checked,
        checkedItemLabel: 'two-way destination(s), read over the network,',
        verboseSuccesses: [
          ...inspection.checked,
          ...inspection.destinationOnlyFiles.map((line) => `destination-only: ${line}`),
        ],
        notes: [...inspection.notes, ...inspection.undecided.map((reason) => `not decided: ${reason}`)],
        violations: inspection.violations,
      },
      options.verbosity,
    );
    if (inspection.violations.length > 0) process.exitCode = 1;
    else if (inspection.undecided.length > 0) process.exitCode = 2;
    return;
  }
  if (options.command === 'mirror-import') {
    process.exitCode = await importInto(options.workspaceRoot, manifest, options.key, { dryRun: options.dryRun });
    return;
  }
  if (options.command === 'check-distribution-npm-equals-git') {
    const inspection = inspectNpmEqualsGit(
      options.workspaceRoot,
      manifest,
      options.key === undefined ? undefined : [options.key],
    );
    printReport(
      {
        command: 'check distribution npm-equals-git',
        checkedPackageKeys: inspection.compared,
        checkedItemLabel: 'entry(ies), npm against Git,',
        verboseSuccesses: inspection.compared,
        notes: inspection.undecided.map((reason) => `not decided: ${reason}`),
        violations: inspection.violations,
      },
      options.verbosity,
    );
    if (inspection.violations.length > 0) process.exitCode = 1;
    else if (inspection.undecided.length > 0) process.exitCode = 2;
    return;
  }
  if (options.command === 'distribution-can-publish') {
    const refusals = canPublish({ manifest, key: options.key, to: options.to, ref: options.ref });
    for (const refusal of refusals) console.error(`🛑 ${refusal}`);
    if (refusals.length > 0) {
      process.exitCode = 1;
      return;
    }
    const from = options.ref === undefined ? '' : ` from ${options.ref}`;
    console.log(`✅ ${normalizeManifestKey(options.key)} may be published to ${options.to}${from}`);
    return;
  }
  if (options.command === 'publish-order') {
    publishOrder(options.workspaceRoot, manifest);
    return;
  }
  if (options.command === 'publish-check') {
    const report = await publishCheck(options.workspaceRoot, manifest, {
      payload: options.payload,
      outDir: options.outDir,
      checkNpmjs: options.checkNpmjs,
      retries: options.retries,
      retryDelaySeconds: options.retryDelaySeconds,
      ...(options.auditLevel === undefined ? {} : { auditLevel: options.auditLevel }),
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'publish-rehearse') {
    const report = await publishRehearse(options.workspaceRoot, manifest, {
      auditLevel: options.auditLevel,
      outDir: options.outDir,
    });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'publish-pack') {
    publishPack(options.workspaceRoot, manifest, { payload: options.payload, outDir: options.outDir });
    return;
  }
  if (options.command === 'publish-render') {
    publishRender(options.workspaceRoot, manifest, { payload: options.payload, json: options.json });
    return;
  }
  if (options.command === 'version-apply') {
    await versionApply(options.workspaceRoot, manifest, {
      dryRun: options.dryRun,
      checkNpmjs: options.checkNpmjs,
      allowDowngrade: options.allowDowngrade,
    });
    return;
  }
  if (options.command === 'version-check') {
    const report = versionCheck({ workspaceRoot: options.workspaceRoot, manifest });
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'version-list') {
    await versionList(options.workspaceRoot, manifest, {
      checkNpmjs: options.checkNpmjs,
      json: options.json,
      places: options.places,
    });
    return;
  }
  if (options.command === 'version-releases') {
    process.exitCode = versionReleasesCommand(options.workspaceRoot, options.key, options.json);
    return;
  }
  if (options.command === 'check-vendored-origin') {
    const report = checkVendoredOrigin({ workspaceRoot: options.workspaceRoot, manifest }, options.packageSelector);
    printReport(report, options.verbosity);
    if (report.violations.length > 0) process.exitCode = 1;
    return;
  }
  if (options.command === 'test-consumer') {
    testConsumer({
      workspaceRoot: options.workspaceRoot,
      manifest,
      packageSelector: options.packageSelector,
      all: options.all,
      output: options.output,
      testFile: options.testFile,
      force: options.force,
      buildLinkedDependencies: options.buildLinkedDependencies,
      run: options.run,
      ci: options.ci,
      verbosity: options.verbosity,
    });
    return;
  }
  if (options.command === 'test-consumer-regenerate-package-lock') {
    testConsumerRegeneratePackageLock({
      workspaceRoot: options.workspaceRoot,
      manifest,
      packageSelector: options.packageSelector,
      verbosity: options.verbosity,
      fresh: options.fresh,
    });
    return;
  }
  if (options.command === 'install-forge-dependencies') {
    installForgeDependencies({
      workspaceRoot: options.workspaceRoot,
      manifest,
      packageSelector: options.packageSelector,
    });
    return;
  }
  if (options.command === 'clean-forge-dependencies') {
    await cleanForgeDependencies({
      workspaceRoot: options.workspaceRoot,
      manifest,
      packageSelector: options.packageSelector,
      dryRun: options.dryRun,
      force: options.force,
    });
    return;
  }
  const report = commands[options.command]({
    workspaceRoot: options.workspaceRoot,
    manifest,
  });
  printReport(report, options.verbosity);
  if (report.violations.length > 0) process.exitCode = 1;
}

/** Pre-scan argv for `-r` / `--root` before building Commander so workspace plugins load for the target root. */
function extractRootArg(argv: readonly string[]): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--') break;
    if ((arg === '--root' || arg === '-r') && i + 1 < argv.length) return argv[i + 1];
    if (arg.startsWith('--root=')) return arg.slice('--root='.length);
    if (arg.startsWith('-r=')) return arg.slice('-r='.length);
  }
  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  // The test engine parses its own command line: it shares no option with the commands below, not even
  // --root, and it reads neither npm-manifest.json nor the rule books.
  if (argv[0] === TEST_ENGINE_COMMAND) {
    process.exitCode = await testEngineCommand(argv.slice(1));
    return;
  }
  const targetRoot = extractRootArg(argv) ?? defaultWorkspaceRoot;
  const plugins = await loadWorkspacePlugins(targetRoot);
  const parsed = parseCli(argv, plugins);
  // Answers from ENFORCED_RULES alone: no file is read and nothing is printed.
  if (parsed.command === 'rule-id') {
    process.exitCode = parsed.enforced ? 0 : 1;
    return;
  }
  await run(parsed, plugins);
  // After the check, so its findings print first; then a check that no rule names fails anyway.
  const enforcedRules = mergePluginEnforcedRules(plugins);
  const unruled = checkWithoutRule(parsed.commandPath, 'check' in parsed && parsed.check === true, enforcedRules);
  const unreadable = missingRuleFiles(parsed.commandPath, undefined, enforcedRules);
  for (const problem of [unruled, unreadable]) {
    if (problem === undefined) continue;
    console.error(problem);
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
