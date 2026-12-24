import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec';
import { type Json, readJson } from './json.js';

/**
 * What an input can be: a schema that checks values and can describe itself as JSON Schema.
 * Zod and ArkType schemas are both already. Valibot needs its toStandardJsonSchema.
 */
export type InputSchema<Input = unknown, Output = unknown> = {
  readonly '~standard': StandardSchemaV1.Props<Input, Output> &
    StandardJSONSchemaV1.Props<Input, Output>;
};

/** What a schema gives after its checks, defaults and conversions. */
export type OutputOf<Schema> =
  Schema extends InputSchema<unknown, infer Output> ? Output : undefined;

/** One thing wrong with an input: where, and what. */
export type InputIssue = { path: string; message: string };

/** An input that passed, or what is wrong with it. */
export type Checked = { ok: true; value: unknown } | { ok: false; issues: InputIssue[] };

/** The JSON Schema of an object, which is what a model's tool takes. */
export type ObjectSchema = { [key: string]: Json };

/** What a tool with no input takes. */
export const NO_INPUT: ObjectSchema = { type: 'object', properties: {} };

/** An issue's path the way people write it, like `lines.0.count`. */
function pathOf(path: StandardSchemaV1.Issue['path']): string {
  return (path ?? [])
    .map((step) => String(typeof step === 'object' ? step.key : step))
    .join('.');
}

/** Checks what the model sent. A model often sends null for nothing, so that counts as {}. */
export async function checkInput(
  schema: InputSchema | undefined,
  input: unknown,
): Promise<Checked> {
  if (!schema) return { ok: true, value: undefined };
  const result = await schema['~standard'].validate(input ?? {});
  if (!result.issues) return { ok: true, value: result.value };
  return {
    ok: false,
    issues: result.issues.map(({ path, message }) => ({ path: pathOf(path), message })),
  };
}

/**
 * The schema as a model's tool wants it, or null when it can not be described: it has no
 * JSON Schema, its library refused, or it is not an object at the top.
 */
export function describeInput(schema: InputSchema | undefined): ObjectSchema | null {
  if (!schema) return NO_INPUT;
  try {
    const described = schema['~standard'].jsonSchema.input({ target: 'draft-2020-12' });
    const { $schema: _, ...rest } = described;
    const read = readJson(rest);
    if (!read.ok || rest.type !== 'object') return null;
    return read.value as ObjectSchema;
  } catch {
    return null;
  }
}
