// nos propres types : le reste du projet ne dépend d'aucun SDK
export type LlmToolCall = {
  id: string;
  name: string;
  arguments: string; // JSON brut écrit par le modèle, à valider avant usage
};

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | {
      role: 'assistant';
      content: string;
      toolCalls?: LlmToolCall[];
      reasoning?: string; // réflexion du modèle, à lui rendre au tour suivant
    }
  | { role: 'tool'; toolCallId: string; content: string };

export type LlmTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
};

export type LlmReply = {
  text: string;
  reasoning?: string; // absent si le modèle ne réfléchit pas
  toolCalls: LlmToolCall[];
  tokens: number; // entrée + sortie
  truncated: boolean; // réponse coupée car trop longue
};

// le modèle a écrit un appel d'outil illisible : on peut lui redemander
export class InvalidToolCallError extends Error {}

// le contrat que chaque fournisseur (OpenAI, Claude...) doit remplir
export interface IaLlmService {
  chat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmReply>;

  // donne le texte bout par bout (yield), puis la réponse complète (return)
  chatStream(
    messages: LlmMessage[],
    tools?: LlmTool[],
  ): AsyncGenerator<string, LlmReply>;
}
