import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, test } from 'node:test';

import { GET } from '../src/app/api/congress/route';
import { fecAPI } from '../src/lib/api/fec';
import { fecClient } from '../src/lib/api/fec-client';

const realFetch = globalThis.fetch;
const calls: { url: string; headers: Headers }[] = [];

function stubFetch() {
  calls.length = 0;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    return Response.json({ results: [] });
  };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.FEC_API_KEY;
  delete process.env.CONGRESS_API_KEY;
});

const fecCalls = {
  fecClient: () => fecClient.searchCandidates('Jane Doe'),
  fecAPI: () => fecAPI.searchCandidates('Jane Doe'),
};

for (const [name, call] of Object.entries(fecCalls)) {
  // The key is set after import on purpose: scripts load .env after their imports.
  test(`${name} sends FEC_API_KEY as a header, never in the URL`, async () => {
    stubFetch();
    process.env.FEC_API_KEY = 'test-fec-key';
    await call();
    assert.equal(calls[0].headers.get('X-Api-Key'), 'test-fec-key');
    assert.doesNotMatch(calls[0].url, /api_key|test-fec-key/);
  });

  test(`${name} throws without FEC_API_KEY and makes no request`, async () => {
    stubFetch();
    await assert.rejects(async () => call(), /FEC_API_KEY/);
    assert.equal(calls.length, 0);
  });
}

test('congress route sends CONGRESS_API_KEY upstream', async () => {
  stubFetch();
  process.env.CONGRESS_API_KEY = 'test-congress-key';
  const { NextRequest } = await import('next/server');
  await GET(new NextRequest('http://localhost/api/congress?endpoint=/bill'));
  assert.equal(calls[0].headers.get('X-API-Key'), 'test-congress-key');
});

test('browser congress client loads without any key', async () => {
  const { congressAPI } = await import('../src/lib/api/congress');
  assert.ok(congressAPI);
});

test('no public-prefixed keys, literal keys or cleartext OpenSecrets URL', () => {
  const files = execFileSync('git', ['ls-files', 'src', 'scripts', 'README.md'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /NEXT_PUBLIC_\w*(KEY|SECRET|TOKEN)/, file);
    assert.doesNotMatch(text, /API_KEY\s*=\s*['"][A-Za-z0-9]{20,}['"]/, file);
    assert.doesNotMatch(text, /http:\/\/(www\.)?opensecrets/, file);
  }
});

test('scripts read keys from .env', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'env-'));
  writeFileSync(join(cwd, '.env'), 'FEC_API_KEY=from-dotenv\n');
  const env = { ...process.env };
  delete env.FEC_API_KEY;
  const loader = JSON.stringify(resolve('scripts/load-env.ts'));
  const out = execFileSync(
    resolve('node_modules/.bin/tsx'),
    ['-e', `require(${loader}); console.log(process.env.FEC_API_KEY)`],
    { cwd, env, encoding: 'utf8' },
  );
  assert.equal(out.trim(), 'from-dotenv');

  for (const file of [
    'scripts/scrape-congress.ts',
    'scripts/scrape-financial-data.ts',
    'scripts/update-fec-ids.ts',
    'src/scripts/sync-fec-data.ts',
  ]) {
    assert.match(readFileSync(file, 'utf8'), /^import '[./]+(scripts\/)?load-env';/, file);
  }
});
