import { spawn } from 'node:child_process';
import * as z from 'zod';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  command: z
    .string()
    .min(1)
    .describe('Shell command to run from the project folder, e.g. "ls -la"'),
});

const defaultTimeout = 30_000; // ms
const maxHalf = 4_000; // caractères gardés au début, et autant à la fin

type RunCommandResult = {
  error?: string;
  exit_code?: number | null;
  output: string; // stdout et stderr mélangés
};

// les clés du .env ne doivent pas être visibles par les commandes (ex. `env`)
function safeEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/key|token|secret|password/i.test(name),
    ),
  );
}

// si un profil est défini, chaque commande tourne dans le bac à sable de macOS
let sandbox: { profile: string; folder: string } | null = null;
export function setSandbox(value: typeof sandbox): void {
  sandbox = value;
}

export function runCommand(
  params: z.output<typeof schema>,
  timeout = defaultTimeout,
): Promise<RunCommandResult> {
  return new Promise((resolve) => {
    const [program, args]: [string, string[]] = sandbox
      ? ['/usr/bin/sandbox-exec', ['-p', sandbox.profile, '/bin/sh', '-c', params.command]]
      : ['/bin/sh', ['-c', params.command]];
    const child = spawn(program, args, {
      // le shell a besoin d'un dossier temporaire où il peut écrire
      env: { ...safeEnv(), ...(sandbox ? { TMPDIR: sandbox.folder } : {}) },
      stdio: ['ignore', 'pipe', 'pipe'], // pas de saisie : une commande interactive ne bloque pas
      detached: true, // crée un groupe, pour pouvoir arrêter aussi ses sous-processus
    });

    // on garde le début et la fin : les erreurs sont souvent à la fin
    let head = '';
    let tail = '';
    let skipped = 0;
    const collect = (chunk: string) => {
      const room = maxHalf - head.length;
      head += chunk.slice(0, room);
      const rest = tail + chunk.slice(room);
      tail = rest.slice(-maxHalf);
      skipped += rest.length - tail.length;
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);

    const output = () =>
      skipped ? `${head}\n[... ${skipped} characters cut ...]\n${tail}` : head + tail;

    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL'); // « - » : tout le groupe
      } catch {
        // le groupe est déjà terminé
      }
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({
        error: `command stopped after ${timeout / 1000} seconds`,
        output: output(),
      });
    }, timeout);

    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ error: `could not start: ${String(e)}`, output: '' });
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exit_code: exitCode, output: output() });
    });
  });
}

export const runCommandTool = defineTool({
  name: 'run_command',
  description:
    'Run a shell command in the project folder and return its output. ' +
    'The user must approve each command. Prefer read_file to read a file. ' +
    'Interactive commands are not supported.',
  schema,
  confirm: (params) => params.command,
  execute: (params) => runCommand(params),
});
