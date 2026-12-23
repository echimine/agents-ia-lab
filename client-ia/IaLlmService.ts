// nos propres types : le reste du projet ne dépend d'aucun SDK
export type LlmToolCall = {
  id: string;
  name: string;
  arguments: string; // JSON brut écrit par le modèle, à valider avant usage
};

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export type LlmTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
};

export type LlmReply = {
  text: string;
  toolCalls: LlmToolCall[];
  tokens: number; // entrée + sortie
  truncated: boolean; // réponse coupée car trop longue
};

// le modèle a écrit un appel d'outil illisible : on peut lui redemander
export class InvalidToolCallError extends Error {}

// le contrat que chaque fournisseur (OpenAI, Claude...) doit remplir
export interface IaLlmService {
  chat(messages: LlmMessage[], tools?: LlmTool[]): Promise<LlmReply>;
}
