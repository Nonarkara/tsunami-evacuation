#!/usr/bin/env node
/** Verify the served inputs and the measured rows of each production receipt. */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const origin = (process.argv[2] || 'https://tsunami.nonarkara.org').replace(/\/+$/, '');
const evidence = 'docs/evidence';
const files = (directory, names) => names.map(name => `${evidence}/${directory}/${name}.json`);
const receipts = [
  {
    name: 'viewport/banner capture',
    path: `${evidence}/viewport-2026-10-28/capture-receipt.json`,
    key: 'bytes',
    measurements: [
      ...files('viewport-2026-10-28', [
        'case-320-700', 'case-390-600', 'case-390-844', 'case-667-375',
        'case-1024-768', 'case-1169-674', 'case-1280-720', 'case-1440-900',
      ]),
      ...files('banner-2026-10-28', ['cases']),
    ],
  },
  {
    name: 'playback geometry capture',
    path: `${evidence}/playback-data-2026-11-12/live-assets.json`,
    key: 'receipts',
    measurements: files('playback-data-2026-11-12', ['geometry', 'data-dialogs', 'thai-landscape-pages']),
  },
  {
    name: 'page fill measure',
    path: `${evidence}/page-fill/page-fill.json`,
    key: 'bytes',
    measurements: [],
  },
  {
    name: 'geometry evidence',
    path: `${evidence}/geometry-evidence/live-assets.json`,
    key: 'bytes',
    measurements: [
      ...files('orchestration-2026-11-04', ['geometry', 'large-text', 'other-workspaces', 'locate-edges', 'edges', 'expanded']),
      ...files('resume-audit-2026-11-03', ['geometry', 'task-visibility', 'expanded', 'edges']),
      ...files('recovery-2026-11-05', ['geometry']),
    ],
  },
];

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const dataPaths = [
  '/data/rehearsal-routes.json',
  '/data/terrain.json',
  '/data/hazard-replay.schema.json',
  '/data/ddpm-phang-nga-risk-villages-2026-10-28.geojson',
];

async function fetchBytes(path) {
  const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function verifyRows(receipt, expected) {
  const rows = new Map((receipt.measurements ?? []).map(row => [row.path, row]));
  for (const path of expected) {
    const record = rows.get(path);
    if (!record) throw new Error(`missing measurement receipt for ${path}`);
    const raw = readFileSync(path);
    if (digest(raw) !== record.sha256) throw new Error(`stale measurement hash for ${path}`);
    const measurements = JSON.parse(raw);
    if (!Array.isArray(measurements) || !measurements.length || measurements.length !== record.rows) {
      throw new Error(`invalid measurement count for ${path}`);
    }
  }
}

function verifyPageCoverage(receipt) {
  const sections = ['explore', 'prepare', 'drill', 'research', 'ddpm'];
  const sizes = [[390, 844], [1024, 768], [1440, 900]];
  for (const viewport of sizes) {
    for (const section of sections) {
      const inCase = item => item.section === section && String(item.viewport) === String(viewport);
      const matching = receipt.coverage?.filter(inCase) ?? [];
      if (matching.length !== 1) throw new Error(`missing unique page-fill case ${viewport} ${section}`);
      const flows = matching[0].flows;
      const expected = section === 'explore' && viewport[0] === 390 ? 0 : 1;
      if (!Array.isArray(flows) || flows.length !== expected) {
        throw new Error(`missing expected reading surface at ${viewport} ${section}`);
      }
      const pages = receipt.pages.filter(inCase);
      if (pages.length !== (flows[0]?.reported ?? 0) || flows.some(
        flow => flow.reported !== flow.expected || flow.reported < 1,
      ) || pages.some((page, index) => page.pageIndex !== index + 1
          || page.lastPage !== (index === pages.length - 1))) {
        throw new Error(`incomplete page measurement at ${viewport} ${section}`);
      }
    }
  }
}

const expectedSource = process.env.SOONAMI_SOURCE_COMMIT
  ? execFileSync('git', ['rev-parse', '--verify', `${process.env.SOONAMI_SOURCE_COMMIT}^{commit}`],
    { encoding: 'utf8' }).trim()
  : null;
const failures = [];
const notes = [];
try {
  const html = await fetchBytes('/');
  const entries = [...new Set([...html.toString().matchAll(/\/assets\/index-[A-Za-z0-9_-]+\.(?:js|css)/g)]
    .map(match => match[0]))].sort();
  if (!entries.some(path => path.endsWith('.js')) || !entries.some(path => path.endsWith('.css'))) {
    throw new Error('missing served entry JS or CSS');
  }
  const required = ['/', ...entries, ...dataPaths];
  const live = new Map([['/', Promise.resolve(digest(html))]]);
  const commits = new Set();

  for (const spec of receipts) {
    try {
      const receipt = JSON.parse(readFileSync(spec.path, 'utf8'));
      if (receipt.origin !== origin || !/^[a-f0-9]{40}$/.test(receipt.commit ?? '')
          || !Number.isFinite(Date.parse(receipt.capturedAt))) {
        throw new Error('missing or invalid source, origin or capture time');
      }
      if (expectedSource && receipt.commit !== expectedSource) {
        throw new Error(`measurement source ${receipt.commit} differs from expected ${expectedSource}`);
      }
      execFileSync('git', ['cat-file', '-e', `${receipt.commit}^{commit}`], { stdio: 'pipe' });
      const records = new Map((receipt[spec.key] ?? []).map(row => [
        row.path === '/' ? '/' : `/${row.path.replace(/^\//, '')}`, row.sha256,
      ]));
      for (const path of required) {
        if (!records.has(path)) throw new Error(`missing required hash for ${path}`);
      }
      for (const [path, hash] of records) {
        if (!(path === '/' || /^\/(assets|data)\/[a-zA-Z0-9._/-]+$/.test(path))
            || !/^[a-f0-9]{64}$/.test(hash ?? '')) {
          throw new Error(`invalid asset hash or path for ${path}`);
        }
        if (path.startsWith('/assets/index-') && !entries.includes(path)) {
          throw new Error(`stale entry bundle ${path}`);
        }
        if (!live.has(path)) live.set(path, fetchBytes(path).then(digest));
        if (await live.get(path) !== hash) throw new Error(`served bytes changed for ${path}`);
      }
      verifyRows(receipt, spec.measurements);
      if (spec.name === 'page fill measure') verifyPageCoverage(receipt);
      commits.add(receipt.commit);
      notes.push(`${spec.name}: ${receipt.capturedAt}, source ${receipt.commit}`);
    } catch (error) {
      failures.push(`${spec.name}: ${error.message}`);
    }
  }
  if (commits.size > 1) failures.push('receipts name different source commits');
  if (failures.length) throw new Error(failures.join('\n  '));
  console.log(`SERVED_BYTES_PASS — ${entries.length} entry bundles, ${live.size} served paths and captured measurements`);
  for (const note of notes) console.log(`  ${note}`);
  for (const name of entries) console.log(`  ${name}`);
} catch (error) {
  console.error(`SERVED_BYTES_FAIL\n  ${error.message}`);
  process.exitCode = 1;
}
