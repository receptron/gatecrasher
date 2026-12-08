import { z } from "zod";
import { modelSchema, policySchema, surfaceSchema } from "./schema.js";
import { findingsSchema } from "./findings.js";

export const DOCUMENT_SCHEMAS = {
  model: modelSchema,
  surface: surfaceSchema,
  policy: policySchema,
  findings: findingsSchema,
};

export type DocumentKind = keyof typeof DOCUMENT_SCHEMAS;

export const isDocumentKind = (value: string): value is DocumentKind => Object.hasOwn(DOCUMENT_SCHEMAS, value);

export const jsonSchemaOf = (kind: DocumentKind): unknown => z.toJSONSchema(DOCUMENT_SCHEMAS[kind], { io: "input" });
