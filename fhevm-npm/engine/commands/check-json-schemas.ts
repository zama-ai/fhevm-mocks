import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import type { CheckCommand } from '../base/command.ts';
import type { Violation, ViolationTag } from '../base/diagnostics.ts';
import { toolDirName } from '../base/paths.ts';
import { getCachedWorkspacePlugins } from '../plugins/config.ts';

const SCHEMA_DIRECTORY = join(toolDirName, 'schemas');

/** Core JSON files required in every repository that uses this engine. */
const CORE_REQUIRED_JSON_FILES = [
  'npm-manifest.json',
  join(toolDirName, 'engine', 'cel', 'npm-manifest.rules.json'),
] as const;

/**
 * Optional feature / plugin JSON files at the workspace root, paired with the schema they own.
 * When the JSON file exists in a workspace, it is validated and its schema must be referenced;
 * when absent (e.g. a repo that does not use that feature/plugin), neither is required.
 */
const OPTIONAL_ROOT_JSON_BY_SCHEMA: Readonly<Record<string, string>> = {
  'versions.schema.json': 'versions.json',
  'fhevm-chains.config.schema.json': 'fhevm-chains.config.json',
  'fhevm-network-groups.config.schema.json': 'fhevm-network-groups.config.json',
  'fhetest-deployments.schema.json': 'fhetest-deployments.json',
  'test-ports.config.schema.json': 'test-ports.config.json',
};

const EXPORT_MANIFEST_SCHEMA = 'export-manifest.schema.json';

type JsonObject = Readonly<Record<string, unknown>>;

/** Validate the committed JSON configuration surface against its editor-visible JSON Schemas. */
export const checkJsonSchemas: CheckCommand = (context) => {
  const schemaDirectory = join(context.workspaceRoot, SCHEMA_DIRECTORY);
  const pluginSchemas = getCachedWorkspacePlugins(context.workspaceRoot)
    .map((p) => p.schemas)
    .filter((s): s is NonNullable<typeof s> => s !== undefined);
  const pluginSchemaDirectories = pluginSchemas
    .map((s) => join(context.workspaceRoot, s.directory))
    .filter((dir) => existsSync(dir));
  const allSchemaDirectories = [schemaDirectory, ...pluginSchemaDirectories];

  const violations: Violation[] = [];
  const validators = new Map<string, ValidateFunction<unknown>>();
  for (const dir of allSchemaDirectories) {
    for (const [k, v] of loadSchemas(dir, context.workspaceRoot, violations)) {
      validators.set(k, v);
    }
  }
  const optionalBySchemaPath = new Map<string, string>();
  for (const [schemaName, file] of Object.entries(OPTIONAL_ROOT_JSON_BY_SCHEMA)) {
    optionalBySchemaPath.set(join(schemaDirectory, schemaName), file);
  }
  for (const pluginSchema of pluginSchemas) {
    const dir = join(context.workspaceRoot, pluginSchema.directory);
    for (const [schemaName, file] of Object.entries(pluginSchema.files)) {
      optionalBySchemaPath.set(join(dir, schemaName), file);
    }
  }

  const { targets, hasExportManifests } = jsonTargets(context.workspaceRoot, Object.keys(context.manifest.packages), [
    ...optionalBySchemaPath.values(),
  ]);
  const referencedSchemas = new Set<string>();

  for (const target of targets) {
    const targetKey = displayPath(context.workspaceRoot, target);
    const document = readJsonObject(target, targetKey, 'json-schema-document', violations);
    if (document === undefined) continue;

    const schemaReference = document.$schema;
    if (typeof schemaReference !== 'string' || schemaReference.length === 0) {
      violations.push({
        rule: 'json-schema-reference',
        packageKey: targetKey,
        message: "missing non-empty '$schema' reference",
      });
      continue;
    }

    const schemaPath = resolve(dirname(target), schemaReference);
    if (!allSchemaDirectories.some((dir) => isInside(dir, schemaPath))) {
      violations.push({
        rule: 'json-schema-reference',
        packageKey: targetKey,
        message: `'$schema' must resolve inside ${displayPath(context.workspaceRoot, schemaDirectory)} (got '${schemaReference}')`,
      });
      continue;
    }
    referencedSchemas.add(schemaPath);

    const validate = validators.get(schemaPath);
    if (validate === undefined) {
      violations.push({
        rule: 'json-schema-reference',
        packageKey: targetKey,
        message: `'$schema' does not resolve to a valid registered schema: ${schemaReference}`,
      });
      continue;
    }
    if (validate(document)) continue;

    for (const error of validate.errors ?? []) {
      violations.push({
        rule: 'NR-74',
        packageKey: targetKey,
        message: formatValidationError(error),
      });
    }
  }

  for (const schemaPath of validators.keys()) {
    if (referencedSchemas.has(schemaPath)) continue;
    const schemaName = relative(schemaDirectory, schemaPath);
    if (schemaName === EXPORT_MANIFEST_SCHEMA && !hasExportManifests) continue;
    const optionalFile = optionalBySchemaPath.get(schemaPath);
    if (optionalFile !== undefined && !existsSync(join(context.workspaceRoot, optionalFile))) continue;
    violations.push({
      rule: 'json-schema-coverage',
      packageKey: displayPath(context.workspaceRoot, schemaPath),
      message: 'schema is not referenced by any checked JSON file',
    });
  }

  return {
    command: 'check json-schemas',
    checkedPackageKeys: [
      ...validators.keys().map((path) => displayPath(context.workspaceRoot, path)),
      ...targets.map((path) => displayPath(context.workspaceRoot, path)),
    ],
    checkedItemLabel: 'schema or JSON file(s)',
    violations,
  };
};

