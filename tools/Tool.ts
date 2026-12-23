import * as z from 'zod';
import type { LlmTool } from '../client-ia/IaLlmService.js';

// montre l'action à l'utilisateur et renvoie true s'il accepte
export type AskConfirmation = (
  action: string,
  tool: string,
) => Promise<boolean>;

export type Tool = LlmTool & {
  // reçoit les arguments bruts du modèle, et les valide avant d'exécuter
  run(args: unknown, ask?: AskConfirmation): Promise<unknown>;
};

// un seul schéma Zod donne : le JSON Schema envoyé au modèle, la validation,
// et le type des paramètres de `execute`
export function defineTool<S extends z.ZodObject>(definition: {
  name: string;
  description: string;
  schema: S; // z.strictObject, pour refuser les paramètres inconnus
  // pour un outil sensible : le texte à faire approuver par l'utilisateur
  confirm?: (params: z.output<S>) => string | Promise<string>;
  execute: (params: z.output<S>) => Promise<unknown>;
}): Tool {
  const { name, description, schema, confirm, execute } = definition;
  return {
    name,
    description,
    parameters: z.toJSONSchema(schema, { io: 'input' }),
    async run(args, ask) {
      const result = schema.safeParse(args);
      if (!result.success)
        return { error: `invalid arguments:\n${z.prettifyError(result.error)}` };

      // sans moyen de demander, on refuse
      if (confirm && !(await ask?.(await confirm(result.data), name)))
        return {
          error: 'refused by the user. Do not retry, ask them what to do instead.',
        };

      return execute(result.data);
    },
  };
}
