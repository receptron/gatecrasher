import path from "node:path";
import { isRepoRelative, normalizePath } from "../repoPath.js";

export type ResolvedFiles = { files: string[]; rejected: string[] };

const toRepoRelative = (file: string, cwd: string): string => (path.isAbsolute(file) ? path.relative(cwd, file) : file);

export const resolveChangedFiles = (raw: string[], cwd: string): ResolvedFiles => {
  const candidates = raw.filter((file) => file.length > 0).map((file) => normalizePath(toRepoRelative(file, cwd)));
  return {
    files: candidates.filter(isRepoRelative),
    rejected: candidates.filter((file) => !isRepoRelative(file)),
  };
};
