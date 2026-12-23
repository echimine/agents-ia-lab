import * as os from 'node:os';

// profil pour sandbox-exec (macOS) : toutes les commandes sont acceptées, mais
// sans réseau, sans écrire hors du dossier de l'essai, et sans lire le dossier
// personnel (les résultats sont publiés). La dernière règle qui correspond gagne
export function sandboxProfile(folder: string): string {
  const home = os.homedir();
  return `(version 1)
(allow default)
(deny network*)
(deny appleevent-send)
(deny signal)
(allow signal (target same-sandbox))
(deny process-exec (literal "/usr/bin/open") (literal "/usr/bin/osascript") (literal "/bin/launchctl"))
(deny file-write*)
(allow file-write* (subpath "${folder}") (literal "/dev/null") (literal "/dev/tty") (subpath "/dev/fd"))
(deny file-read-data (subpath "${home}"))
(allow file-read-data (subpath "${home}/.nvm"))
(allow file-read-data (subpath "${folder}"))`;
}
