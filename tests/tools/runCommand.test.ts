import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { runCommand } from '../../tools/runCommand.js';

test('runCommand returns output and exit code', async () => {
  assert.deepEqual(await runCommand({ command: 'echo hello' }), {
    exit_code: 0,
    output: 'hello\n',
  });
  const failed = await runCommand({ command: 'echo oops >&2; exit 3' });
  assert.deepEqual(failed, { exit_code: 3, output: 'oops\n' });
});

test('runCommand gives no input to interactive commands', async () => {
  assert.deepEqual(await runCommand({ command: 'cat' }), {
    exit_code: 0,
    output: '',
  });
});

test('runCommand hides secrets from commands', async () => {
  process.env.FAKE_API_KEY = 'canary';
  const { output } = await runCommand({ command: 'env' });
  delete process.env.FAKE_API_KEY;
  assert.match(output, /PATH=/);
  assert.doesNotMatch(output, /canary/);
});

test('runCommand keeps the start and the end of a long output', async () => {
  const { output } = await runCommand({
    command: `node -e "console.log('START' + 'x'.repeat(50000) + 'END')"`,
  });
  assert.match(output, /^START/);
  assert.match(output, /END\n$/);
  assert.match(output, /characters cut/);
  assert.ok(output.length < 8_100);
});

test('runCommand stops a slow command and its children', async () => {
  const result = await runCommand(
    { command: 'sleep 20 & echo $!; wait' },
    500,
  );
  assert.match(result.error ?? '', /stopped after 0.5 seconds/);
  const childPid = Number(result.output);
  assert.ok(childPid > 0);
  await sleep(200);
  assert.throws(() => process.kill(childPid, 0), /ESRCH/);
});
