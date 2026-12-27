import OpenAI from 'openai';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { generateReply, systemMessage } from './agent.js';
import type { IaLlmService, LlmMessage } from './client-ia/IaLlmService.js';
import { ModelName } from './client-ia/ModelName.js';
import { OpenAiLlmService } from './client-ia/providers/OpenAiLlmService.js';

// le seul endroit à modifier pour changer de fournisseur ou de modèle
const llm: IaLlmService = new OpenAiLlmService(
  new OpenAI({ baseURL: 'http://127.0.0.1:8000/v1', apiKey: 'local' }),
  ModelName.QWEN4_35B,
  'high', // sans réflexion, Qwen4 est moins fiable. Pour QWEN3_30B : 'none'
);

const rl = readline.createInterface({ input, output });

const messages: LlmMessage[] = [systemMessage()];

async function askConfirmation(action: string, tool: string): Promise<boolean> {
  // rend visibles les caractères invisibles, qui pourraient masquer une partie de l'action
  const visible = action.replace(
    /[^\P{C}\n\t]/gu,
    (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`,
  );
  const answer = await rl.question(
    `\nThe agent wants to use ${tool}:\n${visible}\nAllow? [y/N] `,
  );
  return ['y', 'yes'].includes(answer.trim().toLowerCase());
}

const greeting = 'Hi! How can I help you?';
console.log(greeting);
messages.push({ role: 'assistant', content: greeting });

while (true) {
  const userInput = await rl.question('');
  if (userInput.trim() === 'exit') break;

  const historyLength = messages.length;
  messages.push({ role: 'user', content: userInput });

  try {
    const reply = await generateReply(llm, messages, askConfirmation);
    console.log(`\n${reply.text}`);
  } catch (e) {
    // modèle injoignable : on retire l'échange raté pour garder un historique propre
    messages.length = historyLength;
    console.error(`\nError while calling the model: ${String(e)}`);
  }
}

rl.close();
