import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { convertCurrency } from '../../tools/convertCurrency.js';

// fausse API : aucun appel réseau
const realFetch = globalThis.fetch;
let requested = '';

function fakeApi(body: unknown, status = 200) {
  globalThis.fetch = async (url) => {
    requested = String(url);
    return new Response(JSON.stringify(body), { status });
  };
}

after(() => {
  globalThis.fetch = realFetch;
});

const params = { amount: 200_000, from: 'KRW', to: 'EUR' };

test('convertCurrency asks for the rate and does the calculation', async () => {
  fakeApi([{ date: '2026-12-29', base: 'KRW', quote: 'EUR', rate: 0.00070452 }]);
  assert.deepEqual(await convertCurrency(params), {
    ...params,
    rate: 0.00070452,
    result: 140.9,
    date: '2026-12-29',
  });
  assert.match(requested, /base=KRW&quotes=EUR$/);
});

test('convertCurrency returns clear errors', async () => {
  fakeApi({ message: 'invalid currency: XXX' }, 422);
  assert.match((await convertCurrency(params)).error ?? '', /unknown currency/);
  fakeApi({}, 500);
  assert.equal((await convertCurrency(params)).error, 'exchange rate HTTP 500');
  fakeApi([]);
  assert.match((await convertCurrency(params)).error ?? '', /no rate/);
  assert.match((await convertCurrency({ ...params, to: 'KRW' })).error ?? '', /same currency/);
});
