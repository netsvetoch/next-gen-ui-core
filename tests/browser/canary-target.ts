/**
 * Shared description of the Chrome Canary target used by the verification
 * suite. This module stays free of Node and DOM APIs so both `vitest.config.ts`
 * and the browser tests can import it.
 */

/** Environment variable that overrides the Canary executable location. */
export const CANARY_EXECUTABLE_ENV = 'NGUI_CANARY_PATH';

/** Environment variable holding additional Chrome flags, separated by spaces. */
export const CANARY_FLAGS_ENV = 'NGUI_CANARY_FLAGS';

/**
 * Launch flags that only silence browser start-up noise. Feature experiments
 * are kept separate so the report shows exactly what the target build needed.
 */
export const CANARY_BASELINE_ARGS = ['--no-first-run', '--no-default-browser-check'];

/**
 * Launch flags that enable the experiments the capability probes have found
 * required on the target build. Each entry is named in the probe that needs it
 * and reaches the environment report through the recorded launch arguments.
 * Empty while the target build provides every probed feature without flags.
 */
export const CANARY_EXPERIMENT_ARGS: string[] = [];

/** Whether the Canary suite launches headless; shared with `test.browser.headless`. */
export const CANARY_HEADLESS = true;

/** Test files that make up the whole suite, relative to the project root. */
export const CANARY_TEST_INCLUDE = 'tests/browser/**/*.test.ts';

/** Report path relative to the project root. */
export const CANARY_REPORT_PATH = 'reports/canary-environment.json';

/** Where a partial run reports instead, so it never replaces the full report. */
export const CANARY_FILTERED_REPORT_PATH = 'reports/canary-environment.filtered.json';

export interface CanaryTarget {
  /** Exact Canary executable passed to the Playwright launch options. */
  executablePath: string;
  /** Launch arguments recorded in the environment report. */
  args: string[];
  /** Whether the suite launches headless; shared with `test.browser.headless`. */
  headless: boolean;
}
