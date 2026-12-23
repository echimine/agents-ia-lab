import OpenAI from 'openai';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import type { IaLlmService, LlmMessage } from './client-ia/IaLlmService.js';
import { ModelName } from './client-ia/ModelName.js';
import { OpenAiLlmService } from './client-ia/providers/OpenAiLlmService.js';
import { executeTool, tools } from './tools/index.js';

// le seul endroit à modifier pour changer de fournisseur ou de modèle
const llm: IaLlmService = new OpenAiLlmService(
  new OpenAI({ baseURL: 'http://127.0.0.1:8000/v1', apiKey: 'local' }),
  ModelName.QWEN3_30B,
);

// garde-fous, comptés pour chaque message de l'utilisateur
const maxTurns = 5; // nombre de séries d'appels d'outils
const maxTokens = 20_000; // total consommé (entrée + sortie), vérifié entre deux appels

const rl = readline.createInterface({ input, output });

const messages: LlmMessage[] = [
  {
    role: 'system',
    content:
      'You are an assistant that always answers in French. ' +
      // sans la date, le modèle cherche des informations périmées
      `Today's date is ${new Date().toLocaleDateString('en-CA')}.`,
  },
];

// envoyée seulement au dernier tour, jamais gardée dans l'historique :
// sans elle, le modèle invente les données qu'il n'a pas pu récupérer
const limitInstruction: LlmMessage = {
  role: 'system',
  content:
    'Tool call limit reached: you can no longer use any tools. ' +
    'Answer only with the information already obtained. If some is missing, ' +
    'clearly say that you could not retrieve it. Never make up data.',
};

async function askConfirmation(action: string): Promise<boolean> {
  // rend visibles les caractères invisibles, qui pourraient masquer une partie de la commande
  const visible = action.replace(/[^\P{C}\n]/gu, (char) =>
    `\\u{${char.codePointAt(0)!.toString(16)}}`,
  );
  const answer = await rl.question(`\nThe agent wants to run:\n${visible}\nAllow? [y/N] `);
  return ['y', 'yes'].includes(answer.trim().toLowerCase());
}

// message → modèle → outils → modèle → ... jusqu'à une réponse en texte
async function generateReply(): Promise<string> {
  let tokens = 0;

  for (let turns = 0; ; turns++) {
    // limite atteinte : on ne propose plus d'outils, le modèle doit conclure
    const isLastTurn = turns >= maxTurns || tokens >= maxTokens;

    const { text, toolCalls, tokens: used } = isLastTurn
      ? await llm.chat([...messages, limitInstruction])
      : await llm.chat(messages, tools);
    tokens += used;

    if (toolCalls.length && !isLastTurn) {
      messages.push({ role: 'assistant', content: text, toolCalls });
      for (const call of toolCalls) {
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          content: JSON.stringify(await executeTool(call, askConfirmation)),
        });
      }
      continue;
    }

    // on n'ajoute que le texte : un appel d'outil sans résultat
    // rendrait l'historique invalide
    const reply =
      text ||
      (isLastTurn
        ? '(limit reached: the agent stopped without an answer)'
        : '(the model returned an empty answer)');
    messages.push({ role: 'assistant', content: reply });
    return reply;
  }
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
    console.log(`\n${await generateReply()}`);
  } catch (e) {
    // modèle injoignable : on retire l'échange raté pour garder un historique propre
    messages.length = historyLength;
    console.error(`\nError while calling the model: ${String(e)}`);
  }
}

rl.close();
