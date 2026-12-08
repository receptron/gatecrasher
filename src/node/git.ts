import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isSafeRevision } from "../revision.js";

const run = promisify(execFile);
const GIT_TIMEOUT_MS = 60_000;
const GIT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

const gitPaths = async (cwd: string, args: string[]): Promise<string[]> => {
  try {
    const { stdout } = await run("git", args, { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER_BYTES });
    return stdout.split("\0").filter((entry) => entry.length > 0);
  } catch (error) {
    throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${String(error)}`, { cause: error });
  }
};

export const changedFilesSince = async (cwd: string, base: string): Promise<string[]> => {
  if (!isSafeRevision(base)) throw new Error(`refusing base revision '${base}': it must not start with '-'`);
  const committed = await gitPaths(cwd, ["diff", "--name-only", "-z", "--no-renames", `${base}...HEAD`]);
  const uncommitted = await gitPaths(cwd, ["diff", "--name-only", "-z", "--no-renames", "HEAD"]);
  const untracked = await gitPaths(cwd, ["ls-files", "-z", "--others", "--exclude-standard"]);
  return [...new Set([...committed, ...uncommitted, ...untracked])];
};
