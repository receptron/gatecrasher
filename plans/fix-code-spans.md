# Code spans and identifiers read as written in the Markdown reports

Issue: #6

## Cause

`escapeInline` puts a backslash before every Markdown special character, so `` `apis.ts:154` ``
came out as `` \`apis.ts:154\` `` and `redirect_uri` as `redirect\_uri`. That keeps hostile text from
adding lines, headings, list items, links or raw HTML, but the raw Markdown is hard to read and the
rendered report loses its code spans. Measured on the ownplate audit report, nearly all of the
noise came from underscores inside identifiers, not from backticks.

## Fix

Both changes are in `src/markdown.ts`, which every report goes through (findings, affected cells,
questions, matrix), so they apply to every field.

- **Code spans.** Backtick runs are paired the way CommonMark pairs them: a run opens a span that
  closes at the next run of the same length. A backtick after an odd number of backslashes is
  escaped and cannot open a span; inside a span backslashes are literal, so the closing run is
  matched as is. A paired span is written with a fence one backtick
  longer than the longest run inside it, padded with a space when its content starts or ends with a
  space or a backtick, so the renderer shows the content exactly. Code spans are literal, so nothing
  in them is markup. Everything outside is escaped as before, and an unpaired backtick stays escaped.
  A span holding `|` stays escaped text, because a pipe splits a table cell even inside a code span;
  so does a span of only spaces (ASCII spaces, as CommonMark counts them; a tab is content).
- **Underscores inside words.** An underscore with a letter or digit (by code point, so astral
  letters count) on both sides is left as is:
  CommonMark does not let such an underscore open or close emphasis. Any other underscore, including
  one in a run (`a__b`), is escaped as before.

Line breaks still collapse to spaces before any of this, so a code span cannot carry a line break.

Out of scope: bare URLs, `www.` and email addresses still become links in GFM, as they did before
this change (#12).

## Test

`test/test_markdown_codespan.ts` generates text from a fixed seed over backticks, pipes, backslashes,
underscores, letters, line breaks and other specials, and reads each output back with a small
decoder that follows CommonMark for the subset `escapeInline` emits. Decoding fails on any unescaped
special character outside a code span, on a pipe inside one, and on an underscore that is not between
two letters or digits. Its result, code spans marked, must equal a reference written independently
in the test (escape pairs, run pairing, the pipe and blank fallbacks) for the input as typed. Text with no backtick and no underscore must be escaped exactly as before. Exact cases
cover pairing, fences, padding and the underscore rule, and hostile values with code spans (line
breaks, `|`, `<img>`, backticks) must not add lines or table cells. Breaking any rule (escaped openers,
backslash parity, the pipe check, the fence length, the padding, the blank check, pairing, either side
of the underscore check, code points) makes these tests fail; all but the code-point rule, which
only ever escapes more, fail the generated-input test itself.
