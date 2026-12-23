import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readWebPage } from '../../tools/readWebPage.js';
import { searchWeb } from '../../tools/searchWeb.js';

// fausse API : aucun appel réseau, aucun crédit consommé
const realFetch = globalThis.fetch;
const realKey = process.env.TAVILY_API_KEY;
let request: RequestInit | undefined;

function fakeApi(body: unknown, status = 200) {
  globalThis.fetch = async (_url, init) => {
    request = init;
    return new Response(JSON.stringify(body), { status });
  };
}

before(() => {
  process.env.TAVILY_API_KEY = 'fake-key';
});
after(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.TAVILY_API_KEY;
  else process.env.TAVILY_API_KEY = realKey;
});

test('searchWeb sends the query and keeps only useful fields', async () => {
  fakeApi({
    results: [{ title: 'T', url: 'U', content: 'x'.repeat(5_000), score: 1 }],
  });
  const results = await searchWeb({ query: 'agents' });
  assert.deepEqual(results, [{ title: 'T', url: 'U', content: 'x'.repeat(1_000) }]);
  assert.equal(JSON.parse(String(request?.body)).query, 'agents');
  assert.equal(new Headers(request?.headers).get('authorization'), 'Bearer fake-key');
});

test('readWebPage asks for the relevant parts and reports failures', async () => {
  const params = { url: 'https://example.com/a', question: 'version?' };
  fakeApi({ results: [{ url: params.url, raw_content: 'x'.repeat(9_000) }] });
  assert.equal((await readWebPage(params)).content?.length, 6_000);
  const body = JSON.parse(String(request?.body));
  assert.deepEqual([body.urls, body.query], [[params.url], 'version?']);

  fakeApi({ results: [], failed_results: [{ error: 'blocked' }] });
  assert.match((await readWebPage(params)).error ?? '', /blocked/);
});

test('searchWeb returns clear errors', async () => {
  fakeApi({ results: [] });
  assert.match((await searchWeb({ query: 'a' })).error, /no result/);
  fakeApi({}, 401);
  assert.match((await searchWeb({ query: 'a' })).error, /401 .*TAVILY_API_KEY/);
  fakeApi({}, 500);
  assert.equal((await searchWeb({ query: 'a' })).error, 'search HTTP 500');
  delete process.env.TAVILY_API_KEY;
  assert.match((await searchWeb({ query: 'a' })).error, /missing/);
});
