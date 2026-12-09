import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeInline } from "../src/markdown.js";
import { renderFindingsMarkdown } from "../src/report.js";
import { renderMatrixMarkdown } from "../src/matrix.js";
import type { Model, Policy, Surface } from "../src/schema.js";
import { findingsSchema } from "../src/findings.js";

const SPECIAL = "\\`*_[]<>|~&#!";
const LINK_DELIMITERS = ":.@";
const LINE_BREAK = /\r\n|\r|\n|\u2028|\u2029/g;
const SEED = 20261209;
const CASES = 5000;
const MAX_PIECES = 12;
const PIECES = [
  "`",
  "``",
  "```",
  "a",
  "_",
  "__",
  "日",
  "𝒜",
  "1",
  "\\`",
  "|",
  "\\",
  " ",
  "<",
  "\n",
  "*",
  "#",
  "x.ts:1",
  "\t",
  "\r\n",
  "@",
  "http://",
  "ftp",
  ":",
  "//",
  "www.",
  "WwW.",
  "w",
  ".",
];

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

const CODE_START = "\u0001";
const CODE_END = "\u0002";

// What a CommonMark renderer shows for the subset escapeInline emits, code spans marked;
// undefined when it would interpret any other markup, GFM autolinks included.
const decodeCode = (out: string, fenceLength: number): { text: string; rest: string } | undefined => {
  const close = new RegExp(`(?<!\`)\`{${fenceLength}}(?!\`)`).exec(out.slice(fenceLength));
  if (!close) return undefined;
  const raw = out.slice(fenceLength, fenceLength + close.index);
  const stripped = raw.startsWith(" ") && raw.endsWith(" ") && !/^ *$/.test(raw) ? raw.slice(1, -1) : raw;
  return { text: stripped, rest: out.slice(fenceLength + close.index + fenceLength) };
};

const isWord = (character: string): boolean => /^[\p{L}\p{N}]$/u.test(character);
const firstCharacter = (text: string): string => Array.from(text.slice(0, 2))[0] ?? "";

const prefixed = (head: string, rest: string | undefined): string | undefined =>
  rest === undefined ? undefined : head + rest;

// GitHub links text even when its delimiter is escaped; only the comment written before it breaks the link.
const LINK_BREAK = "<!-- -->";
const isLinkPart = (character: string): boolean => /^[A-Za-z0-9._+-]$/.test(character);

const decodeEscape = (out: string, previous: string): string | undefined => {
  const escaped = out[1];
  if (escaped === undefined || !(SPECIAL + LINK_DELIMITERS).includes(escaped)) return undefined;
  if (LINK_DELIMITERS.includes(escaped) && isLinkPart(previous)) return undefined;
  return prefixed(escaped, decode(out.slice(2), escaped));
};

const decodeLinkBreak = (out: string, previous: string): string | undefined => {
  const rest = out.slice(LINK_BREAK.length);
  const escaped = rest[1] ?? "";
  if (!isLinkPart(previous) || rest[0] !== "\\" || !LINK_DELIMITERS.includes(escaped)) return undefined;
  return prefixed(escaped, decode(rest.slice(2), escaped));
};

