// le sous-ensemble de JSON Schema utilisé dans nos définitions d'outils
type PropertySchema = {
  type: 'string' | 'number' | 'integer' | 'boolean';
  enum?: readonly unknown[];
  minimum?: number;
  maximum?: number;
};
type ObjectSchema = {
  properties?: Record<string, PropertySchema>;
  required?: string[];
};

function hasType(value: unknown, type: PropertySchema['type']): boolean {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return Number.isFinite(value);
  return typeof value === type;
}

// compare les arguments au schéma déjà envoyé au modèle, et renvoie TOUTES les
// erreurs d'un coup pour qu'il puisse se corriger en un seul tour
export function validateArgs(schema: unknown, args: unknown): string[] {
  if (typeof args !== 'object' || args === null || Array.isArray(args))
    return ['arguments must be a JSON object'];

  const { properties = {}, required = [] } = (schema ?? {}) as ObjectSchema;
  const errors: string[] = [];

  for (const name of required) {
    if (!Object.hasOwn(args, name)) errors.push(`missing parameter "${name}"`);
  }

  for (const [name, value] of Object.entries(args)) {
    const property = Object.hasOwn(properties, name)
      ? properties[name]
      : undefined;
    if (!property) {
      const allowed = Object.keys(properties).join(', ') || 'none';
      errors.push(`unknown parameter "${name}" (allowed: ${allowed})`);
    } else if (!hasType(value, property.type)) {
      errors.push(`"${name}" must be of type ${property.type}`);
    } else if (property.enum && !property.enum.includes(value)) {
      errors.push(`"${name}" must be one of: ${property.enum.join(', ')}`);
    } else if (
      typeof value === 'number' &&
      (value < (property.minimum ?? -Infinity) ||
        value > (property.maximum ?? Infinity))
    ) {
      errors.push(
        `"${name}" is out of range (min: ${property.minimum ?? 'none'}, max: ${property.maximum ?? 'none'})`,
      );
    }
  }

  return errors;
}
