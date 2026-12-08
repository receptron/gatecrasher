import { test } from "node:test";
import assert from "node:assert/strict";
import { isRepoRelative, normalizePath } from "../src/repoPath.js";
import { resolveChangedFiles } from "../src/node/files.js";

test("normalizePath canonicalises separators, dot segments and repeated slashes", () => {
  const cases: [string, string][] = [
    ["src/a.ts", "src/a.ts"],
    ["./src/a.ts", "src/a.ts"],
    ["././src/a.ts", "src/a.ts"],
    ["src/../src/a.ts", "src/a.ts"],
    ["src//a.ts", "src/a.ts"],
    ["src\\a.ts", "src/a.ts"],
    ["src/a.ts/", "src/a.ts"],
    ["../a.ts", "../a.ts"],
    ["a/../../b", "../b"],
    ["/abs/./a", "/abs/a"],
    ["", "."],
    [".", "."],
  ];
  cases.forEach(([input, expected]) => assert.equal(normalizePath(input), expected, input));
});

test("isRepoRelative refuses anything outside the repository", () => {
  ["src/a.ts", "a", "src/../b.ts", ".gatecrasher/policy.json"].forEach((file) =>
    assert.equal(isRepoRelative(file), true, file),
  );
  ["", ".", "..", "../a", "src/../../a", "/etc/passwd", "C:/x", "c:\\x"].forEach((file) =>
    assert.equal(isRepoRelative(file), false, file),
  );
});

const SEED = 20261208;
const nextRandom = (state: { value: number }): number => {
  state.value = (state.value * 1103515245 + 12345) % 2147483648;
  return state.value / 2147483648;
};

const NOISE: ((segment: string) => string)[] = [
  (segment) => `./${segment}`,
  (segment) => `zz/../${segment}`,
  (segment) => `${segment}/.`,
  (segment) => `/${segment}`,
];

test(`any spelling built by inserting no-op segments normalises to the canonical path (seed ${SEED})`, () => {
  const state = { value: SEED };
  const canonical = ["src", "routes", "admin", "orders.ts"];
  const trials = 500;
  Array.from({ length: trials }).forEach(() => {
    const segments = canonical.map((segment, index) => {
      const pick = NOISE[Math.floor(nextRandom(state) * NOISE.length)];
      const noisy = pick && nextRandom(state) < 0.5 ? pick(segment) : segment;
      return index === 0 ? noisy.replace(/^\//, "") : noisy;
    });
    const separator = nextRandom(state) < 0.5 ? "/" : "\\";
    const spelled = segments.join(separator);
    assert.equal(normalizePath(spelled), canonical.join("/"), spelled);
  });
});

test("resolveChangedFiles relativises absolute paths under cwd and rejects the rest", () => {
  const cwd = process.platform === "win32" ? "C:\\repo" : "/repo";
  const inside = process.platform === "win32" ? "C:\\repo\\src\\a.ts" : "/repo/src/a.ts";
  const outside = process.platform === "win32" ? "C:\\other\\a.ts" : "/other/a.ts";
  const result = resolveChangedFiles([inside, "./src/b.ts", "", outside, "../c.ts"], cwd);
  assert.deepEqual(result.files, ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(result.rejected, ["../other/a.ts", "../c.ts"]);
});
