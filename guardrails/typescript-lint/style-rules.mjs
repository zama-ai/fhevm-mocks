// The TypeScript style that ESLint and typescript-eslint ship no rule for. The three layout rules fix
// themselves; the rules made from a selector only report.

const indentOf = (sourceCode, node) => /^\s*/.exec(sourceCode.lines[node.loc.start.line - 1])?.[0] ?? '';

/** Imports form one block: no blank line between two of them. */
export const importBlock = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: { blank: 'Write the imports as one block, with no blank line between them.' },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program(program) {
        for (const [index, node] of program.body.entries()) {
          const next = program.body[index + 1];
          if (node.type !== 'ImportDeclaration' || next?.type !== 'ImportDeclaration') continue;
          const between = sourceCode.text.slice(node.range[1], next.range[0]);
          // A comment between two imports belongs to the second one: leave the gap to the author.
          if (between.trim() !== '' || !/\n[^\S\n]*\n/.test(between)) continue;
          context.report({
            node: next,
            messageId: 'blank',
            fix: (fixer) => fixer.replaceTextRange([node.range[1], next.range[0]], '\n'),
          });
        }
      },
    };
  },
};

/** The doc comment of a function or a method opens and closes on lines of its own. */
export const functionDocLines = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: { oneLine: 'Write the doc comment of a function on its own lines: `/**`, the text, `*/`.' },
  },
  create(context) {
    const { sourceCode } = context;
    const check = (node) => {
      const target = node.parent.type.startsWith('Export') ? node.parent : node;
      const comment = attachedComments(sourceCode, target).at(-1);
      if (comment?.type !== 'Block' || !comment.value.startsWith('*')) return;
      if (comment.loc.start.line !== comment.loc.end.line) return;
      const indent = indentOf(sourceCode, comment);
      context.report({
        loc: comment.loc,
        messageId: 'oneLine',
        fix: (fixer) =>
          fixer.replaceTextRange(comment.range, `/**\n${indent} * ${comment.value.slice(1).trim()}\n${indent} */`),
      });
    };
    return { FunctionDeclaration: check, TSDeclareFunction: check, MethodDefinition: check };
  },
};

/**
 * Each field of an object type or an object literal has its own line, from two fields on. Prettier keeps the break
 * after `{`.
 */
export const fieldPerLine = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: { shared: 'Write each field on its own line: put a line break after `{`.' },
  },
  create(context) {
    const { sourceCode } = context;
    const check = (node, fields) => {
      if (fields.length < 2) return;
      const open = sourceCode.getFirstToken(node);
      if (open.loc.start.line !== fields[0].loc.start.line) return;
      context.report({
        node,
        messageId: 'shared',
        fix: (fixer) => fixer.insertTextAfter(open, '\n'),
      });
    };
    return {
      ObjectExpression: (node) => check(node, node.properties),
      // Prettier joins the type of a destructured parameter, or of the only parameter, back onto one line, so both
      // are left alone.
      TSTypeLiteral: (node) => {
        const annotated = node.parent.type === 'TSTypeAnnotation' ? node.parent.parent : undefined;
        const params = annotated?.parent.params;
        const isOnlyParameter = params?.length === 1 && params[0] === annotated;
        if (annotated?.type !== 'ObjectPattern' && !isOnlyParameter) check(node, node.members);
      },
      TSInterfaceBody: (node) => check(node, node.body),
    };
  },
};

/** A rule that reports every node a selector matches. Unlike `no-restricted-syntax`, each one has its own name. */
const refuse = (selector, message) => ({
  meta: { type: 'suggestion', schema: [], messages: { refused: message } },
  create: (context) => ({ [selector]: (node) => context.report({ node, messageId: 'refused' }) }),
});

export const typeImportsFirst = refuse(
  "ImportDeclaration[importKind='value'] ~ ImportDeclaration[importKind='type']",
  'Put every `import type` statement before the value imports.',
);

