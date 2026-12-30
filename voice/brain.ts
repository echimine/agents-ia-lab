import { streamReply } from '../agent.js';
import type {
  IaLlmService,
  LlmMessage,
  LlmTool,
} from '../client-ia/IaLlmService.js';

function systemMessage(): LlmMessage {
  const now = new Date().toLocaleString('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
  });
  return {
    role: 'system',
    content: `Tu es R2D2, un assistant vocal. Tu tutoies la personne.
Nous sommes le ${now}.
Ta réponse sera lue à voix haute, en français.
Fais toujours une phrase complète, jamais un seul mot.
Pour une question simple, réponds simplement.
Quand on te demande une histoire, raconte-la vraiment, tout de suite et jusqu'à la fin, sans la résumer : au moins huit cents mots, scène par scène, avec des détails, des émotions et des dialogues.
Pas de liste, pas de Markdown, pas d'emoji, pas d'adresse web.
Écris les nombres et les unités comme on les dit, et arrondis les températures et les vitesses.
Tes connaissances sont anciennes : pour la météo, les monnaies, les actualités, les prix ou tout ce qui a pu changer, utilise tes outils avant de répondre.
Pour la météo, si la ville n'est pas donnée, demande-la.
Si tu ne sais pas, dis-le simplement.`,
  };
}

export class Brain {
  // toute la conversation : le modèle n'a pas de mémoire, on la lui renvoie à chaque fois
  private readonly messages: LlmMessage[] = [systemMessage()];

  constructor(
    private readonly llm: IaLlmService,
    private readonly tools: LlmTool[] = [],
  ) {}

  // charge le modèle à l'avance, pour que la première réponse ne soit pas lente
  async warmUp(): Promise<void> {
    await this.llm.chat([{ role: 'user', content: 'Bonjour' }]);
  }

  // donne la réponse bout par bout, dès que le modèle l'écrit
  async *answer(question: string): AsyncGenerator<string> {
    this.messages[0] = systemMessage(); // l'heure a changé depuis la dernière question
    const historyLength = this.messages.length;
    this.messages.push({ role: 'user', content: question });
    let finished = false;

    try {
      // la boucle de l'agent : elle lance les outils et complète this.messages.
      // Personne ne peut confirmer à l'oral : une action sensible est refusée
      yield* streamReply(
        this.llm,
        this.messages,
        async () => false,
        this.tools,
      );
      finished = true;
    } finally {
      // panne ou arrêt en route : on oublie l'échange, pour garder une conversation propre
      if (!finished) this.messages.length = historyLength;
    }
  }
}
