// The imports of published code: what its user cannot install.

import { existsSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';

/** The name of the package that a module specifier names, or undefined for a path, a `#` import or a `node:` module. */
function packageNameOf(specifier) {
  // `@/x` and `~/x` are aliases of a folder: no package can have such a name.
  if (/^[./#~]|^@\/|^[a-z][a-z0-9+.-]*:/i.test(specifier)) return undefined;
  const [first, second] = specifier.split('/');
  return specifier.startsWith('@') ? `${first}/${second ?? ''}` : first;
}

/** Calls `onImport(node, packageName)` for each import of a package, in every form that TypeScript accepts. */
function packageImportVisitor(onImport) {
  const check = (node) => {
    const specifier = node?.type === 'TemplateLiteral' ? node.quasis[0].value.cooked : node?.value;
    if (typeof specifier !== 'string') return;
    // The start of a computed name says nothing: `${scope}/x` or `x-${name}`.
    if (node.type === 'TemplateLiteral' && node.expressions.length > 0) return;
    const name = packageNameOf(specifier);
    if (name !== undefined) onImport(node, name);
  };
  const checkSource = (node) => check(node.source);

  return {
    ImportDeclaration: checkSource,
    ExportNamedDeclaration: checkSource,
    ExportAllDeclaration: checkSource,
    ImportExpression: checkSource,
    // `import('…').Name`, in a type.
    TSImportType: checkSource,
    // `import name = require('…')`.
    TSExternalModuleReference: (node) => check(node.expression),
    "CallExpression[callee.name='require']": (node) => check(node.arguments[0]),
    "CallExpression[callee.object.name='require'][callee.property.name='resolve']": (node) => check(node.arguments[0]),
    "CallExpression[callee.object.type='MetaProperty'][callee.property.name='resolve']": (node) =>
      check(node.arguments[0]),
  };
}

/** @type {import('eslint').Rule.RuleModule} */
export const noPrivateImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow importing a private package from published code.' },
    schema: {
      type: 'array',
      minItems: 1,
      maxItems: 1,
      items: [
        {
          type: 'object',
          properties: {
            // The source of a regular expression, for the names of the private packages.
            pattern: { type: 'string', minLength: 1 },
          },
          required: ['pattern'],
          additionalProperties: false,
        },
      ],
    },
    messages: {
      privatePackage:
        "'{{name}}' is a private package: it is not published, so nobody who installs this package can resolve the " +
        'import. Import the published package instead.',
    },
  },

  create(context) {
    const pattern = new RegExp(context.options[0].pattern);
    return packageImportVisitor((node, name) => {
      if (pattern.test(name)) context.report({ node, messageId: 'privatePackage', data: { name } });
    });
  },
};

/** Whether the source of an import gives only types. */
const isTypeImport = ({ parent }) =>
  parent.importKind === 'type' || parent.exportKind === 'type' || parent.type === 'TSImportType';

/** The nearest package.json above `file` that has a name: `pkg/ts/package.json` only sets the module type. */
function ownPackageJson(file) {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    const path = join(folder, 'package.json');
    if (existsSync(path)) {
      const packageJson = JSON.parse(readFileSync(path, 'utf8'));
      if (packageJson.name !== undefined) return packageJson;
    }
    if (dirname(folder) === folder) return undefined;
  }
}

/** @type {import('eslint').Rule.RuleModule} */
export const noUndeclaredImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow importing, from published code, a package that its user does not get.' },
    schema: [],
    messages: {
      undeclared:
        "The package.json of this package does not declare '{{name}}'. It resolves here only because another package " +
        'installed it. Add it to `dependencies` or `peerDependencies`.',
      devOnly:
        "The package.json of this package declares '{{name}}' only in `devDependencies`, which npm does not install for " +
        'a user. Move it to `dependencies` or `peerDependencies`.',
    },
  },

  create(context) {
    const packageJson = ownPackageJson(context.filename);
    if (packageJson === undefined) return {};
    const { dependencies, peerDependencies, optionalDependencies, devDependencies = {} } = packageJson;
    const installed = { ...dependencies, ...peerDependencies, ...optionalDependencies };

    // `@types/a` gives the types of `a`, and `@types/a__b` those of `@a/b`.
    const typesOf = (name) => `@types/${name.replace(/^@/, '').replace('/', '__')}`;

    return packageImportVisitor((node, name) => {
      if (name === packageJson.name || isBuiltin(name) || Object.hasOwn(installed, name)) return;
      if (isTypeImport(node) && Object.hasOwn(installed, typesOf(name))) return;
      const messageId = Object.hasOwn(devDependencies, name) ? 'devOnly' : 'undeclared';
      context.report({ node, messageId, data: { name } });
    });
  },
};
