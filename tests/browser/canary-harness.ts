import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { BrowserCommand } from 'vitest/node';

import {
  CANARY_BASELINE_ARGS,
  CANARY_EXPERIMENT_ARGS,
  CANARY_EXECUTABLE_ENV,
  CANARY_FLAGS_ENV,
  CANARY_HEADLESS,
  CANARY_REPORT_PATH,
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

/**
 * Node-side command that stores what the browser reports about itself next to
 * the launch options the suite actually used.
 */
export function createCanaryReportCommand(
  getTarget: () => CanaryTarget,
): BrowserCommand<[version: string, platform: string, userAgent: string], string> {
  return ({ project }, version, platform, userAgent) => {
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
    const report = {
      generatedAt: new Date().toISOString(),
      browser: { version, platform, userAgent },
      launchOptions: {
        provider: 'playwright',
        engine: 'chromium',
        executablePath: target.executablePath,
        args: target.args,
        headless: project.config.browser.headless ?? target.headless,
      },
    };
    const reportPath = join(project.config.root, CANARY_REPORT_PATH);
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    return CANARY_REPORT_PATH;
  };
}