/** Types have their own `import type` statement. The fix writes it just above the value import. */
export const separateTypeImports = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: { mixed: 'Import types in their own `import type` statement.' },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      "ImportDeclaration[importKind='value']"(node) {
        const types = node.specifiers.filter(({ importKind }) => importKind === 'type');
        if (types.length === 0) return;

        const fix = (fixer) => {
          const others = node.specifiers.filter((specifier) => !types.includes(specifier));
          const named = others.filter(({ type }) => type === 'ImportSpecifier').map((s) => sourceCode.getText(s));
          const main = others.filter(({ type }) => type !== 'ImportSpecifier').map((s) => sourceCode.getText(s));
          const values = [...main, ...(named.length > 0 ? [`{ ${named.join(', ')} }`] : [])].join(', ');
          // Without the inline `type` keyword: `type A as B` becomes `A as B`.
          const typeNames = types.map((s) => sourceCode.text.slice(s.imported.range[0], s.range[1])).join(', ');
          const from = ` from ${sourceCode.text.slice(node.source.range[0], node.range[1])}`;
          const typeImport = `import type { ${typeNames} }${from}`;
          return fixer.replaceText(node, values === '' ? typeImport : `${typeImport}\nimport ${values}${from}`);
        };
        // A comment inside the statement would be lost.
        const hasComment = sourceCode.getCommentsInside(node).length > 0;
        context.report({ node, messageId: 'mixed', fix: hasComment ? undefined : fix });
      },
    };
  },
};

export const typedParameters = refuse(
  ':matches(ArrowFunctionExpression, FunctionExpression, FunctionDeclaration) > ' +
    ':matches(Identifier, ObjectPattern, ArrayPattern, RestElement).params:not([typeAnnotation])',
  'Give every parameter an explicit type, even in a callback.',
);

/**
 * A `let` without a value, and an empty array or object, do not show what they will hold. The variable of a `for…of`
 * or a `for…in` is left alone: the loop gives it its value.
 */
export const typedVariables = refuse(
  ":not(ForOfStatement, ForInStatement) > VariableDeclaration[kind='let'] > " +
    'VariableDeclarator[init=null]:not([id.typeAnnotation]), ' +
    "VariableDeclarator[init.type='ArrayExpression'][init.elements.length=0]:not([id.typeAnnotation]), " +
    "VariableDeclarator[init.type='ObjectExpression'][init.properties.length=0]:not([id.typeAnnotation])",
  'Give the variable an explicit type: its value does not show what it will hold.',
);

/** A function takes few arguments, 3 by default. The option `max` changes it. */
export const objectArgument = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { max: { type: 'integer', minimum: 0 } },
        additionalProperties: false,
      },
    ],
    messages: { refused: 'Pass one typed object when a function takes more than {{max}} argument(s).' },
  },
  create(context) {
    const max = context.options[0]?.max ?? 3;
    return {
      FunctionDeclaration(node) {
        if (node.params.length > max) context.report({ node, messageId: 'refused', data: { max } });
      },
    };
  },
};

export const noNullType = refuse(
  'TSUnionType > TSNullKeyword',
  'An absent value is `undefined`. Use `null` only where an outside format requires it.',
);

/** The names that a module exports apart from their declaration: `export { f }`, `export default f`, `export = f`. */
const exportedNames = (program) => {
  const names = new Set();
  for (const node of program.body) {
    if (node.type === 'ExportNamedDeclaration' && node.source === null) {
      for (const { local } of node.specifiers) names.add(local.name);
    } else if (node.type === 'ExportDefaultDeclaration' && node.declaration.type === 'Identifier') {
      names.add(node.declaration.name);
    } else if (node.type === 'TSExportAssignment' && node.expression.type === 'Identifier') {
      names.add(node.expression.name);
    }
  }
  return names;
};

/** Tells whether the module exports a function, or a method through its class. */
const exportedFunctionTest = (sourceCode) => {
  const names = exportedNames(sourceCode.ast);
  const isExportedDeclaration = (node) =>
    node.parent.type.startsWith('Export') ||
    [node, ...(node.declarations ?? [])].some(({ id }) => id !== undefined && id !== null && names.has(id.name));
  const isPublicMethod = (node) =>
    node.type === 'MethodDefinition' &&
    node.key.type !== 'PrivateIdentifier' &&
    node.accessibility !== 'private' &&
    isExportedDeclaration(node.parent.parent);
  return (node) => isPublicMethod(node) || isExportedDeclaration(node);
};

const isFunction = (node) => node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';

/**
 * A function at the top level of a module that the module does not export starts with `_`. No fix: a rename would
 * leave the old name in the comments.
 */
