import {
  InvalidToolCallError,
  type IaLlmService,
  type LlmMessage,
  type LlmReply,
  type LlmTool,
} from './client-ia/IaLlmService.js';
import type { AskConfirmation } from './tools/Tool.js';
import { executeTool, tools } from './tools/index.js';

// garde-fous, comptés pour chaque message de l'utilisateur
const maxTurns = 15; // nombre de séries d'appels d'outils
const maxTokens = 150_000; // total consommé (entrée + sortie), vérifié entre deux appels
const maxRetries = 2; // nouvelles tentatives après un appel d'outil illisible

export function systemMessage(): LlmMessage {
  return {
    role: 'system',
    content:
      'You are an assistant that always answers in French. ' +
      // sans la date, le modèle cherche des informations périmées
      `Today's date is ${new Date().toLocaleDateString('en-CA')}. ` +
      // ses connaissances s'arrêtent bien avant : il doit chercher ce qui change
      'Your own knowledge is old. For anything that may have changed since ' +
      '(software versions, news, prices, people in office), use search_web ' +
      'before answering. Do not search for stable facts, math, or files of the project.',
  };
}

// envoyée seulement au dernier tour, jamais gardée dans l'historique :
// sans elle, le modèle invente les données qu'il n'a pas pu récupérer
const limitInstruction: LlmMessage = {
  role: 'system',
  content:
    'Tool call limit reached: you can no longer use any tools. ' +
    'Answer only with the information already obtained. If some is missing, ' +
    'clearly say that you could not retrieve it. Never make up data.',
};

// envoyée seulement avec la nouvelle tentative, jamais gardée dans l'historique
const retryInstruction: LlmMessage = {
  role: 'system',
  content:
    'Your last tool call was not valid JSON and was ignored. ' +
    'Send it again, and escape quotes, backslashes and newlines correctly.',
};

async function* chatWithRetry(
  llm: IaLlmService,
  messages: LlmMessage[],
  tools?: LlmTool[],
): AsyncGenerator<string, LlmReply> {
  for (let retries = 0; ; retries++) {
    try {
      return yield* llm.chatStream(
        retries ? [...messages, retryInstruction] : messages,
        tools,
      );
    } catch (e) {
      if (!(e instanceof InvalidToolCallError) || retries >= maxRetries) throw e;
    }
  }
}

export type AgentReply = {
  text: string;
  turns: number;
  tokens: number;
  limitReached: boolean;
};

// message → modèle → outils → modèle → ... jusqu'à une réponse en texte.
// Complète `messages` au fur et à mesure, et donne le texte bout par bout (yield)
export async function* streamReply(
  llm: IaLlmService,
  messages: LlmMessage[],
  ask: AskConfirmation,
  availableTools: LlmTool[] = tools,
): AsyncGenerator<string, AgentReply> {
  let tokens = 0;

  for (let turns = 0; ; turns++) {
    // limite atteinte : on ne propose plus d'outils, le modèle doit conclure
    const isLastTurn = turns >= maxTurns || tokens >= maxTokens;

    const reply = isLastTurn
      ? yield* chatWithRetry(llm, [...messages, limitInstruction])
      : yield* chatWithRetry(llm, messages, availableTools);
    tokens += reply.tokens;
    const reasoning = reply.reasoning ? { reasoning: reply.reasoning } : {};

    if (reply.toolCalls.length && !isLastTurn) {
      // sépare « Je regarde. » de la réponse qui suivra les outils
      if (reply.text.trim()) yield '\n';
      messages.push({
        role: 'assistant',
        content: reply.text,
        ...reasoning,
        toolCalls: reply.toolCalls,
      });
      for (const call of reply.toolCalls) {
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          content: JSON.stringify(await executeTool(call, ask)),
        });
      }
      continue;
    }

    // on n'ajoute que le texte : un appel d'outil sans résultat
    // rendrait l'historique invalide
    let text =
      reply.text ||
      (isLastTurn
        ? '(limit reached: the agent stopped without an answer)'
        : '(the model returned an empty answer)');
    if (reply.truncated) text += '\n(answer cut: too long)';
    // le texte du modèle est déjà donné : il reste nos ajouts, s'il y en a
    const added = text.slice(reply.text.length);
    if (added) yield added;
    messages.push({ role: 'assistant', content: text, ...reasoning });
    return { text, turns, tokens, limitReached: isLastTurn };
  }
}

// la même chose sans streaming : attend la fin et renvoie la réponse complète
export async function generateReply(
  ...args: Parameters<typeof streamReply>
): Promise<AgentReply> {
  const stream = streamReply(...args);
  let step = await stream.next();
  while (!step.done) step = await stream.next();
  return step.value;
}
