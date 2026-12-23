import * as fs from 'node:fs/promises';
import * as path from 'node:path';

type ProjectPath =
  | { ok: true; file: string; relative: string; exists: boolean }
  | { ok: false; error: string };

const refuse = (error: string): ProjectPath => ({ ok: false, error });

// contrôle commun aux outils de fichiers : rester dans le projet, loin des secrets
export async function resolveInProject(
  requested: string,
  root: string,
): Promise<ProjectPath> {
  const realRoot = await fs.realpath(root);
  const target = path.resolve(realRoot, requested);

  // realpath suit les liens symboliques : on contrôle le vrai emplacement
  let file: string;
  let exists = true;
  try {
    file = await fs.realpath(target);
  } catch {
    exists = false;
    // un lien cassé pourrait faire écrire en dehors du projet
    if (await fs.lstat(target).catch(() => null))
      return refuse(`broken link: ${requested}`);
    try {
      const folder = await fs.realpath(path.dirname(target));
      file = path.join(folder, path.basename(target));
    } catch {
      return refuse(`folder not found: ${path.dirname(requested)}`);
    }
  }

  const relative = path.relative(realRoot, file);
  const parts = relative.toLowerCase().split(path.sep);
  if (parts[0] === '..' || path.isAbsolute(relative))
    return refuse('access denied: path is outside the project folder');
  if (parts.some((part) => part === '.git' || part.startsWith('.env')))
    return refuse('access denied: protected file');

  return { ok: true, file, relative, exists };
}

const maxFileSize = 1_000_000; // octets

type TextFile =
  | { ok: true; relative: string; lines: string[] }
  | { ok: false; error: string };

export async function readTextFile(
  requested: string,
  root: string,
): Promise<TextFile> {
  const target = await resolveInProject(requested, root);
  if (!target.ok) return target;
  if (!target.exists)
    return { ok: false, error: `file not found: ${requested}` };

  const stats = await fs.stat(target.file);
  if (!stats.isFile()) return { ok: false, error: `not a file: ${requested}` };
  if (stats.size > maxFileSize)
    return { ok: false, error: `file too large (max ${maxFileSize} bytes)` };

  const text = await fs.readFile(target.file, 'utf8');
  if (text.includes('\0'))
    return { ok: false, error: 'binary file, cannot be read' };

  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop(); // retour à la ligne final
  return { ok: true, relative: target.relative, lines };
}