export const privateFunctionPrefix = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: { prefix: '`{{name}}` is not exported, so it is private to this module: name it `_{{name}}`.' },
  },
  create(context) {
    return {
      Program(program) {
        const exported = exportedNames(program);
        const functions = [];
        for (const node of program.body) {
          if (node.type === 'FunctionDeclaration') {
            functions.push(node.id);
          } else if (node.type === 'VariableDeclaration') {
            functions.push(...node.declarations.filter(({ init }) => isFunction(init)).map(({ id }) => id));
          }
        }
        for (const node of functions) {
          if (node.name.startsWith('_') || exported.has(node.name)) continue;
          context.report({ node, messageId: 'prefix', data: { name: node.name } });
        }
      },
    };
  },
};

/** Comments that a tool reads, or that separate two sections. They document no function. */
const MARKER =
  /^\s*(?:\/+$|eslint-|prettier-ignore|biome-ignore|@ts-|(?:v8|c8|istanbul) ignore|#?(?:end)?region\b|(?:BEGIN|END)\b)/;

/** The comments that touch `target`: no blank line between them, nor before it. */
const attachedComments = (sourceCode, target) => {
  const attached = [];
  let line = target.loc.start.line;
  for (const comment of sourceCode.getCommentsBefore(target).reverse()) {
    // A comment after some code, on the same line, belongs to that code.
    const before = sourceCode.lines[comment.loc.start.line - 1].slice(0, comment.loc.start.column);
    if (comment.loc.end.line !== line - 1 || before.trim() !== '') break;
    attached.unshift(comment);
    line = comment.loc.start.line;
  }
  return attached;
};

/**
 * The comment above a function, a method, a `type` or an `interface` is JSDoc. The fix leaves out what is exported:
 * its JSDoc is shown to users, and a `//` comment may be internal.
 *
 * The option `markers` adds sources of regular expressions, for the comments that a tool of the repository reads.
 */
export const functionDocJsdoc = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [
      {
        type: 'object',
        properties: { markers: { type: 'array', items: { type: 'string', minLength: 1 } } },
        additionalProperties: false,
      },
    ],
    messages: {
      jsdoc: 'Write the comment of a function as JSDoc: `/** ... */`.',
      exported:
        'Write the comment of a function as JSDoc: `/** ... */`. This function is exported: ' +
        'say what it does, and move the reasons into the body.',
      type: 'Write the comment of a type as JSDoc: `/** ... */`.',
      exportedType:
        'Write the comment of a type as JSDoc: `/** ... */`. This type is exported: say what it is, for its users.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const isExportedFunction = exportedFunctionTest(sourceCode);
    const markers = [MARKER, ...(context.options[0]?.markers ?? []).map((source) => new RegExp(source))];
    const isMarker = ({ value }) => markers.some((marker) => marker.test(value));
    // A link to the code that proves a comment is for agents: `comment-lint` refuses it in JSDoc.
    const { codeLink = '@see-code', noCode = '@no-code' } = context.settings.commentTags ?? {};
    const isLink = ({ value }) => [codeLink, noCode].includes(/^\s*(@[\w:-]+)/.exec(value)?.[1]);

    const check = (node, messages = { local: 'jsdoc', exported: 'exported' }) => {
      const isExported = isExportedFunction(node);
      const comments = attachedComments(sourceCode, node.parent.type.startsWith('Export') ? node.parent : node);
      const plain = comments.filter(({ type, value }) => !(type === 'Block' && value.startsWith('*')));
      if (plain.length === 0 || plain.every(isMarker)) return;
      if (plain.some(isLink)) return;
      // A section title sits between two separators.
      if (plain.some(({ value }) => /^\/+$/.test(value))) return;

      const isSimple = plain.length === comments.length && plain.every((c) => c.type === 'Line' && !isMarker(c));
      const indent = indentOf(sourceCode, plain[0]);
      const lines = plain.map(({ value }) => `${indent} *${value.trimEnd()}`);
      const canFix = isSimple && !isExported && plain.every(({ value }) => !value.includes('*/'));
      context.report({
        loc: { start: plain[0].loc.start, end: plain.at(-1).loc.end },
        messageId: isExported ? messages.exported : messages.local,
        fix: canFix
          ? (fixer) =>
              fixer.replaceTextRange(
                [plain[0].range[0], plain.at(-1).range[1]],
                `/**\n${lines.join('\n')}\n${indent} */`,
              )
          : undefined,
      });
    };
    const checkFunction = (node) => check(node);
    const checkType = (node) => check(node, { local: 'type', exported: 'exportedType' });
    return {
      FunctionDeclaration: checkFunction,
      TSDeclareFunction: checkFunction,
      MethodDefinition: checkFunction,
      VariableDeclaration: (node) => {
        if (node.declarations.some(({ init }) => isFunction(init))) check(node);
      },
      TSTypeAliasDeclaration: checkType,
      TSInterfaceDeclaration: checkType,
    };
  },
};

