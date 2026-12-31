import type { BuildOutcome } from './build.ts';
import type { Inventory } from './inventory.ts';
import type { RunPlan, Shard, Lane } from './lanes.ts';
import type { Locations } from './locations.ts';
import type { Progress } from './progress.ts';
import type { BuildReportInput, Report, LaneTiming } from './report.ts';
import type { ResolvedTest } from './selection.ts';
import type { TestOutcome } from './test-lifecycle.ts';
import { accessSync, constants, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runBuild } from './build.ts';
import { TestEngineError } from './errors.ts';
import { planRun } from './lanes.ts';
import { outputFilesIn } from './locations.ts';
import { createLocks } from './locks.ts';
import { environmentOfTest } from './nodes.ts';
import {
  interruptedRun,
  measuredDurationsAndTheDurationField,
  resourcesThatIsolationNeeds,
  timeLimitOfATest,
} from './open-questions.ts';
import { formatDuration } from './output.ts';
import { formatElapsed, watchProgress } from './progress.ts';
import { buildReport, countStates, writeReport } from './report.ts';
import { runTests } from './test-lifecycle.ts';
import { reportRunWarnings } from './warnings.ts';
import { errorMessage } from './utils.ts';

/** The log of the build, in the logs directory. No test has this name: the ID of a test starts with `test-`. */
const BUILD_LOG_NAME = 'build.log';

/** The signals that interrupt a run: Ctrl-C, a request to end, and a closed terminal. */
const INTERRUPTION_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

export type RunSelectionInput = {
  readonly locations: Locations;
  readonly inventory: Inventory;
  readonly resolved: readonly ResolvedTest[];
  readonly verbose: boolean;
  /** How long one test may take, in seconds. Undefined: as long as it takes. */
  readonly timeLimitSeconds: number | undefined;
  /** The command that builds the workspace before the tests. Undefined: the workspace is built already. */
  readonly buildCommand: string | undefined;
  /** The most lanes the run may have. */
  readonly maximumLanes: number;
  /** How many lanes can hold tests that use a live chain. */
  readonly liveChainLanes: number;
  /** The shard that the run is: its share of the selection. */
  readonly shard: Shard;
  /** The most lines of a node's output that the engine keeps. */
  readonly nodeLogLines: number;
  /** True: what the engine finds doubtful in the run fails it before any test starts. */
  readonly strict: boolean;
  /** How often, in seconds, the run prints the tests that are still running. Undefined: never. */
  readonly progressIntervalSeconds: number | undefined;
};

/**
 * Builds the workspace when the run was given a build command, runs the selected tests, then writes the final report.
 */
export async function runSelection(input: RunSelectionInput): Promise<Report> {
  const { locations } = input;
  const plan = _planOfRun(input);
  const { lanes } = plan;
  const entries = lanes.flatMap((lane: Lane) => lane.entries);

  _requireRoot(locations);
  _prepareLogsDirectory(locations.logsDirectory);

  const interruption = _watchForInterruption();
  const closedOutput = _tolerateClosedOutput();
  const progress = watchProgress({
    intervalMilliseconds:
      input.progressIntervalSeconds === undefined ? undefined : input.progressIntervalSeconds * 1000,
    write: (line: string) => {
      console.log(line);
    },
  });

  try {
    const build = await _buildOfRun({
      ...input,
      interruption: interruption.signal,
      progress,
    });

    console.log(
      `▶ Running ${entries.length} test(s) in ${lanes.length} lane(s)${_describeShard(input.shard)}, from ${locations.root}.`,
    );

    resourcesThatIsolationNeeds();

    const testsStartedAt = performance.now();
    const outcomes = await runTests({
      root: locations.root,
      lanes,
      ...outputFilesIn(locations.logsDirectory),
      environmentOfTest,
      timeLimitMilliseconds: timeLimitOfATest(input.timeLimitSeconds),
      nodeLogLines: input.nodeLogLines,
      verbose: input.verbose,
      interruption: interruption.signal,
      locks: createLocks(),
      onWait: progress.waiting,
      onStart: progress.started,
      onOutcome: (outcome: TestOutcome) => {
        progress.ended(outcome.id);
        _printOutcome(outcome);
      },
    });

    measuredDurationsAndTheDurationField();

    return _finishRun({
      locations,
      report: buildReport({
        ..._reportInput({
          input,
          plan,
        }),
        dryRun: false,
        outcomes,
        build,
        testsMilliseconds: performance.now() - testsStartedAt,
      }),
    });
  } finally {
    progress.stop();
    interruption.stopWatching();
    closedOutput.stopTolerating();
  }
}

