# calc.ts

Exporter `evaluate(expression: string, variables?: Record<string, number>): number`.

- Nombres : `12`, `3.5`, `.5`. Les espaces sont ignorés, mais `1 2` est une erreur.
- Opérateurs, du plus faible au plus fort : `+ -`, puis `* / %`, puis le moins unaire, puis `^`.
- `^` est associatif à droite : `2^3^2` vaut 512. `-2^2` vaut -4, `2^-1` vaut 0.5.
- Parenthèses imbriquées.
- Variables : lettres, chiffres et `_`, sans commencer par un chiffre. Une variable inconnue est une erreur, même si elle s'appelle `toString`.
- Fonctions `min` et `max` (au moins un argument) et `abs` (exactement un), arguments séparés par des virgules.
- Une division ou un modulo par zéro est une erreur.
- Toute erreur lève une `SyntaxError`. Une expression vide ou un texte en trop à la fin est une erreur.
- Ne pas utiliser `eval` ni `Function`.
