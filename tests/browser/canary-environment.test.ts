import { commands } from 'vitest/browser';
import { expect, inject, test } from 'vitest';

import { CANARY_REPORT_PATH, type CanaryTarget } from './canary-target';

declare module 'vitest' {
  interface ProvidedContext {
    canaryTarget: CanaryTarget;
  }
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    recordCanaryEnvironment: (version: string, platform: string, userAgent: string) => Promise<string>;
  }
}

interface UserAgentDataLike {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    platform?: string;
    fullVersionList?: { brand: string; version: string }[];
  }>;
}

test('records the Canary build, platform and launch options', async () => {
  const target = inject('canaryTarget');
  const userAgent = navigator.userAgent;
  const userAgentData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData;
  // The reduced user agent hides the build number, so read it from the high
  // entropy values before falling back to the plain user agent.
  const highEntropy = await userAgentData?.getHighEntropyValues?.(['fullVersionList', 'platform']);
  const version =
    highEntropy?.fullVersionList?.find(({ brand }) => /^Google Chrome/.test(brand))?.version ??
    highEntropy?.fullVersionList?.find(({ brand }) => /Chrome/.test(brand))?.version ??
    /Chrome\/([\d.]+)/.exec(userAgent)?.[1] ??
    '';
  const platform = highEntropy?.platform ?? userAgentData?.platform ?? navigator.platform;

  expect(version, `the browser reports no Chrome build: ${userAgent}`).toMatch(/^\d+(\.\d+)*$/);
  // A reduced user agent only knows the major version; such a placeholder must
  // never pass as the recorded build number.
  expect(version, `the recorded build number is reduced to ${version}`).not.toMatch(/\.0\.0$/);
  expect(platform, 'the browser reports no platform').toBeTruthy();
  expect(target.executablePath, 'the launch options name no Canary executable').not.toBe('');
  expect(Array.isArray(target.args), 'the launch options record no flags').toBe(true);

  const reportPath = await commands.recordCanaryEnvironment(version, platform, userAgent);
  expect(reportPath).toBe(CANARY_REPORT_PATH);
});