type BuildOfRunInput = RunSelectionInput & {
  readonly interruption: AbortSignal;
  readonly progress: Progress;
};

/**
 * Builds the workspace once, before any test, when the run was given a build command.
 */
async function _buildOfRun(input: BuildOfRunInput): Promise<BuildOutcome | undefined> {
  if (input.buildCommand === undefined) return undefined;

  return runBuild({
    command: input.buildCommand,
    root: input.locations.root,
    logFile: join(input.locations.logsDirectory, BUILD_LOG_NAME),
    verbose: input.verbose,
    interruption: input.interruption,
    onStart: input.progress.buildStarted,
    onEnd: input.progress.buildEnded,
  });
}

/**
 * The shards of the selection and the lanes of the run, known before anything starts. Reports what the
 * engine finds doubtful in the selection, and fails there when the run is strict.
 */
function _planOfRun(input: RunSelectionInput): RunPlan {
  const entries = input.resolved.filter((entry: ResolvedTest) => entry.state === 'selected');
  const unavailable = input.resolved.filter((entry: ResolvedTest) => entry.state === 'unavailable');
  const plan = planRun({
    entries,
    maximum: input.maximumLanes,
    liveChainLanes: input.liveChainLanes,
    shard: input.shard,
  });

  // The whole selection is judged, not the shard: a shard that got no test is valid.
  reportRunWarnings({
    selectedCount: entries.length,
    unavailable,
    strict: input.strict,
  });

  return plan;
}

type ReportInputInput = {
  readonly input: RunSelectionInput;
  readonly plan: RunPlan;
};

/**
 * What a report holds of a run, whether the run was a dry run or not.
 */
function _reportInput(
  given: ReportInputInput,
): Pick<BuildReportInput, 'inventory' | 'resolved' | 'maximumLanes' | 'liveChainLanes' | 'shard' | 'shardOf'> {
  const { input, plan } = given;

  return {
    inventory: input.inventory,
    resolved: input.resolved,
    maximumLanes: input.maximumLanes,
    liveChainLanes: input.liveChainLanes,
    shard: input.shard,
    shardOf: plan.shardOf,
  };
}

/**
 * The shard of a run, for a person to read. Nothing for a run that is the whole selection.
 */
function _describeShard(shard: Shard): string {
  return shard.count === 1 ? '' : `, shard ${shard.number} of ${shard.count}`;
}

/**
 * Prints what a run would run, lane by lane, runs no test, and writes the final report.
 */
export function dryRunSelection(input: RunSelectionInput): Report {
  const { locations } = input;
  const plan = _planOfRun(input);
  const { lanes } = plan;

  _requireRoot(locations);

  // A dry run builds nothing: it only says what the run would build.
  if (input.buildCommand !== undefined) console.log(`would build  $ ${input.buildCommand}`);

  for (const lane of lanes) {
    for (const entry of lane.entries)
      console.log(`would run  lane ${lane.number}  ${entry.id}  $ ${entry.test.command}`);
  }

  return _finishRun({
    locations,
    report: buildReport({
      ..._reportInput({
        input,
        plan,
      }),
      dryRun: true,
      outcomes: new Map(),
      build: undefined,
    }),
  });
}

////////////////////////////////////////////////////////////////////////////////
// Before the run
////////////////////////////////////////////////////////////////////////////////

/**
 * Removes the report of an earlier run. A run does this first, before anything that can fail: a run
 * that ends without a report of its own must not leave the report of another run in its place.
 */
export function removeEarlierReport(locations: Locations): void {
  try {
    rmSync(locations.reportFile, { force: true });
  } catch (error) {
    throw new TestEngineError(`The earlier report ${locations.reportFile} cannot be removed: ${errorMessage(error)}`);
  }
}

/**
 * Checks what every test needs, so that a problem of the run fails the run and not each test.
 */
function _requireRoot(locations: Locations): void {
  if (statSync(locations.root, { throwIfNoEntry: false })?.isDirectory() !== true) {
    throw new TestEngineError(`The root ${locations.root} is not a directory.`);
  }
}