/** The type written on a parameter, whatever its form: `a: T`, `{ a }: T`, `a: T = 1`, `...a: T`. */
const parameterType = (param) =>
  param.type === 'AssignmentPattern' ? param.left.typeAnnotation : param.typeAnnotation;

/**
 * The types that an exported function names in its parameters and its result are exported too, when the same file
 * defines them. Otherwise a caller cannot name them, and writes a copy. Methods are left out: callers use a class
 * through its interface. No fix: an export may widen the public API.
 */
export const exportedFunctionTypes = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      hidden:
        'The exported function uses the type `{{name}}`, which is not exported: a caller cannot name it. Export it.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const isExportedFunction = exportedFunctionTest(sourceCode);
    const exported = exportedNames(sourceCode.ast);
    const hidden = new Set(
      sourceCode.ast.body
        .filter(({ type }) => /^(?:TSTypeAlias|TSInterface|TSEnum|Class)Declaration$/.test(type))
        .map(({ id }) => id.name)
        .filter((name) => !exported.has(name)),
    );

    const typeNames = (node, found = []) => {
      if (node === undefined || node === null) return found;
      if (node.type === 'TSTypeReference' && node.typeName.type === 'Identifier') found.push(node.typeName);
      for (const key of sourceCode.visitorKeys[node.type] ?? []) {
        for (const child of [node[key]].flat()) typeNames(child, found);
      }
      return found;
    };
    const check = (node, fn) => {
      if (!isExportedFunction(node)) return;
      const generics = (fn.typeParameters?.params ?? []).map(({ name }) => name.name);
      const seen = new Set(generics);
      for (const type of [fn.typeParameters, ...fn.params.map(parameterType), fn.returnType]) {
        for (const reference of typeNames(type)) {
          if (seen.has(reference.name) || !hidden.has(reference.name)) continue;
          seen.add(reference.name);
          context.report({ node: reference, messageId: 'hidden', data: { name: reference.name } });
        }
      }
    };
    return {
      FunctionDeclaration: (node) => check(node, node),
      TSDeclareFunction: (node) => check(node, node),
      VariableDeclaration: (node) => {
        for (const { init } of node.declarations) if (isFunction(init)) check(node, init);
      },
    };
  },
};

/**
 * The fields of the object that a function takes are `readonly`: a function does not change what its caller gave it.
 * It checks the object types written on a parameter, those of the same file that a parameter names, and every type
 * named `...Parameters`. Only the fields, not what they hold. A field that the file writes to, as a counter that a
 * function fills for its caller, is left alone.
 */
