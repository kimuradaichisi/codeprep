/*
 * Copyright 2026 CodePrep Contributors
 */
import type { InputSchema } from './inputSchema';

type ObjectValue = Readonly<Record<string, unknown>>;

export function isObjectValue(value: unknown): value is ObjectValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Throws for the first value that the schema does not accept. `path` is empty for the arguments. */
export function assertMatchesSchema(schema: InputSchema, value: unknown, path = ''): void {
  if (!matchesValue(schema, value)) throw new Error(`Field "${path}" must be ${describeAccepted(schema)}.`);
  if (schema.type === 'object') assertObject(schema, value as ObjectValue, path);
  if (schema.type === 'array') assertItems(schema, value as readonly unknown[], path);
}

function matchesValue(schema: InputSchema, value: unknown): boolean {
  if (schema.type === 'object') return isObjectValue(value);
  if (schema.type === 'array') return Array.isArray(value) && value.length >= (schema.minItems ?? 0);
  if (schema.type === 'integer') return isIntegerInRange(schema, value);
  return typeof value === 'string' && matchesString(schema, value);
}

function matchesString(schema: InputSchema, value: string): boolean {
  if (schema.enum && !schema.enum.includes(value)) return false;
  return schema.pattern === undefined || new RegExp(schema.pattern).test(value);
}

function isIntegerInRange(schema: InputSchema, value: unknown): boolean {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return false;
  return value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
}

function describeAccepted(schema: InputSchema): string {
  if (schema.enum) return `one of: ${schema.enum.join(', ')}`;
  if (schema.type === 'integer') return describeRange(schema);
  if (schema.type === 'object') return 'an object';
  if (schema.type === 'array') return schema.minItems ? 'a non-empty array' : 'an array';
  return schema.pattern ? 'a non-empty string' : 'a string';
}

function describeRange({ minimum, maximum }: InputSchema): string {
  if (maximum !== undefined) return `an integer between ${minimum} and ${maximum}`;
  return `an integer of ${minimum} or more`;
}

function assertItems(schema: InputSchema, items: readonly unknown[], path: string): void {
  const itemSchema = schema.items;
  if (itemSchema) items.forEach((item, i) => assertMatchesSchema(itemSchema, item, `${path}[${i}]`));
}

function assertObject(schema: InputSchema, value: ObjectValue, path: string): void {
  const properties = schema.properties ?? {};
  assertKnownFields(schema, value, path);
  assertRequired(schema, value, path);
  for (const [name, child] of Object.entries(properties)) {
    if (value[name] !== undefined) assertMatchesSchema(child, value[name], joinPath(path, name));
  }
}

function assertKnownFields(schema: InputSchema, value: ObjectValue, path: string): void {
  if (schema.additionalProperties !== false) return;
  const names = Object.keys(schema.properties ?? {});
  const unknown = Object.keys(value).find((key) => value[key] !== undefined && !names.includes(key));
  if (unknown === undefined) return;
  const scope = path ? ` in "${path}"` : '';
  const accepted = names.length > 0 ? `Accepted fields${scope}: ${names.join(', ')}.` : 'This tool takes no input.';
  throw new Error(`Unknown field "${joinPath(path, unknown)}". ${accepted}`);
}

function assertRequired(schema: InputSchema, value: ObjectValue, path: string): void {
  const missing = (schema.required ?? []).find((name) => value[name] === undefined);
  if (missing === undefined) return;
  const child = schema.properties?.[missing];
  const accepted = child ? ` (${describeAccepted(child)})` : '';
  throw new Error(`Field "${joinPath(path, missing)}" is required${accepted}.`);
}

function joinPath(path: string, name: string): string {
  return path ? `${path}.${name}` : name;
}
