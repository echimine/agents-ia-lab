import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../tools/Tool.js';

const received: unknown[] = [];
const tool = defineTool({
  name: 'fake',
  description: 'Fake tool',
  schema: z.strictObject({
    name: z.string(),
    latitude: z.number().min(-90).max(90).optional(),
    line: z.int().optional(),
    unit: z.enum(['celsius', 'fahrenheit']).optional(),
  }),
  execute: async (params) => {
    received.push(params);
    return 'done';
  },
});

async function errorFor(args: unknown): Promise<string> {
  const result = (await tool.run(args)) as { error?: string };
  return result.error ?? '';
}

test('run executes the tool when arguments are valid', async () => {
  const args = { name: 'Moutiers', latitude: 45.4, line: 2, unit: 'celsius' };
  assert.equal(await tool.run(args), 'done');
  assert.deepEqual(received, [args]);
});

test('run rejects invalid arguments without executing the tool', async () => {
  const before = received.length;
  const cases: [unknown, RegExp][] = [
    [null, /expected object/],
    [[], /expected object/],
    [{}, /at name/],
    [{ name: 1 }, /expected string/],
    [{ name: 'a', region: 'b' }, /"region"/],
    [{ name: 'a', latitude: '45' }, /expected number/],
    [{ name: 'a', latitude: 91 }, /at latitude/],
    [{ name: 'a', line: 1.5 }, /at line/],
    [{ name: 'a', unit: 'kelvin' }, /at unit/],
  ];
  for (const [args, expected] of cases)
    assert.match(await errorFor(args), expected);
  assert.equal(received.length, before);
});

test('run reports every error at once', async () => {
  const error = await errorFor({ region: 'b', unit: 'x' });
  for (const expected of [/at name/, /"region"/, /at unit/])
    assert.match(error, expected);
});

test('parameters is a strict JSON Schema for the model', () => {
  const schema = tool.parameters as any;
  assert.equal(schema.type, 'object');
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ['name']);
  assert.deepEqual(schema.properties.unit.enum, ['celsius', 'fahrenheit']);
});
