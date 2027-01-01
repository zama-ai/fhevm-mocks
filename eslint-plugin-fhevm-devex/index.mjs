// The workspace's own ESLint rules, as one local plugin, `fhevm-devex`. eslint.base.mjs (the policy layer of NR-46)
// decides which of them apply and at what severity; this file only defines them.

import { existsSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';

import { hashCommentsLanguage } from './hash-comments.mjs';
import { solidityCommentsLanguage } from './solidity-comments.mjs';
import { styleRules } from './style-rules.mjs';

/**
 * A generation name in a comment: `v13`, `v13.0`, `v14.1` (below 1.0, `v<minor>` and an optional patch), or `v1.0`,
 * `v1.1` (from 1.0 on, `v<major>.<minor>`). The same names as fhevm-npm/base/generation-names.ts, plus the patch
 * suffix a comment adds when it names a release of a generation.
 *
 * The guards keep it to whole words: `updateV13ToV14`, `v13BootstrapConfig`, Node `v22.23.5` and a tag such as
 * `v0.14.4` do not match. Hardhat `v2`/`v3` and extraData `v1`/`v2` carry no minor, so they do not match either.
 */
const GENERATION_NUMBER = /(?<![A-Za-z0-9_$.])v(?:1\d(?:\.\d+)?|[1-9]\.\d+)(?![A-Za-z0-9_])/g;

/**
 * Text between backticks is a number written on purpose: a value the code reads, such as a path or a package name
 * (R-05, case 4), or a past fact about one release, such as "`v14` added no contract" (R-05, case 3).
 */
const BACKTICK_SPAN = /`[^`\n]*`/g;

/**
 * The header a generator writes as a file's first comment. A generated file is fixed at its source (R-05, case 1),
 * and the copy may name its own generation, as the cleartext-config faces do ("The `v14` TypeScript face").
 */
const GENERATED_HEADER = /\bAUTO-GENERATED\b|\bDO NOT EDIT\b|@generated\b/;

/** @type {import('eslint').Rule.RuleModule} */
const noGenerationNumber = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Disallow naming a cleartext generation by its number (v13, v14.0, v1.0) in a comment; use the R-05 notation.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          // Regular-expression sources. A name that lies inside a match of one of these is allowed. eslint.base.mjs
          // passes none: a deliberate number is marked in the comment itself, in backticks.
          allow: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      generationNumber:
        "'{{name}}' names a generation by its number. Write the notation (`<vN>`, `<vN-1>`, `<N>`), or, for a " +
        'value the code needs or a past fact about one release, put the name in backticks: `{{name}}` (R-05).',
    },
  },

  create(context) {
    const allow = (context.options[0]?.allow ?? []).map((source) => new RegExp(source, 'g'));
    const sourceCode = context.sourceCode;

    return {
      Program() {
        const comments = sourceCode.getAllComments();
        if (comments.length > 0 && GENERATED_HEADER.test(comments[0].value)) return;
        for (const comment of comments) {
          // `comment.value` excludes the delimiters: `//` and `/*` are both two characters long.
          const valueStart = comment.range[0] + 2;
          // Blank the backticked spans in place, so every index still points at the same character.
          const text = comment.value.replace(BACKTICK_SPAN, (span) => ' '.repeat(span.length));
          const allowed = allowedRanges(comment.value, allow);

          for (const match of text.matchAll(GENERATION_NUMBER)) {
            const start = match.index;
            const end = start + match[0].length;
            if (allowed.some(([from, to]) => from <= start && end <= to)) continue;
            context.report({
              loc: {
                start: sourceCode.getLocFromIndex(valueStart + start),
                end: sourceCode.getLocFromIndex(valueStart + end),
              },
              messageId: 'generationNumber',
              data: { name: match[0] },
            });
          }
        }
      },
    };
  },
};

