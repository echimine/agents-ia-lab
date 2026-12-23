import type { IaLlmService, LlmMessage } from './client-ia/IaLlmService.js';
import type { AskConfirmation } from './tools/Tool.js';
import { executeTool, tools } from './tools/index.js';

// garde-fous, comptés pour chaque message de l'utilisateur
const maxTurns = 15; // nombre de séries d'appels d'outils
const maxTokens = 150_000; // total consommé (entrée + sortie), vérifié entre deux appels

export function systemMessage(): LlmMessage {
  return {
    role: 'system',
    content:
      'You are an assistant that always answers in French. ' +
      // sans la date, le modèle cherche des informations périmées
      `Today's date is ${new Date().toLocaleDateString('en-CA')}.`,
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

export type AgentReply = {
  text: string;
  turns: number;
  tokens: number;
  limitReached: boolean;
};

// message → modèle → outils → modèle → ... jusqu'à une réponse en texte.
// Complète `messages` au fur et à mesure
export async function generateReply(
  llm: IaLlmService,
  messages: LlmMessage[],
  ask: AskConfirmation,
): Promise<AgentReply> {
  let tokens = 0;

  for (let turns = 0; ; turns++) {
    // limite atteinte : on ne propose plus d'outils, le modèle doit conclure
    const isLastTurn = turns >= maxTurns || tokens >= maxTokens;

    const reply = isLastTurn
      ? await llm.chat([...messages, limitInstruction])
      : await llm.chat(messages, tools);
    tokens += reply.tokens;

    if (reply.toolCalls.length && !isLastTurn) {
      messages.push({
        role: 'assistant',
        content: reply.text,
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
    const text =
      reply.text ||
      (isLastTurn
        ? '(limit reached: the agent stopped without an answer)'
        : '(the model returned an empty answer)');
    messages.push({ role: 'assistant', content: text });
    return { text, turns, tokens, limitReached: isLastTurn };
  }
}
