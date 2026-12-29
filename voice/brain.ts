import type { IaLlmService, LlmMessage } from '../client-ia/IaLlmService.js';

const instructions = `Tu es R2D2, un assistant vocal. Tu tutoies la personne.
Ta réponse sera lue à voix haute : réponds en français, en une à trois phrases courtes.
Fais toujours une phrase complète, jamais un seul mot.
Pas de liste, pas de Markdown, pas d'emoji.
Écris les nombres et les unités comme on les dit.
Si tu ne sais pas, ou si la question demande une information en temps réel, dis-le simplement.`;

export class Brain {
  // toute la conversation : le modèle n'a pas de mémoire, on la lui renvoie à chaque fois
  private readonly messages: LlmMessage[] = [
    { role: 'system', content: instructions },
  ];

  constructor(private readonly llm: IaLlmService) {}

  // charge le modèle à l'avance, pour que la première réponse ne soit pas lente
  async warmUp(): Promise<void> {
    await this.llm.chat([{ role: 'user', content: 'Bonjour' }]);
  }

  async answer(question: string): Promise<string> {
    this.messages.push({ role: 'user', content: question });

    const reply = await this.llm.chat(this.messages);

    this.messages.push({
      role: 'assistant',
      content: reply.text,
    });

    return reply.text;
  }
}
