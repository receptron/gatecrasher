import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { RawDocuments } from "../validate.js";

const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;
export const DOCUMENTS_DIR = ".gatecrasher";

const readBoundedText = async (file: string): Promise<string> => {
  try {
    const info = await stat(file);
    if (info.size > MAX_DOCUMENT_BYTES) {
      throw new Error(`${info.size} bytes, over the ${MAX_DOCUMENT_BYTES}-byte limit`);
    }
    return await readFile(file, "utf8");
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
};

export const readJsonFile = async (file: string): Promise<unknown> => {
  const text = await readBoundedText(file);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
};

export const loadRawDocuments = async (dir: string): Promise<RawDocuments> => {
  const [model, surface, policy] = await Promise.all(
    ["model.json", "surface.json", "policy.json"].map((name) => readJsonFile(path.join(dir, name))),
  );
  return { model, surface, policy };
};
