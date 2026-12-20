import { expect, test } from 'vitest';

import * as ngui from '../../src/index.js';
import readme from '../../README.md?raw';

const BASE_UI_COMPONENTS = [
  'Accordion',
  'Alert Dialog',
  'Autocomplete',
  'Avatar',
  'Button',
  'Checkbox',
  'Checkbox Group',
  'Collapsible',
  'Combobox',
  'Context Menu',
  'Dialog',
  'Drawer',
  'Field',
  'Fieldset',
  'Form',
  'Input',
  'Listbox',
  'Menu',
  'Menubar',
  'Meter',
  'Navigation Menu',
  'Number Field',
  'OTP Field',
  'Password Field',
  'Popover',
  'Preview Card',
  'Progress',
  'Radio Group',
  'Scroll Area',
  'Select',
  'Separator',
  'Slider',
  'Switch',
  'Tabs',
  'Toast',
  'Toggle',
  'Toggle Group',
  'Toolbar',
  'Tooltip',
] as const;

type Coverage =
  | { kind: 'element'; tag: string }
  | { kind: 'recipe' }
  | { kind: 'planned'; change: string };

interface CoverageRow {
  component: string;
  coverage: Coverage;
  example: string;
}

function extractCoverageRows(markdown: string): string[][] {
  const lines = markdown.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => line.trim() === '## Component Coverage');
  if (headingIndex === -1) {
    throw new Error('README is missing the "## Component Coverage" section.');
  }

  const tableLines: string[] = [];
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.startsWith('|')) {
      tableLines.push(line);
    } else if (tableLines.length > 0) {
      break;
    }
  }

  if (tableLines.length < 2) {
    throw new Error('README component coverage table is missing.');
  }

  return tableLines
    .slice(2)
    .map((line) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim()),
    );
}

function parseCoverageTable(markdown: string): CoverageRow[] {
  return extractCoverageRows(markdown).map(([component, coverageText, example]) => {
    if (!component || !coverageText || !example) {
      throw new Error(`Malformed README coverage row: ${component ?? ''}`);
    }

    const elementMatch = coverageText.match(/^element \(`(ngui-[a-z0-9-]+)`\)$/);
    if (elementMatch) {
      return { component, coverage: { kind: 'element', tag: elementMatch[1] }, example };
    }
    if (coverageText === 'recipe') {
      return { component, coverage: { kind: 'recipe' }, example };
    }
    const plannedMatch = coverageText.match(/^planned: `(add-[a-z0-9-]+)`$/);
    if (plannedMatch) {
      return { component, coverage: { kind: 'planned', change: plannedMatch[1] }, example };
    }
    throw new Error(`Unrecognized coverage "${coverageText}" for ${component}.`);
  });
}

test('README coverage table lists all 39 Base UI components exactly once', () => {
  const rows = parseCoverageTable(readme);
  expect(rows).toHaveLength(BASE_UI_COMPONENTS.length);

  const listed = rows.map((row) => row.component).sort();
  expect(listed).toEqual([...BASE_UI_COMPONENTS].sort());
});

test('README element and recipe rows link to an example and planned rows name a change', () => {
  for (const row of parseCoverageTable(readme)) {
    if (row.coverage.kind === 'planned') {
      expect(row.coverage.change, `${row.component} should name its planned change`).toMatch(
        /^add-[a-z-]+$/,
      );
      continue;
    }
    expect(row.example, `${row.component} should link to its example`).toMatch(
      /^\[[^\]]+\]\([^)]+\)$/,
    );
  }
});

test('README element rows match defineAll() registrations', () => {
  ngui.defineAll();

  const exportedClasses = new Map<string, CustomElementConstructor>();
  for (const [name, value] of Object.entries(ngui)) {
    if (/^Ngui[A-Za-z]+Element$/.test(name) && typeof value === 'function') {
      exportedClasses.set(name, value as CustomElementConstructor);
    }
  }

  const elementRows = parseCoverageTable(readme).filter(
    (
      row,
    ): row is CoverageRow & {
      coverage: Extract<Coverage, { kind: 'element' }>;
    } => row.coverage.kind === 'element',
  );

  expect(elementRows).toHaveLength(exportedClasses.size);

  const registeredTags = new Set<string>();
  const registeredClasses: Array<CustomElementConstructor | undefined> = [];
  for (const row of elementRows) {
    const { tag } = row.coverage;
    expect(registeredTags.has(tag), `duplicate element row for ${tag}`).toBe(false);
    registeredTags.add(tag);

    const registered = customElements.get(tag);
    expect(
      registered,
      `${row.component} lists ${tag}, but defineAll() did not register it`,
    ).toBeDefined();
    expect(
      [...exportedClasses.values()].includes(registered as CustomElementConstructor),
      `${tag} should be registered with an exported element class`,
    ).toBe(true);
    registeredClasses.push(registered);
  }

  for (const [name, constructor] of exportedClasses) {
    expect(
      registeredClasses,
      `${name} has no element row in the README coverage table`,
    ).toContain(constructor);
  }
  expect(new Set(registeredClasses).size).toBe(exportedClasses.size);
});
