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

export const SHAPE_ONLY_NOTE =
  "Describes the shape of the document only. Rules that span fields or documents (a conditional rule's condition, an undecided rule's rationale, an active entry's operations, include globs, references, missing cells) are enforced by `gatecrasher validate`, which is the authority: a document this schema accepts can still be invalid.";

export const jsonSchemaOf = (kind: DocumentKind): unknown => ({
  ...z.toJSONSchema(DOCUMENT_SCHEMAS[kind], { io: "input" }),
  description: SHAPE_ONLY_NOTE,
});