function loadSchemas(
  schemaDirectory: string,
  workspaceRoot: string,
  violations: Violation[],
): Map<string, ValidateFunction<unknown>> {
  const validators = new Map<string, ValidateFunction<unknown>>();
  if (!existsSync(schemaDirectory)) {
    violations.push({
      rule: 'json-schema-document',
      packageKey: displayPath(workspaceRoot, schemaDirectory),
      message: 'schema directory is missing',
    });
    return validators;
  }

  const schemaFiles = readdirSync(schemaDirectory)
    .filter((name) => name.endsWith('.schema.json'))
    .sort()
    .map((name) => join(schemaDirectory, name));
  // `required` inside `if`/`not` deliberately refers to properties declared by the enclosing object.
  // That is valid JSON Schema, but Ajv's optional strictRequired lint treats it as suspicious.
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  for (const schemaFile of schemaFiles) {
    const schemaKey = displayPath(workspaceRoot, schemaFile);
    const schema = readJsonObject(schemaFile, schemaKey, 'json-schema-document', violations);
    if (schema === undefined) continue;
    try {
      validators.set(schemaFile, ajv.compile(schema));
    } catch (error) {
      violations.push({
        rule: 'json-schema-document',
        packageKey: schemaKey,
        message: `invalid JSON Schema: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  return validators;
}

function jsonTargets(
  workspaceRoot: string,
  packageKeys: readonly string[],
  optionalFiles: readonly string[],
): { readonly targets: string[]; readonly hasExportManifests: boolean } {
  const targets = CORE_REQUIRED_JSON_FILES.map((file) => join(workspaceRoot, file));
  for (const file of optionalFiles) {
    const abs = join(workspaceRoot, file);
    if (existsSync(abs)) targets.push(abs);
  }
  let hasExportManifests = false;
  for (const packageKey of packageKeys) {
    const exportManifest = join(workspaceRoot, packageKey, 'export.manifest.json');
    if (existsSync(exportManifest)) {
      hasExportManifests = true;
      targets.push(exportManifest);
    }
  }
  return { targets: [...new Set(targets)].sort(), hasExportManifests };
}

function readJsonObject(
  path: string,
  display: string,
  rule: ViolationTag,
  violations: Violation[],
): JsonObject | undefined {
  if (!existsSync(path)) {
    violations.push({ rule, packageKey: display, message: 'file is missing' });
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    violations.push({
      rule,
      packageKey: display,
      message: `invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    });
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    violations.push({ rule, packageKey: display, message: 'expected a JSON object at the document root' });
    return undefined;
  }
  return parsed as JsonObject;
}

function formatValidationError(error: ErrorObject): string {
  const path = error.instancePath === '' ? '/' : error.instancePath;
  if (error.keyword === 'required') {
    return `${path}: missing required property '${String(error.params['missingProperty'])}'`;
  }
  if (error.keyword === 'additionalProperties') {
    return `${path}: unknown property '${String(error.params['additionalProperty'])}'`;
  }
  return `${path}: ${error.message ?? `failed '${error.keyword}' validation`}`;
}

function isInside(directory: string, path: string): boolean {
  const rel = relative(directory, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function displayPath(workspaceRoot: string, path: string): string {
  const rel = relative(workspaceRoot, path);
  return rel === '' ? '.' : `./${rel}`;
}
