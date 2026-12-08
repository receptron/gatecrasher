import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../src/node/cli.js";
import { isClosedReaderError } from "../src/node/closedReader.js";
import { EXAMPLE_DIR } from "./fixtures.js";

const CLI_SOURCE = fileURLToPath(new URL("../src/node/cli.ts", import.meta.url));
const PIPE_BUFFER_BYTES = 64 * 1024;
const OUTPUT_BYTES = PIPE_BUFFER_BYTES * 4;
const EARLY_CLOSE_OUTPUT_BYTES = PIPE_BUFFER_BYTES * 16;

type Run = { code: number | null; stdout: Buffer; stderr: string };

// Node warns on stderr when FORCE_COLOR and NO_COLOR are both set; the tests read stderr exactly.
const childEnvironment = (): NodeJS.ProcessEnv => {
  const { FORCE_COLOR: __force, NO_COLOR: __none, ...rest } = process.env;
  return { ...rest, NODE_NO_WARNINGS: "1" };
};

const runThroughPipe = (argv: string[], closeAfterFirstChunk = false): Promise<Run> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE, ...argv], {
      stdio: ["ignore", "pipe", "pipe"],
      env: childEnvironment(),
    });
    const chunks: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      if (closeAfterFirstChunk) child.stdout.destroy();
    });
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      resolve({ code, stdout: Buffer.concat(chunks), stderr: Buffer.concat(errors).toString("utf8") }),
    );
  });

const runInProcess = async (argv: string[]): Promise<Buffer> => {
  const out: string[] = [];
  await main(argv, { out: (text) => out.push(`${text}\n`), err: () => undefined });
  return Buffer.from(out.join(""), "utf8");
};

const largeFindings = (filler: string) => ({
  version: 1,
  generatedAt: "2026-01-01T00:00:00Z",
  scope: "pipe test",
  findings: [
    { id: "f1", severity: "info", title: "large", expected: "e", actual: filler, evidence: [{ file: "a.ts" }] },
  ],
});

const withFindingsFile = async (bytes: number, check: (file: string) => Promise<void>): Promise<void> => {
  const dir = await mkdtemp(path.join(tmpdir(), "gatecrasher-pipe-"));
  try {
    const file = path.join(dir, "findings.json");
    await writeFile(file, JSON.stringify(largeFindings("x".repeat(bytes))));
    await check(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test("output larger than a pipe buffer reaches a reading process whole", async () => {
  await withFindingsFile(OUTPUT_BYTES, async (file) => {
    const expected = await runInProcess(["report", file]);
    const piped = await runThroughPipe(["report", file]);
    assert.equal(piped.code, 0);
    assert.ok(expected.length > OUTPUT_BYTES);
    assert.equal(piped.stdout.length, expected.length);
    assert.ok(piped.stdout.equals(expected));
  });
});

test("a reader that closes early leaves the exit code and stderr clean", async () => {
  await withFindingsFile(EARLY_CLOSE_OUTPUT_BYTES, async (file) => {
    const piped = await runThroughPipe(["report", file], true);
    assert.equal(piped.stderr, "");
    assert.equal(piped.code, 0);
  });
});

test("every exit code still reaches the shell when output is piped", async () => {
  assert.equal((await runThroughPipe(["report"])).code, 64);
  const missing = await runThroughPipe(["validate", "--dir", path.join(tmpdir(), "gatecrasher-no-such-dir")]);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /gatecrasher: /);
  const uncovered = ["cells", "--dir", EXAMPLE_DIR, "--fail-on-uncovered", "--files", "src/routes/unlisted.ts"];
  assert.equal((await runThroughPipe(uncovered)).code, 2);
});

test("only a closed reader is ignored; any other stream error is not", () => {
  const withCode = (code: unknown): Error => Object.assign(new Error("x"), { code });
  assert.equal(isClosedReaderError(withCode("EPIPE")), true);
  assert.equal(isClosedReaderError(withCode("ERR_STREAM_DESTROYED")), true);
  [withCode("ENOSPC"), withCode("EIO"), withCode(32), withCode(undefined), new Error("EPIPE")].forEach((error) =>
    assert.equal(isClosedReaderError(error), false),
  );
  [null, undefined, "EPIPE", { code: "EPIPE" }].forEach((value) => assert.equal(isClosedReaderError(value), false));
});
