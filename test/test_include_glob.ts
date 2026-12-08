import { test } from "node:test";
import assert from "node:assert/strict";
import picomatch from "picomatch";
import { isPermittedIncludeGlob } from "../src/includeGlob.js";

test("ordinary positive repository globs are permitted", () => {
  ["src/routes/**/*.ts", "functions/src/**/*.ts", "firestore.rules", "app/@admin/*.ts", "a+b/c-d_e.f"].forEach((glob) =>
    assert.equal(isPermittedIncludeGlob(glob), true, glob),
  );
});

// The rule lists what is PERMITTED; everything else is refused. It deliberately rejects some safe
// globs (braces, character classes, extglobs, escapes) in exchange for refusing every negation, escape or
// path that leaves the repository.
test("negations, escapes, absolute and parent paths, and anything outside the alphabet are refused", () => {
  [
    "",
    "!**",
    "!(src)/**",
    "src/{a,!b}/*.ts",
    "src/{routes}/**",
    "src/**/*.{ts,vue}",
    "../**",
    "src/../../**",
    "./src/**",
    "src/./a.ts",
    "/**",
    "/etc/*",
    "C:/**",
    "src\\routes\\*.ts",
    "src/[ab]/*.ts",
    "src/@(a|b)/*.ts",
    "src/routes/*.ts ",
    "src/**/*.ts\n",
  ].forEach((glob) => assert.equal(isPermittedIncludeGlob(glob), false, JSON.stringify(glob)));
});

test("every permitted glob from a generated set matches a path it names (seed 20261208)", () => {
  const alphabet = ["src", "routes", "admin", "a-b", "x_y", "v1.2", "@scope", "a+b", "c@d"];
  const state = { value: 20261208 };
  const next = (): number => {
    state.value = (state.value * 1103515245 + 12345) % 2147483648;
    return state.value / 2147483648;
  };
  const pick = (): string => alphabet[Math.floor(next() * alphabet.length)] ?? "src";
  const trials = 300;
  Array.from({ length: trials }).forEach(() => {
    const depth = 1 + Math.floor(next() * 3);
    const segments = Array.from({ length: depth }, pick);
    const file = `${segments.join("/")}/file.ts`;
    const shapes = [`${segments.join("/")}/**/*.ts`, `${segments[0]}/**`, `${segments.join("/")}/*.ts`, "**/file.ts"];
    const glob = shapes[Math.floor(next() * shapes.length)] ?? `${segments[0]}/**`;
    assert.equal(isPermittedIncludeGlob(glob), true, glob);
    assert.equal(picomatch(glob, { dot: true })(file), true, `${glob} vs ${file}`);
  });
});
