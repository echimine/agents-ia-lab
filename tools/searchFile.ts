import * as z from 'zod';
import { readTextFile } from './projectPath.js';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  path: z.string().min(1).describe('Path relative to the project folder'),
  words: z
    .string()
    .trim()
    .min(1)
    .describe(
      'Words that must ALL be on the line, in any order, e.g. "error c-1042"',
    ),
});

const maxMatches = 40;
const maxLineLength = 300;

type SearchFileResult = {
  error?: string;
  path?: string;
  searched_lines?: number;
  total_matches?: number;
  matches?: { line: number; text: string }[];
  hint?: string;
};

export async function searchFile(
  params: z.output<typeof schema>,
  root = process.cwd(),
): Promise<SearchFileResult> {
  const file = await readTextFile(params.path, root);
  if (!file.ok) return { error: file.error };

  const words = params.words.toLowerCase().split(/\s+/);
  const matches = file.lines.flatMap((text, index) => {
    const lower = text.toLowerCase();
    return words.every((word) => lower.includes(word))
      ? [{ line: index + 1, text: text.slice(0, maxLineLength) }]
      : [];
  });

  return {
    path: file.relative,
    searched_lines: file.lines.length,
    total_matches: matches.length,
    matches: matches.slice(0, maxMatches),
    ...(matches.length === 0
      ? { hint: 'Try fewer words, or words in the language of the file.' }
      : {}),
    ...(matches.length > maxMatches
      ? { hint: `Only the first ${maxMatches} matches are shown. Add a word to narrow down.` }
      : {}),
  };
}

export const searchFileTool = defineTool({
  name: 'search_file',
  description:
    'Find the lines of a file that contain given words. It searches the WHOLE file: ' +
    'use it instead of read_file to find something in a long file.',
  schema,
  execute: (params) => searchFile(params),
});
