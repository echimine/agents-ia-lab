import * as z from 'zod';
import { defineTool } from './Tool.js';

const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .describe('ISO 4217 code, e.g. "EUR", "KRW", "MAD"');

const schema = z.strictObject({
  amount: z.number().positive(),
  from: currency,
  to: currency,
});

// Frankfurter : taux du jour des banques centrales, gratuits et sans clé
export async function convertCurrency(params: z.output<typeof schema>) {
  const { amount, from, to } = params;
  if (from === to) return { error: 'from and to are the same currency' };

  const url = new URL('https://api.frankfurter.dev/v2/rates');
  url.searchParams.set('base', from);
  url.searchParams.set('quotes', to);

  const res = await fetch(url);
  if (res.status === 422) return { error: `unknown currency: ${from} or ${to}` };
  if (!res.ok) return { error: `exchange rate HTTP ${res.status}` };
  const data = await res.json();

  const rate = data[0]?.rate;
  if (typeof rate !== 'number') return { error: `no rate for ${from} to ${to}` };

  // le calcul est fait ici : un modèle se trompe souvent
  const result = Math.round(amount * rate * 100) / 100;
  return { amount, from, to, rate, result, date: data[0].date };
}

export const convertCurrencyTool = defineTool({
  name: 'convert_currency',
  description:
    'Convert an amount from one currency to another with the latest daily rate. ' +
    'It knows all currencies. Call it for EVERY currency question, even if you ' +
    'already know a similar rate, and give its result without recalculating it. ' +
    'For the exchange rate alone, use amount 1.',
  schema,
  execute: convertCurrency,
});
