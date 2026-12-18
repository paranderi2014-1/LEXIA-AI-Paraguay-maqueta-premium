/**
 * Validador JSON Schema mínimo (subconjunto suficiente para los contratos de agente).
 * Soporta: type, required, properties, additionalProperties, items, enum,
 * minLength, maxLength, minimum, maximum, minItems, maxItems, pattern.
 */
export function validate(schema, value, path = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;

  if (schema.type) {
    const okType = checkType(schema.type, value);
    if (!okType) {
      errors.push({ path, message: `Se esperaba ${schema.type}` });
      return errors;
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({ path, message: `Valor fuera del conjunto permitido: ${schema.enum.join(', ')}` });
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) {
      errors.push({ path, message: `Longitud mínima ${schema.minLength}` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push({ path, message: `Longitud máxima ${schema.maxLength}` });
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push({ path, message: 'Formato inválido' });
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push({ path, message: `Mínimo ${schema.minimum}` });
    if (schema.maximum !== undefined && value > schema.maximum) errors.push({ path, message: `Máximo ${schema.maximum}` });
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push({ path, message: `Mínimo ${schema.minItems} elementos` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push({ path, message: `Máximo ${schema.maxItems} elementos` });
    }
    if (schema.items) {
      value.forEach((item, index) => errors.push(...validate(schema.items, item, `${path}[${index}]`)));
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) {
      const v = value[key];
      const empty = v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
      if (empty) errors.push({ path: `${path}.${key}`, message: 'Campo obligatorio' });
    }
    for (const [key, propSchema] of Object.entries(schema.properties || {})) {
      if (value[key] !== undefined) errors.push(...validate(propSchema, value[key], `${path}.${key}`));
    }
    if (schema.additionalProperties === false) {
      const allowed = new Set(Object.keys(schema.properties || {}));
      for (const key of Object.keys(value)) {
        if (!allowed.has(key)) errors.push({ path: `${path}.${key}`, message: 'Campo no permitido' });
      }
    }
  }

  return errors;
}

function checkType(type, value) {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    default:
      return true;
  }
}

export function formatErrors(errors, limit = 4) {
  return errors
    .slice(0, limit)
    .map((e) => `${e.path}: ${e.message}`)
    .join('; ');
}
