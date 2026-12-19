import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { syncDocVersions } from '../doc-versions.ts';
import { syncErrorPages } from '../error-pages.ts';
import { DOCS_EXPORT_MAP, DOCS_SUMMARY, type DocsTools, inspectDocs } from './docs.ts';
import type { RuleDecision } from './vendoring-rules.ts';

export type DocsSyncRunners = {
  readonly syncDocVersions?: (input: { readonly workspaceRoot: string; readonly check: boolean }) => {
    readonly changed: readonly string[];
    readonly violations: readonly string[];
  };
  readonly syncErrorPages?: (input: { readonly workspaceRoot: string; readonly check: boolean }) => {
    readonly changed: readonly string[];
    readonly violations: readonly string[];
  };
};

function toViolation(subRule: 'DOCSR-03.1' | 'DOCSR-03.4', fallbackPlace: string, line: string): Violation {
  const colon = line.indexOf(': ');
  const packageKey =
    colon > 0 && !line.slice(0, colon).includes(' ') ? `./${line.slice(0, colon).replace(/^\.\//, '')}` : fallbackPlace;
  const message = colon > 0 && !line.slice(0, colon).includes(' ') ? line.slice(colon + 2) : line;
  return { rule: 'package-json', subRule, packageKey, message };
}

/**
 * DOCSR-01: docs folder placement/skills/git/Prettier/ESLint ignores (.1), `SUMMARY.md` seven sections and page
 * coverage (.2), and `export-map.json` (.3).
 */
export function decideDocsr01(workspaceRoot: string, manifest: NpmManifest, tools?: DocsTools): RuleDecision {
  const inspection = inspectDocs(workspaceRoot, manifest, tools);
  const violations: Violation[] = inspection.violations.map((v): Violation => {
    if (v.packageKey.endsWith(DOCS_EXPORT_MAP) || v.message.includes(DOCS_EXPORT_MAP)) {
      return { ...v, subRule: 'DOCSR-01.3' };
    }
    if (
      v.packageKey.endsWith(DOCS_SUMMARY) ||
      v.message.includes(DOCS_SUMMARY) ||
      v.message.includes('section ') ||
      v.message.includes('not a section')
    ) {
      return { ...v, subRule: 'DOCSR-01.2' };
    }
    return { ...v, subRule: 'DOCSR-01.1' };
  });
  return { violations, undecided: [] };
}

/**
 * DOCSR-02: installation page runs as written (.1, DOCSI-03), quickstart/tutorial/guide pages quote tested blocks
 * (.2, DOCSI-04), and every block comes from a listed source run by a lane (.3, DOCSI-04).
 */
export function decideDocsr02(): RuleDecision {
  return {
    violations: [],
    undecided: [
      'DOCSR-02.1 (installation page structure and runnable install lane) has no automated check yet (DOCSI-03)',
      'DOCSR-02.2 and DOCSR-02.3 (quoted tested blocks and listed sources) have no automated check yet (DOCSI-04)',
    ],
  };
}

/**
 * DOCSR-03: generated doc versions (.1), quoted revert messages (.2, DOCSI-06), generated READMEs (.3, DOCSI-07),
 * and generated `@fhevm/forge` error pages (.4).
 */
export function decideDocsr03(workspaceRoot: string, runners: DocsSyncRunners = {}): RuleDecision {
  const versionsResult = (runners.syncDocVersions ?? syncDocVersions)({ workspaceRoot, check: true });
  const errorsResult = (runners.syncErrorPages ?? syncErrorPages)({ workspaceRoot, check: true });

  const violations: Violation[] = [
    ...versionsResult.violations.map((line) => toViolation('DOCSR-03.1', './docs', line)),
    ...errorsResult.violations.map((line) =>
      toViolation('DOCSR-03.4', './foundry/forge-fhevm-std/docs/reference', line),
    ),
  ];

  return {
    violations,
    undecided: [
      'DOCSR-03.2 (quoted revert messages match code builders) has no automated check yet (DOCSI-06)',
      'DOCSR-03.3 (published product READMEs generated from pages) has no automated check yet (DOCSI-07)',
    ],
  };
}

/**
 * DOCSR-04: reference prose conventions (.1, prompt), owner writing standard (.2, prompt), doc site isolation (.3,
 * DOCSI-08), and pre-publish doc gate (.4, DOCSI-09).
 */
export function decideDocsr04(): RuleDecision {
  return {
    violations: [],
    undecided: [
      'DOCSR-04.3 (doc site isolation) has no automated check yet (DOCSI-08)',
      'DOCSR-04.4 (pre-publish doc gate) has no automated check yet (DOCSI-09)',
    ],
  };
}
