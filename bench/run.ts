// usage : npm run bench -- <QWEN3_30B|FLINT> <tâche>
import OpenAI from 'openai';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { generateReply, systemMessage } from '../agent.js';
import type { LlmMessage } from '../client-ia/IaLlmService.js';
import { ModelName } from '../client-ia/ModelName.js';
import { OpenAiLlmService } from '../client-ia/providers/OpenAiLlmService.js';
import { isSafeCommand } from './isSafeCommand.js';
import { tasks } from './tasks.js';

const runs = 3; // un modèle peut réussir une fois par chance

const [modelKey = '', taskId = ''] = process.argv.slice(2);
const model = ModelName[modelKey as keyof typeof ModelName];
const task = tasks[taskId];
if (!model || !task)
  throw new Error(
    `usage: npm run bench -- <${Object.keys(ModelName).join('|')}> <${Object.keys(tasks).join('|')}>`,
  );

const llm = new OpenAiLlmService(
  new OpenAI({
    baseURL: 'http://127.0.0.1:8000/v1',
    apiKey: 'local',
    timeout: 120_000,
    maxRetries: 0,
  }),
  model,
);

const benchFolder = import.meta.dirname;
const results = [];

// charge le modèle en mémoire, pour ne pas fausser le premier temps
await llm.chat([{ role: 'user', content: 'Bonjour' }]);

for (let run = 1; run <= runs; run++) {
  // chaque essai travaille dans une copie neuve, hors du dépôt
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-bench-'));
  await fs.cp(path.join(benchFolder, 'tasks', taskId), folder, { recursive: true });
  process.chdir(folder);

  const messages: LlmMessage[] = [
    systemMessage(),
    { role: 'user', content: task.prompt },
  ];
  let refused = 0;
  let error: string | null = null;
  let reply = { text: '', turns: 0, tokens: 0, limitReached: false };

  const start = performance.now();
  try {
    reply = await generateReply(llm, messages, async (action, tool) => {
      const ok = tool === 'write_file' || (tool === 'run_command' && isSafeCommand(action));
      if (!ok) refused++;
      return ok;
    });
  } catch (e) {
    error = `agent: ${String(e)}`;
  }
  const seconds = Math.round((performance.now() - start) / 100) / 10;

  if (!error) {
    try {
      await task.check(folder, reply.text);
    } catch (e) {
      error = String(e).slice(0, 500);
    }
  }

  process.chdir(benchFolder);
  await fs.rm(folder, { recursive: true });

  const { text, ...stats } = reply;
  results.push({ run, passed: !error, seconds, ...stats, refused, error, messages });
  console.log(
    `${modelKey} ${taskId} #${run} ${error ? 'FAIL' : 'PASS'} ${seconds}s ` +
      `turns=${stats.turns} tokens=${stats.tokens} refused=${refused}` +
      (error ? ` | ${error.replace(/\s+/g, ' ').slice(0, 200)}` : ''),
  );
}

const output = path.join(benchFolder, 'results', modelKey);
await fs.mkdir(output, { recursive: true });
await fs.writeFile(
  path.join(output, `${taskId}.json`),
  JSON.stringify({ model, task: taskId, results }, null, 2) + '\n',
);
