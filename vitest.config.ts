import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';

import { playwright } from '@vitest/browser-playwright';

import { createCanaryReporting, resolveCanaryTarget } from './tests/browser/canary-harness.ts';
import { CANARY_HEADLESS, CANARY_TEST_INCLUDE, type CanaryTarget } from './tests/browser/canary-target.ts';

declare module 'vitest' {
  interface ProvidedContext {
    canaryTarget: CanaryTarget;
  }
}

function createCanaryTargetGetter(): () => CanaryTarget {
  let cached: CanaryTarget | undefined;
  return () => {
    cached ??= resolveCanaryTarget();
    return cached;
  };
}

function createCanaryProvider(getTarget: () => CanaryTarget): ReturnType<typeof playwright> {
  const base = playwright();
  let resolvedProvider: ReturnType<typeof playwright> | undefined;
  const getProvider = () => {
    const target = getTarget();
    resolvedProvider ??= playwright({
      launchOptions: {
        executablePath: target.executablePath,
        args: target.args,
      },
    });
    return resolvedProvider;
  };
  return {
    ...base,
    prewarm(ctx) {
      let provider: ReturnType<typeof playwright>;
      try {
        provider = getProvider();
      } catch {
        // Defer missing-Canary errors to providerFactory so they surface through Vitest's normal provider flow.
        return;
      }
      provider.prewarm?.(ctx);
    },
    providerFactory(project) {
      const target = getTarget();
      project.provide('canaryTarget', target);
      return getProvider().providerFactory(project);
    },
  };
}

const getCanaryTarget = createCanaryTargetGetter();
const canaryProjectName = 'canary';
const canaryInstanceName = `${canaryProjectName} (chromium)`;
const canaryReporting = createCanaryReporting(canaryInstanceName, getCanaryTarget);

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  test: {
    reporters: ['default', canaryReporting.reporter],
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
        // The recipe tests import a story; pre-bundling its dependency avoids a mid-run reload.
        optimizeDeps: { include: ['storybook/test'] },
        test: {
          name: canaryProjectName,
          include: [CANARY_TEST_INCLUDE],
          browser: {
            enabled: true,
            headless: CANARY_HEADLESS,
            provider: createCanaryProvider(getCanaryTarget),
            instances: [{ browser: 'chromium', name: canaryInstanceName }],
            commands: {
              recordCanaryEnvironment: canaryReporting.recordCanaryEnvironment,
            },
          },
        },
      },
    ],
  },
});
