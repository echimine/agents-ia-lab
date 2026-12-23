import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as z from 'zod';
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

const maxFileSize = 1_000_000; // octets
const maxLines = 200; // par appel
const maxChars = 8_000; // par appel, pour ne pas remplir le contexte du modèle

type ReadFileResult = {
  error?: string;
  path?: string;
  total_lines?: number;
  start_line?: number;
  end_line?: number;
  next_start_line?: number;
  content?: string;
};

export async function readFile(
  params: z.output<typeof schema>,
  root = process.cwd(),
): Promise<ReadFileResult> {
  // realpath suit les liens symboliques : on contrôle le vrai emplacement
  const realRoot = await fs.realpath(root);
  let file: string;
  try {
    file = await fs.realpath(path.resolve(realRoot, params.path));
  } catch {
    return { error: `file not found: ${params.path}` };
  }

  const relative = path.relative(realRoot, file);
  const parts = relative.toLowerCase().split(path.sep);
  if (parts[0] === '..' || path.isAbsolute(relative))
    return { error: 'access denied: path is outside the project folder' };
  // les secrets ne doivent jamais arriver dans le contexte du modèle
  if (parts.some((part) => part === '.git' || part.startsWith('.env')))
    return { error: 'access denied: protected file' };

  const stats = await fs.stat(file);
  if (!stats.isFile()) return { error: `not a file: ${params.path}` };
  if (stats.size > maxFileSize)
    return { error: `file too large (max ${maxFileSize} bytes)` };

  const text = await fs.readFile(file, 'utf8');
  if (text.includes('\0')) return { error: 'binary file, cannot be read' };

  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop(); // retour à la ligne final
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
    ...(end < lines.length ? { next_start_line: end + 1 } : {}),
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
