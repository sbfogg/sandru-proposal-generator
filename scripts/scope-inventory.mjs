// Lists every hardware checkbox "data-scope" sentence in public/index.html, renders each at
// quantity 1 and 3 with the page's own helpers, and flags likely grammar problems.
//
// Usage: node scripts/scope-inventory.mjs [path/to/index.html] [--json]
//
// This is the mechanical half of auditing the scope sentences. It does not read proposals;
// matching the rendered lines against real PDFs is a separate, local step.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TABS = {
  bf: 'ButterflyMX',
  cam: 'Camera System',
  dk: 'Doorking Repair',
  dh: 'Door Hardware',
  ast: 'Astragal Installation',
  wifi: 'WiFi / Networking',
  ax: 'Access Expansion',
  lm: 'LiftMaster / myQ',
};

// Sentences already corrected and reviewed against the corpus.
const ALREADY_FIXED = [
  /Ceiling Access Hatch\{es\}/,
  /Louder Speakers/,
  /\{nvr\}/,
  /ButterflyMX .*that \{is\} to be provided by the customer/,
  /Maglock\{s\}/,
  /Power Supply for Door Strike; configure/,
];

// Git on Windows checks files out with CRLF line endings; the patterns below expect LF.
const lf = (html) => html.replace(/\r\n/g, '\n');

const decode = (s) =>
  s.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? decode(m[1] ?? m[2]) : null;
};

export function parseScopeInputs(html) {
  html = lf(html);
  const rows = [];
  for (const m of html.matchAll(/<input\b[^>]*>/gs)) {
    const tag = m[0];
    const scope = attr(tag, 'data-scope');
    if (scope === null) continue;
    const id = attr(tag, 'id') ?? '';
    const prefix = id.split('-')[0];
    rows.push({ tab: TABS[prefix] ?? `(unknown: ${prefix})`, id, label: attr(tag, 'data-label') ?? '', scope });
  }
  return rows;
}

// Builds a renderer from the page's own number helpers and the replace chain in scopeLinesFor,
// so the output matches what the generator really produces.
export function loadRenderer(html) {
  html = lf(html);
  const start = html.indexOf('const NUMS = [');
  const end = html.indexOf('function fmt(n)');
  if (start < 0 || end < 0) throw new Error('Could not find the number helpers in the page');
  const chain = html.match(/cb\.dataset\.scope\n(?:\s+\.replace\([^\n]*\n)+?\s+\.replace\("\{nvr\}", cb\.dataset\.label \|\| ""\)/);
  if (!chain) throw new Error('Could not find the scope replace chain in the page');
  return new Function(
    `${html.slice(start, end)}; return (scope, label, qty) => { const cb = { dataset: { scope, label } }; return ${chain[0]}; };`,
  )();
}

const words = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);

export function flagsFor(row, one, three) {
  const flags = [];
  const s = row.scope;
  if (/\{[a-z]+\}/.test(one) || /\{[a-z]+\}/.test(three)) flags.push('unfilled token');
  if (!s.includes('{qty}')) flags.push('no quantity in line');
  if (/\bfor this door\b|\bfor the door\b/.test(s)) flags.push('hard-coded singular referent ("this door")');
  if (/\bthat (is|are)\b/.test(s) && !s.includes('{is}')) flags.push('hard-coded is/are');
  const labelEnd = row.label.replace(/\(.*?\)/g, '').trim().split(/\s+/).pop() ?? '';
  const hasPlural = /\{(s|es)\}/.test(s);
  if (s.includes('{qty}') && !s.includes('{nvr}') && !hasPlural && !/s\)?$/i.test(labelEnd) && three === one.replace('one (1)', 'three (3)')) {
    flags.push('noun may need a plural at quantity 3');
  }
  const w = words(one);
  const seen = new Set();
  for (let i = 0; i < w.length - 1; i++) {
    const pair = `${w[i]} ${w[i + 1]}`;
    if (seen.has(pair) && !['of the', 'for this', 'this system', 'system deployment'].includes(pair)) {
      flags.push(`repeated phrase ("${pair}")`);
      break;
    }
    seen.add(pair);
  }
  return flags;
}

export function buildInventory(html) {
  html = lf(html);
  const render = loadRenderer(html);
  return parseScopeInputs(html).map((row) => {
    const qty1 = render(row.scope, row.label, 1);
    const qty3 = render(row.scope, row.label, 3);
    return {
      ...row,
      qty1,
      qty3,
      alreadyFixed: ALREADY_FIXED.some((re) => re.test(row.scope)),
      flags: flagsFor(row, qty1, qty3),
    };
  });
}

function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const path = args.find((a) => !a.startsWith('--')) ?? 'public/index.html';
  const rows = buildInventory(readFileSync(path, 'utf8'));
  if (asJson) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  const flagged = rows.filter((r) => r.flags.length && !r.alreadyFixed);
  console.log(`Scope sentences: ${rows.length} (already fixed: ${rows.filter((r) => r.alreadyFixed).length}, flagged: ${flagged.length})\n`);
  for (const r of rows) {
    console.log(`${r.alreadyFixed ? '[fixed] ' : ''}${r.tab} | ${r.id} | ${r.label}`);
    console.log(`  qty 1: ${r.qty1}`);
    console.log(`  qty 3: ${r.qty3}`);
    if (r.flags.length) console.log(`  FLAGS: ${r.flags.join('; ')}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
