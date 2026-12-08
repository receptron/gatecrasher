import { test } from "node:test";
import assert from "node:assert/strict";
import { isOptionName, isParseArgsError, optionProblem, type OptionName } from "../src/node/options.js";

const EVERY_OPTION: OptionName[] = ["dir", "base", "entity", "role", "files", "json", "strict", "fail-on-uncovered"];

test("options a command takes pass, in any number and order", () => {
  assert.equal(optionProblem("validate", ["dir", "json", "strict"], []), undefined);
  assert.equal(optionProblem("validate", ["dir", "json", "strict"], ["strict", "dir"]), undefined);
  assert.equal(optionProblem("cells", ["dir", "base", "files"], ["files"]), undefined);
  assert.equal(optionProblem("cells", ["dir", "base", "files"], ["base"]), undefined);
});

test("options a command does not take are named, in the order given", () => {
  assert.equal(optionProblem("matrix", ["dir", "entity", "role"], ["json"]), "options matrix does not take: --json");
  assert.equal(
    optionProblem("schema", [], ["strict", "dir", "json"]),
    "options schema does not take: --strict --dir --json",
  );
  assert.equal(
    optionProblem("report", [], EVERY_OPTION),
    `options report does not take: ${EVERY_OPTION.map((name) => `--${name}`).join(" ")}`,
  );
});

test("--base and --files together are refused, whichever comes first", () => {
  const accepted: OptionName[] = ["dir", "base", "files", "json"];
  const message = "--base and --files cannot be used together";
  assert.equal(optionProblem("cells", accepted, ["base", "files"]), message);
  assert.equal(optionProblem("cells", accepted, ["files", "json", "base"]), message);
});

test("an option the command does not take is reported before a conflict", () => {
  assert.equal(optionProblem("validate", ["dir"], ["base", "files"]), "options validate does not take: --base --files");
});

test("only the option names parseArgs is given count as options", () => {
  EVERY_OPTION.forEach((name) => assert.ok(isOptionName(name), name));
  ["help", "h", "", "--dir", "Dir", "failOnUncovered", "constructor", "__proto__"].forEach((name) =>
    assert.equal(isOptionName(name), false, name),
  );
});

test("parseArgs errors are recognised by their code, and nothing else is", () => {
  const withCode = (code: unknown): Error => Object.assign(new Error("x"), { code });
  assert.ok(isParseArgsError(withCode("ERR_PARSE_ARGS_UNKNOWN_OPTION")));
  assert.ok(isParseArgsError(withCode("ERR_PARSE_ARGS_INVALID_OPTION_VALUE")));
  assert.equal(isParseArgsError(withCode("ENOENT")), false);
  assert.equal(isParseArgsError(withCode(42)), false);
  assert.equal(isParseArgsError(new Error("ERR_PARSE_ARGS_UNKNOWN_OPTION")), false);
  assert.equal(isParseArgsError({ code: "ERR_PARSE_ARGS_UNKNOWN_OPTION" }), false);
  assert.equal(isParseArgsError(undefined), false);
  assert.equal(isParseArgsError("ERR_PARSE_ARGS_UNKNOWN_OPTION"), false);
});
