import { expect, test } from 'vitest';

import type { CapabilityProbe } from './capability-harness.ts';
import { formatProbeFailure, runProbe } from './capability-harness.ts';
import { capabilityProbes } from './capability-probes.ts';

for (const probe of capabilityProbes) {
  test(`capability: ${probe.feature}`, async () => {
    const result = await runProbe(probe);
    expect(result.failures, formatProbeFailure(result)).toEqual([]);
  });
}

test('a failed probe names its feature and every affected primitive', async () => {
  const failing: CapabilityProbe = {
    id: 'deliberate-failure',
    feature: 'deliberate failure fixture',
    primitives: ['ngui-fake-one', 'ngui-fake-two'],
    requiredFlags: ['--enable-blink-features=FakeExperiment'],
    fixture: '<div></div>',
    verify({ check }) {
      check(false, 'the deliberate check did not hold');
    },
  };
  const result = await runProbe(failing);
  expect(result.ok).toBe(false);
  const message = formatProbeFailure(result);
  for (const named of [
    'deliberate failure fixture',
    'ngui-fake-one',
    'ngui-fake-two',
    '--enable-blink-features=FakeExperiment',
    'the deliberate check did not hold',
  ]) {
    expect(message, `the failure message does not name ${named}:\n${message}`).toContain(named);
  }
});

test('a crashing probe is reported like a failed check', async () => {
  const crashing: CapabilityProbe = {
    id: 'deliberate-crash',
    feature: 'deliberate crash fixture',
    primitives: ['ngui-fake-three'],
    requiredFlags: [],
    fixture: '<div></div>',
    verify() {
      throw new Error('the deliberate crash');
    },
  };
  const result = await runProbe(crashing);
  expect(result.ok).toBe(false);
  const message = formatProbeFailure(result);
  for (const named of ['deliberate crash fixture', 'ngui-fake-three', 'the deliberate crash']) {
    expect(message, `the failure message does not name ${named}:\n${message}`).toContain(named);
  }
});