/** The [start, end) ranges of `text` that one of the `allow` patterns matches. */
function allowedRanges(text, patterns) {
  const ranges = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

/** The name of the package that a module specifier names, or undefined for a path, a `#` import or a `node:` module. */
function packageNameOf(specifier) {
  if (/^[./#]|^[a-z][a-z0-9+.-]*:/i.test(specifier)) return undefined;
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
  };
}

/** @type {import('eslint').Rule.RuleModule} */
const noDevPackageImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow importing a `…-dev` package from published code (NR-41).' },
    schema: [],
    messages: {
      devPackage:
        "'{{name}}' is a private development package: it is not on npm, so nobody who installs this package can " +
        'resolve the import. Import the published package instead (NR-41).',
    },
  },

  create(context) {
    return packageImportVisitor((node, name) => {
      if (name.endsWith('-dev')) context.report({ node, messageId: 'devPackage', data: { name } });
    });
  },
};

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
const noUndeclaredImport = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow importing, from published code, a package that its user does not get (NR-18).' },
    schema: [],
    messages: {
      undeclared:
        "The package.json of this package does not declare '{{name}}'. It resolves here only because another package " +
        'installed it. Add it to `dependencies` or `peerDependencies` (NR-18).',
      devOnly:
        "The package.json of this package declares '{{name}}' only in `devDependencies`, which npm does not install for " +
        'a user. Move it to `dependencies` or `peerDependencies` (NR-18).',
    },
  },

  create(context) {
    const packageJson = ownPackageJson(context.filename);
    if (packageJson === undefined) return {};
    const { dependencies, peerDependencies, optionalDependencies, devDependencies = {} } = packageJson;
    const installed = { ...dependencies, ...peerDependencies, ...optionalDependencies };

    return packageImportVisitor((node, name) => {
      if (name === packageJson.name || isBuiltin(name) || Object.hasOwn(installed, name)) return;
      const messageId = Object.hasOwn(devDependencies, name) ? 'devOnly' : 'undeclared';
      context.report({ node, messageId, data: { name } });
    });
  },
};

/**
 * A reference to a rule: the ID of an entry of the rule books in `rules/`, such as NR-41, FR-19a or R-05, or the file
 * `rules.md`. A longer word that ends like an ID, such as `ERR-05`, does not match.
 */
const RULE_REFERENCE = /(?<![A-Za-z0-9_-])(?:(?:NR|FR|QAR|R)-\d{2,3}[a-z]?|rules\.md)(?![A-Za-z0-9_])/gi;

/** @type {import('eslint').Rule.RuleModule} */
const noRuleReference = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow naming a rule of the repository in the comments and strings of published code (R-01).',
    },
    schema: [],
    messages: {
      ruleReference:
        "'{{name}}' names an internal rule, which the reader of published code cannot open. State the reason in one " +
        'sentence instead (R-01).',
    },
  },

  create(context) {
    const sourceCode = context.sourceCode;
    // Searches the source text, quotes and escapes included, so each index is a real position in the file.
    const check = (node) => {
      const [start, end] = node.range;
      for (const match of sourceCode.text.slice(start, end).matchAll(RULE_REFERENCE)) {
        const from = start + match.index;
        context.report({
          loc: {
            start: sourceCode.getLocFromIndex(from),
            end: sourceCode.getLocFromIndex(from + match[0].length),
          },
          messageId: 'ruleReference',
          data: { name: match[0] },
        });
      }
    };

    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) check(comment);
      },
      Literal(node) {
        if (typeof node.value === 'string') check(node);
      },
      TemplateElement: check,
    };
  },
};

export default {
  meta: { name: 'fhevm-devex' },
  languages: { 'solidity-comments': solidityCommentsLanguage, 'hash-comments': hashCommentsLanguage },
  rules: {
    'no-dev-package-import': noDevPackageImport,
    'no-generation-number': noGenerationNumber,
    'no-rule-reference': noRuleReference,
    'no-undeclared-import': noUndeclaredImport,
    ...styleRules,
  },
};