const decodeSpan = (out: string): string | undefined => {
  const code = decodeCode(out, /^`+/.exec(out)?.[0].length ?? 1);
  if (code === undefined || code.text.includes("|")) return undefined;
  return prefixed(`${CODE_START}${code.text}${CODE_END}`, decode(code.rest, "`"));
};

// Stricter than GFM, which also wants a domain after the delimiter and a boundary before www.
const isAutolinkStart = (out: string): boolean => out.startsWith("@") || out.startsWith("://") || /^www\./i.test(out);

function decode(out: string, previous = ""): string | undefined {
  if (out === "") return "";
  const first = firstCharacter(out);
  if (first === "\\") return decodeEscape(out, previous);
  if (out.startsWith(LINK_BREAK)) return decodeLinkBreak(out, previous);
  if (first === "`") return decodeSpan(out);
  const rest = out.slice(first.length);
  if (isAutolinkStart(out)) return undefined;
  if (first === "_" && !(isWord(previous) && isWord(firstCharacter(rest)))) return undefined;
  if (first !== "_" && (SPECIAL.includes(first) || first === "\n")) return undefined;
  return prefixed(first, decode(rest, first));
}

// Reference for what the input should show, written independently of src/markdown.ts:
// a backslash escapes the ASCII punctuation after it; an unescaped backtick run closes at the
// next run of the same length; a span holding a pipe or only spaces is shown as typed.
const ASCII_PUNCTUATION = /^[!-/:-@[-`{-~]$/;

const referenceSpan = (flat: string, at: number): { shown: string; next: number } => {
  const fence = /^`+/.exec(flat.slice(at))?.[0] ?? "`";
  const close = new RegExp(`(?<!\`)\`{${fence.length}}(?!\`)`).exec(flat.slice(at + fence.length));
  if (!close) return { shown: fence, next: at + fence.length };
  const content = flat.slice(at + fence.length, at + fence.length + close.index);
  const next = at + fence.length + close.index + fence.length;
  const literal = content.includes("|") || /^ *$/.test(content);
  return { shown: literal ? flat.slice(at, next) : `${CODE_START}${content}${CODE_END}`, next };
};

const reference = (flat: string, at = 0): string => {
  if (at >= flat.length) return "";
  const character = flat[at] ?? "";
  if (character === "\\" && ASCII_PUNCTUATION.test(flat[at + 1] ?? ""))
    return flat.slice(at, at + 2) + reference(flat, at + 2);
  if (character !== "`") return character + reference(flat, at + 1);
  const span = referenceSpan(flat, at);
  return span.shown + reference(flat, span.next);
};

const previousEscape = (text: string): string => collapse(text).replace(/[\\`*_[\]<>|~&#!]/g, (c) => `\\${c}`);

test(`generated text shows exactly as typed, code spans included, with no other markup (seed ${SEED})`, () => {
  generate(CASES).forEach((text) => {
    const out = escapeInline(text);
    assert.equal(decode(out), reference(collapse(text)), JSON.stringify({ text, out }));
  });
});

test(`text without a backtick, an underscore or a link delimiter is escaped exactly as before (seed ${SEED})`, () => {
  generate(CASES)
    .map((text) => text.replace(/[`_:@.]/g, ""))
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
  assert.equal(escapeInline("` \t `"), "`  \t  `");
  assert.equal(escapeInline("\\`a\\`"), "\\\\\\`a\\\\\\`");
  assert.equal(escapeInline("`a\\`"), "`a\\`");
  assert.equal(escapeInline("\\\\`a`"), "\\\\\\\\`a`");
  assert.equal(escapeInline("`<img src=x>`"), "`<img src=x>`");
});

const B = "<!-- -->";

test("bare URLs and email addresses show as typed but are not links", () => {
  assert.equal(escapeInline("http://attacker.test/x"), `http${B}\\://attacker.test/x`);
  assert.equal(escapeInline("https://a.test and ftp://a.test"), `https${B}\\://a.test and ftp${B}\\://a.test`);
  assert.equal(escapeInline("www.attacker.test (WWW.a.test)"), `www${B}\\.attacker.test (WWW${B}\\.a.test)`);
  assert.equal(escapeInline("mail me@attacker.test"), `mail me${B}\\@attacker.test`);
  assert.equal(escapeInline("mailto:me@a.test xmpp:me@a.test/r"), `mailto:me${B}\\@a.test xmpp:me${B}\\@a.test/r`);
  assert.equal(escapeInline("a.b+c-d_e@x.test"), `a.b+c-d_e${B}\\@x.test`);
  assert.equal(escapeInline("a_www.a.test"), `a_www${B}\\.a.test`);
  assert.equal(
    escapeInline("[x](http://a.test) <http://a.test>"),
    `\\[x\\](http${B}\\://a.test) \\<http${B}\\://a.test\\>`,
  );
  assert.equal(escapeInline("://a @b 日本@c"), "\\://a \\@b 日本\\@c");
  assert.equal(escapeInline("x.ts:1 a.b c:/d"), "x.ts:1 a.b c:/d");
  assert.equal(escapeInline("`http://a.test me@a.test`"), "`http://a.test me@a.test`");
});

test("the comment that breaks a link is never first, so it cannot open an HTML block", () => {
  ["@a.test", " @a.test", "日本@a.test", "(@a.test", "`x`@a.test", "\n@a.test", "://a.test", " ://a"].forEach((text) =>
    assert.ok(!escapeInline(text).includes("<!--"), text),
  );
  generate(CASES).forEach((text) => assert.ok(!escapeInline(text).startsWith("<!--"), JSON.stringify(text)));
});

const CODE_HOSTILE = ["`\n# forged`", "`a\r\n- forged`", "`|`", "`` ` ``", "`<img src=x>`", "`\\`", "```"];

test("only an underscore between letters or digits is left unescaped", () => {
  assert.equal(
    escapeInline("redirect_uri stripe_regions_jp.tip 日本_語 a1_2b"),
    "redirect_uri stripe_regions_jp.tip 日本_語 a1_2b",
  );
  assert.equal(escapeInline("a_𝒜b 𝒜_b"), "a_𝒜b 𝒜_b");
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
