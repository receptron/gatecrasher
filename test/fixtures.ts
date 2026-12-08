import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocuments, type Documents, type RawDocuments } from "../src/validate.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const EXAMPLE_DIR = path.join(here, "..", "examples", "shop", ".gatecrasher");

const readExample = (name: string): unknown => JSON.parse(readFileSync(path.join(EXAMPLE_DIR, name), "utf8"));

export const exampleRaw = (): RawDocuments => ({
  model: readExample("model.json"),
  surface: readExample("surface.json"),
  policy: readExample("policy.json"),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const withField = (document: unknown, field: string, value: unknown): Record<string, unknown> => {
  if (!isRecord(document)) throw new Error("fixture document is not an object");
  return { ...document, [field]: value };
};

export const arrayField = (document: unknown, field: string): unknown[] => {
  if (!isRecord(document)) throw new Error("fixture document is not an object");
  const value = document[field];
  if (!Array.isArray(value)) throw new Error(`fixture field ${field} is not an array`);
  return value;
};

export const exampleDocuments = (): Documents => {
  const { documents } = parseDocuments(exampleRaw());
  if (!documents) throw new Error("example must parse");
  return documents;
};
