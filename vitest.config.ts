import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';

import { playwright } from '@vitest/browser-playwright';

import { createCanaryReportCommand, resolveCanaryTarget } from './tests/browser/canary-harness.ts';
import type { CanaryTarget } from './tests/browser/canary-target.ts';

declare module 'vitest' {
  interface ProvidedContext {
    canaryTarget: CanaryTarget;
  }
}

const canaryTarget = resolveCanaryTarget();

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        plugins: [
          // The plugin will run tests for the stories defined in your Storybook config
          // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
          storybookTest({ configDir: path.join(import.meta.dirname, '.storybook') }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'canary',
          include: ['tests/browser/**/*.test.ts'],
          provide: {
            canaryTarget,
          },
          browser: {
            enabled: true,
            headless: canaryTarget.headless,
            provider: playwright({
              launchOptions: {
                executablePath: canaryTarget.executablePath,
                args: canaryTarget.args,
              },
            }),
            instances: [{ browser: 'chromium' }],
            commands: {
              recordCanaryEnvironment: createCanaryReportCommand(canaryTarget),
            },
          },
        },
      },
    ],
  },
});
