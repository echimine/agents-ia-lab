import * as z from 'zod';
import type { LlmTool } from '../client-ia/IaLlmService.js';

export type Tool = LlmTool & {
  // reçoit les arguments bruts du modèle, et les valide avant d'exécuter
  run(args: unknown): Promise<unknown>;
};

// un seul schéma Zod donne : le JSON Schema envoyé au modèle, la validation,
// et le type des paramètres de `execute`
export function defineTool<S extends z.ZodObject>(definition: {
  name: string;
  description: string;
  schema: S; // z.strictObject, pour refuser les paramètres inconnus
  execute: (params: z.output<S>) => Promise<unknown>;
}): Tool {
  const { name, description, schema, execute } = definition;
  return {
    name,
    description,
    parameters: z.toJSONSchema(schema, { io: 'input' }),
    async run(args) {
      const result = schema.safeParse(args);
      if (!result.success)
        return { error: `invalid arguments:\n${z.prettifyError(result.error)}` };
      return execute(result.data);
    },
  };
}
