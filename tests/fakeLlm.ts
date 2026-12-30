import type { IaLlmService } from '../client-ia/IaLlmService.js';

// faux modèle : on écrit seulement chat, et chatStream donne son texte en deux bouts
export function createFakeLlm(chat: IaLlmService['chat']): IaLlmService {
  return {
    chat,
    async *chatStream(messages, tools) {
      const reply = await chat(messages, tools);
      const middle = Math.ceil(reply.text.length / 2);
      if (reply.text) yield reply.text.slice(0, middle);
      if (reply.text.length > middle) yield reply.text.slice(middle);
      return reply;
    },
  };
}
