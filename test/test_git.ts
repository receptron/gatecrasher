import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { changedFilesSince } from "../src/node/git.js";

const git = (cwd: string, args: string[]): string =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

const writeIn = async (root: string, file: string, text: string): Promise<void> => {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), text);
};

test("changed files keep unusual names exactly and report both sides of a rename", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "gatecrasher-git-"));
  try {
    git(root, ["init", "-q"]);
    await writeIn(root, "src/routes/orders.ts", "export const a = 1;\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-q", "-m", "base"]);
    const base = git(root, ["rev-parse", "HEAD"]);
    git(root, ["mv", "src/routes/orders.ts", "src/routes/orders_v2.ts"]);
    await writeIn(root, "src/routes/ref,unds.ts", "x\n");
    await writeIn(root, "src/routes/注文.ts", "x\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-q", "-m", "change"]);
    await writeIn(root, "src/routes/新規 file.ts", "x\n");
    const changed = await changedFilesSince(root, base);
    assert.deepEqual(
      changed.sort(),
      [
        "src/routes/orders.ts",
        "src/routes/orders_v2.ts",
        "src/routes/ref,unds.ts",
        "src/routes/新規 file.ts",
        "src/routes/注文.ts",
      ].sort(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a base revision that git could read as an option is refused before git runs", async () => {
  await assert.rejects(changedFilesSince(tmpdir(), "--output=/tmp/x"), /refusing base revision/);
});