function _prepareLogsDirectory(directory: string): void {
  try {
    mkdirSync(directory, { recursive: true });
    accessSync(directory, constants.W_OK | constants.X_OK);
  } catch (error) {
    throw new TestEngineError(`The logs directory ${directory} is not writable: ${errorMessage(error)}`);
  }
}

////////////////////////////////////////////////////////////////////////////////
// During the run
////////////////////////////////////////////////////////////////////////////////

type Interruption = {
  readonly signal: AbortSignal;
  readonly stopWatching: () => void;
};

/**
 * Turns the first interruption signal that the engine receives into an abort of the run. Later signals
 * change nothing: stopping the commands takes a bounded time, and the engine then writes its report.
 */
function _watchForInterruption(): Interruption {
  const controller = new AbortController();
  const onSignal = (): void => {
    if (controller.signal.aborted) return;

    interruptedRun();
    controller.abort();
  };

  for (const signal of INTERRUPTION_SIGNALS) process.on(signal, onSignal);

  return {
    signal: controller.signal,
    stopWatching: () => {
      for (const signal of INTERRUPTION_SIGNALS) process.off(signal, onSignal);
    },
  };
}

type ClosedOutputTolerance = {
  readonly stopTolerating: () => void;
};

/**
 * Keeps the run alive when nobody reads the engine's output any more, as in `run | head`. The tests
 * still end, and the report is still written.
 */
function _tolerateClosedOutput(): ClosedOutputTolerance {
  const streams = [process.stdout, process.stderr];
  const ignoreClosedPipe = (error: NodeJS.ErrnoException): void => {
    if (error.code !== 'EPIPE') throw error;
  };

  for (const stream of streams) stream.on('error', ignoreClosedPipe);

  return {
    stopTolerating: () => {
      for (const stream of streams) stream.off('error', ignoreClosedPipe);
    },
  };
}

function _printOutcome(outcome: TestOutcome): void {
  const duration = formatDuration(outcome.durationMilliseconds);

  if (outcome.state === 'passed') {
    console.log(`✅ passed  lane ${outcome.lane}  ${outcome.id}  ${duration}`);
  } else {
    console.log(`❌ failed  lane ${outcome.lane}  ${outcome.id}  ${duration}  log: ${outcome.logFile}`);
  }
}

////////////////////////////////////////////////////////////////////////////////
// After the run
////////////////////////////////////////////////////////////////////////////////

/**
 * How long a run took: one line per lane, then the build, the tests and the total. The tests of a lane
 * run one after the other, and the lanes side by side, so the tests take as long as the longest lane.
 * Nothing for a dry run, which ran no test.
 */
function _timingLines(report: Report): readonly string[] {
  const { timing, build } = report;

  if (timing === undefined) return [];

  const width = Math.max(0, ...timing.lanes.map((lane: LaneTiming) => String(lane.tests).length));
  const lanes = timing.lanes.map((lane: LaneTiming) => {
    const waited = formatElapsed(lane.waitedMilliseconds);
    // A wait that rounds to no second says nothing.
    const wait = waited === '0s' ? '' : `, and waited ${waited}`;

    return `lane ${lane.lane}  ${String(lane.tests).padStart(width)} test(s)  ${formatElapsed(lane.durationMilliseconds)}${wait}`;
  });
  const parts = [
    ...(build === undefined ? [] : [`build ${formatElapsed(build.durationMilliseconds)}`]),
    `tests ${formatElapsed(timing.testsMilliseconds)}`,
    `total ${formatElapsed(timing.totalMilliseconds)}`,
  ];
  const [first = '', ...rest] = parts;

  return [
    ...lanes,
    `${first.charAt(0).toUpperCase()}${first.slice(1)}${rest.map((part: string) => `, ${part}`).join('')}.`,
  ];
}

type FinishRunInput = {
  readonly locations: Locations;
  readonly report: Report;
};

function _finishRun(input: FinishRunInput): Report {
  const { locations, report } = input;
  const counts = countStates(report);

  writeReport({
    report,
    file: locations.reportFile,
  });

  for (const line of _timingLines(report)) console.log(line);

  console.log(
    `${report.dryRun ? 'Dry run' : 'Run'}: ${counts.passed} passed, ${counts.failed} failed, ` +
      `${counts.skipped} skipped, ${counts.unavailable} unavailable, ${counts['not-selected']} not selected. ` +
      `Report: ${locations.reportFile}`,
  );

  return report;
}
