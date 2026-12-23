import * as fs from 'node:fs/promises';
import * as z from 'zod';
import { resolveInProject } from './projectPath.js';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  path: z
    .string()
    .min(1)
    .describe('Path relative to the project folder. The folder must exist.'),
  content: z.string().describe('The complete new content of the file'),
});

const countLines = (text: string) => text.split('\n').length;

export async function writeFile(
  params: z.output<typeof schema>,
  root = process.cwd(),
) {
  const target = await resolveInProject(params.path, root);
  if (!target.ok) return { error: target.error };
  if (target.exists && !(await fs.stat(target.file)).isFile())
    return { error: `not a file: ${params.path}` };

  await fs.writeFile(target.file, params.content);
  return { path: target.relative, created: !target.exists };
}

// le nombre de lignes avant/après aide à repérer un fichier réécrit incomplet
export async function describeWrite(
  params: z.output<typeof schema>,
  root = process.cwd(),
): Promise<string> {
  const target = await resolveInProject(params.path, root);
  const before =
    target.ok && target.exists
      ? await fs.readFile(target.file, 'utf8').catch(() => null)
      : null;
  const after = countLines(params.content);
  const change =
    before === null
      ? `create ${params.path} (${after} lines)`
      : `overwrite ${params.path} (${countLines(before)} -> ${after} lines)`;
  return `${change}\n${params.content}`;
}

export const writeFileTool = defineTool({
  name: 'write_file',
  description:
    'Create a text file, or replace ALL the content of an existing one. ' +
    'Read an existing file first, and send back its complete new content. ' +
    'The user must approve each write.',
  schema,
  confirm: (params) => describeWrite(params),
  execute: (params) => writeFile(params),
});
