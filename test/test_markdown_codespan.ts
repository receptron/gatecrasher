import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeInline } from "../src/markdown.js";
import { renderFindingsMarkdown } from "../src/report.js";
import { renderMatrixMarkdown } from "../src/matrix.js";
import type { Model, Policy, Surface } from "../src/schema.js";
import { findingsSchema } from "../src/findings.js";

const SPECIAL = "\\`*_[]<>|~&#!";
const LINE_BREAK = /\r\n|\r|\n|\u2028|\u2029/g;
const SEED = 20261209;
const CASES = 5000;
const MAX_PIECES = 12;
const PIECES = ["`", "``", "```", "a", "_", "__", "日", "1", "|", "\\", " ", "<", "\n", "*", "#", "x.ts:1", "\r\n"];

const collapse = (text: string): string => text.replace(LINE_BREAK, " ");

const nextRandom = (state: number): number => (Math.imul(state, 1103515245) + 12345) >>> 0;

const generate = (count: number): string[] =>
  Array.from({ length: count }).reduce<{ state: number; out: string[] }>(
    (acc) => {
      const lengthState = nextRandom(acc.state);
      const length = lengthState % MAX_PIECES;
      const pieces: string[] = [];
      const state = Array.from({ length }).reduce<number>((current) => {
        const next = nextRandom(current);
        pieces.push(PIECES[next % PIECES.length] ?? "");
        return next;
      }, lengthState);
      return { state, out: [...acc.out, pieces.join("")] };
    },
    { state: SEED, out: [] },
  ).out;

// What a CommonMark renderer shows for the subset escapeInline emits; undefined when it would interpret markup.
const decodeCode = (out: string, fenceLength: number): { text: string; rest: string } | undefined => {
  const close = new RegExp(`(?<!\`)\`{${fenceLength}}(?!\`)`).exec(out.slice(fenceLength));
  if (!close) return undefined;
  const raw = out.slice(fenceLength, fenceLength + close.index);
  const stripped = raw.startsWith(" ") && raw.endsWith(" ") && raw.trim() !== "" ? raw.slice(1, -1) : raw;
  return { text: stripped, rest: out.slice(fenceLength + close.index + fenceLength) };
};

const isWord = (character: string): boolean => /^[\p{L}\p{N}]$/u.test(character);

const prefixed = (head: string, rest: string | undefined): string | undefined =>
  rest === undefined ? undefined : head + rest;

const decode = (out: string, previous = ""): string | undefined => {
  if (out === "") return "";
  const first = out[0] ?? "";
  if (first === "\\") {
    const escaped = out[1];
    if (escaped === undefined || !SPECIAL.includes(escaped)) return undefined;
    const rest = decode(out.slice(2), escaped);
    return rest === undefined ? undefined : escaped + rest;
  }
  if (first === "`") {
    const code = decodeCode(out, /^`+/.exec(out)?.[0].length ?? 1);
    const rest = code && decode(code.rest, "`");
    return code === undefined || rest === undefined || code.text.includes("|") ? undefined : code.text + rest;
  }
  if (first === "_" && isWord(previous) && isWord(out[1] ?? "")) return prefixed(first, decode(out.slice(1), first));
  if (SPECIAL.includes(first) || first === "\n") return undefined;
  return prefixed(first, decode(out.slice(1), first));
};

const previousEscape = (text: string): string => collapse(text).replace(/[\\`*_[\]<>|~&#!]/g, (c) => `\\${c}`);

const withoutBackticks = (text: string): string => text.replaceAll("`", "");

test(`generated text renders as its own characters, with no markup but code spans (seed ${SEED})`, () => {
  generate(CASES).forEach((text) => {
    const out = escapeInline(text);
    const shown = decode(out);
    assert.ok(shown !== undefined, JSON.stringify({ text, out }));
    assert.equal(withoutBackticks(shown), withoutBackticks(collapse(text)), JSON.stringify({ text, out }));
  });
});

test(`text without a backtick or an underscore is escaped exactly as before (seed ${SEED})`, () => {
  generate(CASES)
    .map((text) => text.replaceAll("`", "").replaceAll("_", ""))
    .forEach((text) => assert.equal(escapeInline(text), previousEscape(text), JSON.stringify(text)));
});

test("paired backticks become code spans; unpaired ones and spans holding a pipe stay escaped", () => {
  assert.equal(escapeInline("see `apis.ts:154` and group_member"), "see `apis.ts:154` and group_member");
  assert.equal(escapeInline("``a`b``"), "``a`b``");
  assert.equal(escapeInline("`a``b`"), "```a``b```");
  assert.equal(escapeInline("`a\nb`"), "`a b`");
  assert.equal(escapeInline("un`paired"), "un\\`paired");
  assert.equal(escapeInline("`a|b`"), "\\`a\\|b\\`");
  assert.equal(escapeInline("` `"), "\\` \\`");
  assert.equal(escapeInline("`<img src=x>`"), "`<img src=x>`");
});

const CODE_HOSTILE = ["`\n# forged`", "`a\r\n- forged`", "`|`", "`` ` ``", "`<img src=x>`", "`\\`", "```"];

test("only an underscore between letters or digits is left unescaped", () => {
  assert.equal(
    escapeInline("redirect_uri stripe_regions_jp.tip 日本_語 a1_2b"),
    "redirect_uri stripe_regions_jp.tip 日本_語 a1_2b",
  );
  ["_lead", "trail_", "a__b", "a _b", "a_ b", "(a)_b", "a_.b", "_", "a_`b`"].forEach((text) =>
    assert.match(escapeInline(text), /\\_/, text),
  );
});

test("code spans in hostile values cannot add lines or table cells", () => {
  const findings = (text: string) =>
    findingsSchema.parse({
      version: 1,
      generatedAt: "t",
      scope: "s",
      findings: [
        {
          id: "i",
          severity: "high",
          title: `t${text}`,
          expected: `x${text}`,
          actual: `a${text}`,
          evidence: [{ file: "f" }],
        },
      ],
    });
  const baseline = renderFindingsMarkdown(findings("")).split("\n").length;
  CODE_HOSTILE.forEach((text) => {
    const rendered = renderFindingsMarkdown(findings(text));
    assert.equal(rendered.split("\n").length, baseline, JSON.stringify(text));
    assert.ok(!rendered.split("\n").some((line) => line.startsWith("# forged") || line.startsWith("- forged")));
  });
  CODE_HOSTILE.forEach((text) => {
    const model: Model = {
      version: 1,
      app: { name: "x", description: "x" },
      roles: [{ id: "r", kind: "user", description: "d", identifiedBy: "i" }],
      entities: [{ id: `e${text}`, store: "s", owner: "o", sensitiveFields: [] }],
    };
    const policy: Policy = { version: 1, actions: ["read"], defaults: [], conditions: [], rules: [] };
    const surface: Surface = {
      version: 1,
      include: ["src/**"],
      entries: [
        {
          id: "i",
          kind: "rpc",
          status: "active",
          name: "n",
          locations: [{ file: "a.ts" }],
          auth: "a",
          operations: [{ entity: `e${text}`, action: "read", indirect: false }],
        },
      ],
    };
    const row = renderMatrixMarkdown(model, policy, surface).split("\n")[2] ?? "";
    assert.equal(row.split(/(?<!\\)\|/).length, 5, JSON.stringify({ text, row }));
  });
});