export const readonlyParameters = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: { mutable: 'Make `{{name}}` readonly: a function does not change the object it receives.' },
  },
  create(context) {
    const { sourceCode } = context;
    const fieldsByType = new Map();
    const used = new Set();
    const fields = new Set();
    const written = new Set();

    const checkWrite = (target) => {
      if (target.type !== 'MemberExpression' || target.object.type === 'ThisExpression') return;
      if (target.computed && target.property.type !== 'Literal') return;
      written.add(String(target.computed ? target.property.value : target.property.name));
    };
    /** Reads the object types in `type`, and remembers the names of the others. */
    const visit = (type) => {
      if (type?.type === 'TSTypeLiteral') for (const member of type.members) fields.add(member);
      if (type?.type === 'TSIntersectionType' || type?.type === 'TSUnionType') type.types.forEach(visit);
      if (type?.type === 'TSTypeReference' && type.typeName.type === 'Identifier') used.add(type.typeName.name);
    };
    const checkFunction = (node) => {
      for (const param of node.params) visit(parameterType(param)?.typeAnnotation);
    };
    return {
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,
      TSDeclareFunction: checkFunction,
      TSEmptyBodyFunctionExpression: checkFunction,
      TSMethodSignature: checkFunction,
      TSFunctionType: checkFunction,
      AssignmentExpression: (node) => checkWrite(node.left),
      UpdateExpression: (node) => checkWrite(node.argument),
      TSTypeAliasDeclaration: (node) => fieldsByType.set(node.id.name, () => visit(node.typeAnnotation)),
      TSInterfaceDeclaration: (node) =>
        fieldsByType.set(node.id.name, () => {
          for (const member of node.body.body) fields.add(member);
        }),
      'Program:exit'() {
        for (const name of fieldsByType.keys()) if (name.endsWith('Parameters')) used.add(name);
        // A type may name another one: the set grows while it is read.
        for (const name of used) fieldsByType.get(name)?.();
        for (const field of fields) {
          if (
            field.type !== 'TSPropertySignature' ||
            field.readonly ||
            written.has(String(field.key.name ?? field.key.value))
          )
            continue;
          context.report({
            node: field,
            messageId: 'mutable',
            data: { name: sourceCode.getText(field.key) },
            fix: (fixer) => fixer.insertTextBefore(field, 'readonly '),
          });
        }
      },
    };
  },
};

const SEPARATOR_MAX = 80;

/**
 * A separator is a line of at most 80 slashes, with a blank line above and below. A section title is one line between
 * two separators: then the blank lines go around the three.
 */
export const separatorLines = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: {
      blank: 'Put a blank line {{side}} the separator.',
      long: 'A separator has at most 80 characters.',
      title: 'Only a title of one line goes between two separators: write the rest below, after a blank line.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const { lines } = sourceCode;
    // Line numbers start at 1, and `lines` at 0. Undefined before the first line and after the last one.
    const textOf = (line) => lines[line - 1]?.trim();

    return {
      Program() {
        // From the comments, not from the lines: a text template may hold the same characters.
        const separators = new Map(
          sourceCode
            .getAllComments()
            .filter(
              ({ type, value, loc }) =>
                type === 'Line' && /^\/{8,}$/.test(value) && textOf(loc.start.line) === `//${value}`,
            )
            .map((comment) => [comment.loc.start.line, comment]),
        );
        let done = 0;

        for (const [first, separator] of separators) {
          if (separator.value.length + 2 > SEPARATOR_MAX) {
            context.report({
              loc: separator.loc,
              messageId: 'long',
              fix: (fixer) => fixer.replaceText(separator, '/'.repeat(SEPARATOR_MAX)),
            });
          }
          if (first <= done) continue;

          let last = first + 1;
          while (!separators.has(last) && textOf(last)?.startsWith('//')) last += 1;

          const hasTitle = separators.has(last) && last > first + 1;
          if (!hasTitle) last = first;
          if (last > first + 2) context.report({ loc: separator.loc, messageId: 'title' });
          done = last;

          // Prettier removes a blank line just inside a pair of brackets.
          const above = textOf(first - 1);
          if (above && !/[{([]$/.test(above)) {
            context.report({
              loc: separator.loc,
              messageId: 'blank',
              data: { side: 'above' },
              fix: (fixer) =>
                fixer.insertTextBeforeRange([sourceCode.getIndexFromLoc({ line: first, column: 0 }), 0], '\n'),
            });
          }
          const below = textOf(last + 1);
          if (below && !/^[})\]]/.test(below)) {
            context.report({
              loc: separators.get(last).loc,
              messageId: 'blank',
              data: { side: 'below' },
              fix: (fixer) => fixer.insertTextAfter(separators.get(last), '\n'),
            });
          }
        }
      },
    };
  },
};

export const styleRules = {
  'import-block': importBlock,
  'function-doc-lines': functionDocLines,
  'function-doc-jsdoc': functionDocJsdoc,
  'field-per-line': fieldPerLine,
  'type-imports-first': typeImportsFirst,
  'separate-type-imports': separateTypeImports,
  'typed-parameters': typedParameters,
  'typed-variables': typedVariables,
  'separator-lines': separatorLines,
  'object-argument': objectArgument,
  'no-null-type': noNullType,
  'private-function-prefix': privateFunctionPrefix,
  'exported-function-types': exportedFunctionTypes,
  'readonly-parameters': readonlyParameters,
};
