/**
 * Harness for the browser capability probes that gate the primitives on
 * demonstrated Chrome Canary behavior. Probes live in verification tooling so
 * one missing experiment can never disable unrelated primitives at import time.
 */

/** Outcome of one capability probe run. */
export interface ProbeResult {
  id: string;
  /** Human-readable feature name used in failure messages. */
  feature: string;
  /** Primitive tags whose support claim depends on this feature. */
  primitives: string[];
  /** Launch flags this feature needs beyond the noise-only baseline. */
  requiredFlags: string[];
  ok: boolean;
  failures: string[];
  notes: string[];
}

/** Services handed to a probe while its fixture is mounted. */
export interface ProbeContext {
  /** Container holding the probe's fixture markup. */
  container: HTMLElement;
  /** Record a behavior expectation; a falsy condition becomes a failure. */
  check(condition: unknown, detail: string): void;
  /** Poll a behavior expectation and fail with `detail` if it never holds. */
  waitFor(condition: () => unknown, detail: string): Promise<void>;
  /** Record an observation or manual follow-up without failing the probe. */
  note(text: string): void;
}

export interface CapabilityProbe {
  id: string;
  /** Human-readable feature name used in failure messages. */
  feature: string;
  /** Primitive tags whose support claim depends on this feature. */
  primitives: string[];
  /** Launch flags this feature needs beyond the noise-only baseline. */
  requiredFlags: string[];
  /** Small HTML fixture mounted for the check. */
  fixture: string;
  verify(context: ProbeContext): Promise<void> | void;
}

const WAIT_TIMEOUT_MS = 3000;
const WAIT_INTERVAL_MS = 50;

/** Mount a probe fixture, run its behavior checks and release the fixture. */
export async function runProbe(probe: CapabilityProbe): Promise<ProbeResult> {
  const failures: string[] = [];
  const notes: string[] = [];
  const container = document.createElement('div');
  container.dataset.probe = probe.id;
  container.innerHTML = probe.fixture;
  document.body.append(container);
  const context: ProbeContext = {
    container,
    check(condition, detail) {
      if (!condition) failures.push(detail);
    },
    async waitFor(condition, detail) {
      const deadline = performance.now() + WAIT_TIMEOUT_MS;
      for (;;) {
        if (condition()) return;
        if (performance.now() >= deadline) {
          failures.push(detail);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, WAIT_INTERVAL_MS));
      }
    },
    note: (text) => notes.push(text),
  };
  try {
    await probe.verify(context);
  } catch (error) {
    failures.push(`the probe crashed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    container.remove();
  }
  return {
    id: probe.id,
    feature: probe.feature,
    primitives: probe.primitives,
    requiredFlags: probe.requiredFlags,
    ok: failures.length === 0,
    failures,
    notes,
  };
}

/**
 * The message shown when a probe fails. Every failure names the feature and
 * each primitive whose support claim it affects, so a red run identifies what
 * is missing and what it blocks.
 */
export function formatProbeFailure(result: ProbeResult): string {
  const lines = [
    `Capability probe failed for feature "${result.feature}".`,
    `Affected primitives: ${result.primitives.join(', ')}.`,
  ];
  if (result.requiredFlags.length > 0) {
    lines.push(
      `Required launch flags: ${result.requiredFlags.join(' ')}. ` +
        'Run the suite with these flags before trusting this result.',
    );
  }
  lines.push(
    'The affected primitives cannot be claimed supported until this behavior is demonstrated on the target build.',
  );
  for (const failure of result.failures) lines.push(`  - ${failure}`);
  if (result.notes.length > 0) {
    lines.push('Notes:');
    for (const note of result.notes) lines.push(`  - ${note}`);
  }
  return lines.join('\n');
}
