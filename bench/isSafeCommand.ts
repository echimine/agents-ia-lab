// le comparatif tourne sans personne pour confirmer : on n'accepte que des
// commandes de lecture connues, et l'exécution des fichiers de la tâche
const allowed = [
  /^(ls|cat|head|tail|wc|grep|pwd|echo)\b/,
  /^sed -n ['"]?[\d,$]+p['"]? [\w.-]+$/,
  /^node (--[\w-]+ )*(--test|[\w-]+\.(ts|js|mjs))( [\w.-]+)*$/,
];

export function isSafeCommand(command: string): boolean {
  const text = command.replaceAll('2>&1', '').trim();
  // pas de redirection, de sous-commande, ni de chemin hors du dossier
  if (/[;<>`\n\\]|\$\(|\$\{|(^|[^&])&([^&]|$)/.test(text)) return false;
  if (/(^|[\s'"=])[/~]|\.\./.test(text)) return false;
  return text
    .split(/&&|\|\||\|/)
    .every((part) => allowed.some((pattern) => pattern.test(part.trim())));
}
