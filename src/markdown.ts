// The colon of `scheme://`, the dot of `www.` and the @ of an email are what make GitHub link bare text.
const MARKDOWN_SPECIAL = /[\\`*_[\]<>|~&#!@]|:(?=\/\/)|(?<=www)\./gi;
const LINK_DELIMITERS = ":.@";
const LINE_BREAK = /\r\n|\r|\n|\u2028|\u2029/g;
const BACKTICK_RUN = /`+/g;

type Range = { start: number; end: number };
type CodeSpan = Range & { content: string };

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

// CommonMark: an underscore between two letters or digits can neither open nor close emphasis.
const isIntraword = (text: string, offset: number): boolean =>
  WORD_CHARACTER.test(Array.from(text.slice(0, offset)).at(-1) ?? "") &&
  WORD_CHARACTER.test(Array.from(text.slice(offset + 1, offset + 3))[0] ?? "");

// GitHub links text after resolving escapes, so only an inline node before the delimiter stops it. A
// link needs one of these characters there, which also keeps the comment from starting an HTML block.
const LINK_BREAK = "<!-- -->";
const LINK_PART = /^[A-Za-z0-9._+-]$/;

const escapeCharacter = (text: string, character: string, offset: number): string => {
  if (character === "_" && isIntraword(text, offset)) return character;
  const breaksLink = LINK_DELIMITERS.includes(character) && LINK_PART.test(text[offset - 1] ?? "");
  return `${breaksLink ? LINK_BREAK : ""}\\${character}`;
};

const escapeText = (text: string): string =>
  text.replace(MARKDOWN_SPECIAL, (character, offset: number) => escapeCharacter(text, character, offset));

const backtickRuns = (text: string): Range[] =>
  [...text.matchAll(BACKTICK_RUN)].map((match) => ({ start: match.index, end: match.index + match[0].length }));

const runLength = (run: Range): number => run.end - run.start;

const backslashesBefore = (text: string, index: number): number => /\\*$/.exec(text.slice(0, index))?.[0].length ?? 0;

// Outside a code span a backslash escapes the backtick after it; inside one, backslashes are literal.
const opener = (text: string, run: Range): Range =>
  backslashesBefore(text, run.start) % 2 === 1 ? { start: run.start + 1, end: run.end } : run;

// CommonMark pairing: an unescaped run opens a span that closes at the next run of the same length.
const codeSpans = (text: string): CodeSpan[] => {
  const runs = backtickRuns(text);
  const initial: { spans: CodeSpan[]; after: number } = { spans: [], after: 0 };
  return runs.reduce((state, run, index) => {
    const open = opener(text, run);
    if (open.start < state.after || runLength(open) === 0) return state;
    const close = runs.slice(index + 1).find((run) => runLength(run) === runLength(open));
    if (!close) return state;
    const span = { start: open.start, end: close.end, content: text.slice(open.end, close.start) };
    return { spans: [...state.spans, span], after: close.end };
  }, initial).spans;
};

// A pipe splits a table cell even inside a code span; a span of only spaces cannot be padded to show as
// typed. Either stays escaped text.
const isSafeCode = (content: string): boolean => !/^ *$/.test(content) && !content.includes("|");

const renderCode = (content: string): string => {
  const fence = "`".repeat(Math.max(0, ...backtickRuns(content).map(runLength)) + 1);
  const padding = /^[ `]|[ `]$/.test(content) ? " " : "";
  return `${fence}${padding}${content}${padding}${fence}`;
};

const renderSpan = (text: string, span: CodeSpan): string =>
  isSafeCode(span.content) ? renderCode(span.content) : escapeText(text.slice(span.start, span.end));

export const escapeInline = (text: string): string => {
  const flat = text.replace(LINE_BREAK, " ");
  const parts: string[] = [];
  const end = codeSpans(flat).reduce((from, span) => {
    parts.push(escapeText(flat.slice(from, span.start)), renderSpan(flat, span));
    return span.end;
  }, 0);
  parts.push(escapeText(flat.slice(end)));
  return parts.join("");
};
