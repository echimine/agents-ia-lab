import * as z from 'zod';
import { readTextFile } from './projectPath.js';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  path: z
    .string()
    .min(1)
    .describe('Path relative to the project folder, e.g. "README.md"'),
  start_line: z
    .int()
    .min(1)
    .optional()
    .describe('First line to read (default: 1)'),
});

const maxLines = 200; // par appel
const maxChars = 8_000; // par appel, pour ne pas remplir le contexte du modèle

type ReadFileResult = {
  error?: string;
  path?: string;
  total_lines?: number;
  start_line?: number;
  end_line?: number;
  next_start_line?: number;
  warning?: string;
  content?: string;
};

export async function readFile(
  params: z.output<typeof schema>,
  root = process.cwd(),
): Promise<ReadFileResult> {
  const file = await readTextFile(params.path, root);
  if (!file.ok) return { error: file.error };
  const { lines, relative } = file;

  const start = params.start_line ?? 1;
  if (start > Math.max(lines.length, 1))
    return { error: `start_line is past the end (${lines.length} lines)` };

  // on ajoute des lignes entières jusqu'à l'une des deux limites
  const selected: string[] = [];
  let chars = 0;
  for (const line of lines.slice(start - 1, start - 1 + maxLines)) {
    if (selected.length && chars + line.length > maxChars) break;
    selected.push(
      line.length > maxChars ? `${line.slice(0, maxChars)}… [line cut]` : line,
    );
    chars += line.length + 1;
  }

  const end = start - 1 + selected.length;
  return {
    path: relative,
    total_lines: lines.length,
    start_line: start,
    end_line: end,
    // indique au modèle comment lire la suite
    ...(end < lines.length
      ? {
          next_start_line: end + 1,
          warning: `Only lines ${start}-${end} of ${lines.length} were read.`,
        }
      : {}),
    content: selected.join('\n'),
  };
}

export const readFileTool = defineTool({
  name: 'read_file',
  description:
    'Read a text file of the current project. Long files are returned in parts: ' +
    'if next_start_line is present, call again with start_line set to it to read more.',
  schema,
  execute: (params) => readFile(params),
});
