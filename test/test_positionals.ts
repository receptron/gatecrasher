import { test } from "node:test";
import assert from "node:assert/strict";
import { changedFileArguments, unexpectedPositionals } from "../src/node/positionals.js";

test("a command taking no arguments refuses every one", () => {
  assert.deepEqual(unexpectedPositionals("none", [], false), []);
  assert.deepEqual(unexpectedPositionals("none", ["a"], false), ["a"]);
  assert.deepEqual(unexpectedPositionals("none", ["a", "b"], true), ["a", "b"]);
  assert.deepEqual(unexpectedPositionals("none", [""], false), [""]);
});

test("a command taking one argument refuses only the rest", () => {
  assert.deepEqual(unexpectedPositionals("one", [], false), []);
  assert.deepEqual(unexpectedPositionals("one", ["a"], false), []);
  assert.deepEqual(unexpectedPositionals("one", ["a", "b", "c"], true), ["b", "c"]);
});

test("cells takes paths only once --files is given", () => {
  assert.deepEqual(unexpectedPositionals("pathsAfterFiles", [], false), []);
  assert.deepEqual(unexpectedPositionals("pathsAfterFiles", ["a", "b"], false), ["a", "b"]);
  assert.deepEqual(unexpectedPositionals("pathsAfterFiles", ["a", "b"], true), []);
});

test("changed files are the --files values followed by the positionals", () => {
  assert.equal(changedFileArguments(undefined, []), undefined);
  assert.equal(changedFileArguments(undefined, ["a"]), undefined);
  assert.deepEqual(changedFileArguments([], []), []);
  assert.deepEqual(changedFileArguments(["a"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(changedFileArguments(["a", "b"], []), ["a", "b"]);
});
