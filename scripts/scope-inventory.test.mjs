import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildInventory, flagsFor, loadRenderer, parseScopeInputs } from './scope-inventory.mjs';

const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('finds every data-scope sentence in the real page and maps each to a tab', () => {
  const rows = buildInventory(page);
  assert.equal(rows.length, 80);
  assert.equal(rows.filter((r) => r.tab.startsWith('(unknown')).length, 0);
});

test('no sentence leaves an unfilled token at quantity 1 or 3', () => {
  for (const r of buildInventory(page)) {
    assert.doesNotMatch(r.qty1, /\{[a-z]+\}/, r.id);
    assert.doesNotMatch(r.qty3, /\{[a-z]+\}/, r.id);
  }
});

test('renders singular and plural forms with the page helpers', () => {
  const render = loadRenderer(page);
  const hatch = 'Provide and install {qty} Ceiling Access Hatch{es} for this system deployment';
  assert.equal(render(hatch, '', 1), 'Provide and install one (1) Ceiling Access Hatch for this system deployment');
  assert.equal(render(hatch, '', 3), 'Provide and install three (3) Ceiling Access Hatches for this system deployment');
  const bmx = 'Install {qty} Reader{s} that {is} to be provided';
  assert.equal(render(bmx, '', 1), 'Install one (1) Reader that is to be provided');
  assert.equal(render(bmx, '', 2), 'Install two (2) Readers that are to be provided');
});

test('parses single-quoted attributes that contain double quotes and decodes entities', () => {
  const html = `<input type="checkbox" id="bf-mat-9" data-label='54" Pedestal' data-scope="Install {qty} 54&quot; Pedestal">`;
  const [row] = parseScopeInputs(html);
  assert.deepEqual(row, { tab: 'ButterflyMX', id: 'bf-mat-9', label: '54" Pedestal', scope: 'Install {qty} 54" Pedestal' });
});

test('flags a singular noun and a hard-coded "this door" at quantity 3', () => {
  const row = { label: 'Maglock', scope: 'Provide and install {qty} Maglock for this door; configure as required' };
  const one = 'Provide and install one (1) Maglock for this door; configure as required';
  const three = 'Provide and install three (3) Maglock for this door; configure as required';
  const flags = flagsFor(row, one, three);
  assert.ok(flags.some((f) => f.startsWith('hard-coded singular referent')));
  assert.ok(flags.includes('noun may need a plural at quantity 3'));
});

test('does not flag a line that already pluralizes or has a plural label', () => {
  const fixed = { label: 'Maglock', scope: 'Provide and install {qty} Maglock{s}; configure as required' };
  assert.deepEqual(flagsFor(fixed, 'Provide and install one (1) Maglock; configure as required', 'Provide and install three (3) Maglocks; configure as required'), []);
  const plural = { label: 'PoE Switches', scope: 'Provide and install {qty} PoE Switches for this system deployment' };
  assert.deepEqual(flagsFor(plural, 'Provide and install one (1) PoE Switches for this system deployment', 'Provide and install three (3) PoE Switches for this system deployment'), []);
});

test('flags a hard-coded is/are and a repeated phrase', () => {
  const row = { label: 'Card Reader', scope: 'Install {qty} Card Reader that are to be provided' };
  assert.ok(flagsFor(row, 'Install one (1) Card Reader that are to be provided', 'Install three (3) Card Reader that are to be provided').includes('hard-coded is/are'));
  const dup = { label: 'Power Supply for Door Strike', scope: 'Provide and install {qty} Power Supply for Door Strike for the door strike' };
  assert.ok(flagsFor(dup, 'Provide and install one (1) Power Supply for Door Strike for the door strike', 'x').some((f) => f.startsWith('repeated phrase')));
});

test('gives the same inventory when the page has Windows (CRLF) line endings', () => {
  const crlf = page.replace(/\r?\n/g, '\r\n');
  assert.ok(crlf.includes('\r\n'));
  const lfRows = buildInventory(page);
  const crlfRows = buildInventory(crlf);
  assert.equal(crlfRows.length, 80);
  assert.deepEqual(crlfRows.map((r) => r.qty3), lfRows.map((r) => r.qty3));
});
