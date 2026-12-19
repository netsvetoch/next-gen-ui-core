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
 * are added after their behavior check and stay visible in the report.
 */
export const CANARY_BASELINE_ARGS = ['--no-first-run', '--no-default-browser-check'];

/** Report path relative to the project root. */
export const CANARY_REPORT_PATH = 'reports/canary-environment.json';

export interface CanaryTarget {
  /** Exact Canary executable passed to the Playwright launch options. */
  executablePath: string;
  /** Launch arguments recorded in the environment report. */
  args: string[];
  /** Whether the suite launches headless; shared with `test.browser.headless`. */
  headless: boolean;
}
