/*
 * Copyright 2026 CodePrep Contributors
 */

/**
 * The part of JSON Schema that the tool definitions use. A keyword that is not listed here is not
 * checked, so it must be added to the validator before a tool definition may use it.
 */
export type InputSchema = Readonly<{
  type: 'object' | 'array' | 'string' | 'integer';
  description?: string;
  default?: string;
  properties?: Readonly<Record<string, InputSchema>>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: InputSchema;
  minItems?: number;
  enum?: readonly string[];
  /** Used only as `NON_BLANK`. */
  pattern?: string;
  minimum?: number;
  maximum?: number;
}>;

/** A string with at least one character that is not white space. */
export const NON_BLANK = '\\S';
