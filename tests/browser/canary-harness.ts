import { existsSync, globSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { BrowserCommand, Reporter } from 'vitest/node';

import {
  CANARY_BASELINE_ARGS,
  CANARY_EXPERIMENT_ARGS,
  CANARY_EXECUTABLE_ENV,
  CANARY_FILTERED_REPORT_PATH,
  CANARY_FLAGS_ENV,
  CANARY_HEADLESS,
  CANARY_REPORT_PATH,
  CANARY_TEST_INCLUDE,
  type CanaryTarget,
} from './canary-target.ts';

/** Well-known Canary install locations, checked in order per platform. */
function canaryCandidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  const override = env[CANARY_EXECUTABLE_ENV]?.trim();
  if (override) return [override];
  if (platform === 'win32') {
    return [
      join(env.LOCALAPPDATA ?? '', 'Google', 'Chrome SxS', 'Application', 'chrome.exe'),
      'C:\\Program Files\\Google\\Chrome SxS\\Application\\chrome.exe',
    ];
  }
  if (platform === 'darwin') {
    return ['/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary'];
  }
  return ['/usr/bin/google-chrome-canary', '/opt/google/chrome-canary/chrome'];
}

/**
 * Resolve the explicit Canary executable and launch flags. A missing
 * executable fails here instead of launching another browser.
 */
export function resolveCanaryTarget(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): CanaryTarget {
  const candidates = canaryCandidates(env, platform);
  const executablePath = candidates.find((candidate) => existsSync(candidate));
  if (!executablePath) {
    throw new Error(
      [
        'Chrome Canary executable not found. This suite verifies support on an explicit Canary build only.',
        `Set ${CANARY_EXECUTABLE_ENV} to the Canary executable, or install Chrome Canary in a standard location:`,
        ...candidates.map((candidate) => `  - ${candidate}`),
        'No other browser is substituted and no polyfill is used.',
      ].join('\n'),
    );
  }
  const extraArgs = (env[CANARY_FLAGS_ENV] ?? '').split(/\s+/).filter(Boolean);
  return {
    executablePath,
    args: [...CANARY_BASELINE_ARGS, ...CANARY_EXPERIMENT_ARGS, ...extraArgs],
    headless: CANARY_HEADLESS,
  };
}

type RecordCanaryEnvironment = BrowserCommand<[version: string, platform: string, userAgent: string], string>;

export function createCanaryReporting(
  projectName: string,
  getTarget: () => CanaryTarget,
): {
  recordCanaryEnvironment: RecordCanaryEnvironment;
  reporter: Reporter;
} {
  let browser: { version: string; platform: string; userAgent: string } | null = null;
  let launchOptions: (CanaryTarget & { provider: string; engine: string }) | null = null;
  let root: string | undefined;
  let allFilesRequested = false;

  // The browser command collects metadata; the reporter writes it once the results are final.
  const recordCanaryEnvironment: RecordCanaryEnvironment = ({ project }, version, platform, userAgent) => {
    const target = getTarget();
    for (const [name, value] of [
      ['version', version],
      ['platform', platform],
      ['userAgent', userAgent],
    ] as const) {
      if (typeof value !== 'string' || value.trim() === '') {
        throw new Error(`Canary environment report: the browser reported no ${name}.`);
      }
    }
    browser = { version, platform, userAgent };
    launchOptions = {
      provider: 'playwright',
      engine: 'chromium',
      ...target,
      headless: project.config.browser.headless ?? target.headless,
    };
    return CANARY_REPORT_PATH;
  };

  const reporter: Reporter = {
    onTestRunStart(specifications) {
      const own = specifications.filter(({ project }) => project.name === projectName);
      root = own[0]?.project.config.root;
      // Compare with the disk, not the resolved config, which CLI options such as --exclude narrow.
      const requested = new Set(own.map(({ moduleId }) => resolve(moduleId)));
      const cwd = root;
      allFilesRequested =
        cwd !== undefined && globSync(CANARY_TEST_INCLUDE, { cwd }).every((file) => requested.has(resolve(cwd, file)));
      browser = null;
      launchOptions = null;
    },
    onTestRunEnd(modules, unhandledErrors, reason) {
      if (!root) return;

      const totals = { passed: 0, failed: 0, skipped: 0, pending: 0 };
      const suites = modules
        .filter(({ project }) => project.name === projectName)
        .map((module) => {
          const tests = { passed: 0, failed: 0, skipped: 0, pending: 0 };
          for (const test of module.children.allTests()) {
            const { state } = test.result();
            tests[state]++;
            totals[state]++;
          }
          return { file: module.relativeModuleId, status: module.state(), tests };
        })
        .sort((a, b) => a.file.localeCompare(b.file));

      let status = reason;
      if (reason !== 'interrupted') {
        const failed = unhandledErrors.length > 0 || suites.some((suite) => suite.status === 'failed');
        status = failed ? 'failed' : 'passed';
      }

      const report = {
        generatedAt: new Date().toISOString(),
        browser,
        launchOptions,
        results: { status, files: suites.length, tests: totals, suites },
      };
      // Name, line and `.only` filters run every file but leave tests skipped.
      const complete = allFilesRequested && reason !== 'interrupted' && totals.skipped === 0 && totals.pending === 0;
      const reportPath = join(root, complete ? CANARY_REPORT_PATH : CANARY_FILTERED_REPORT_PATH);
      mkdirSync(dirname(reportPath), { recursive: true });
      writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    },
  };

  return { recordCanaryEnvironment, reporter };
}
