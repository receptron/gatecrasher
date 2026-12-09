# Bare URLs and email addresses are not links in the Markdown reports

Issue: #12

## Cause

`escapeInline` escapes the characters that open Markdown constructs, but GitHub also turns bare text
into links: `http://`, `https://` and `ftp://` followed by a domain, `www.` followed by a domain, and
email addresses (`mailto:` and `xmpp:` included). None of `:`, `.` or `@` was escaped, so a URL or
address quoted in a finding, an entry point or a policy note became a clickable link in every report.

## Fix

Decided on the issue: option 1, for every field; for email, an HTML comment (decided on the PR).

The escaped set grows by the delimiter each link needs: a `:` followed by `//`, the `.` after `www`
(any case), and every `@`. A backslash escape alone stops pandoc's GFM, but not GitHub, which finds
links after escapes are resolved: in comments for email addresses, and in rendered files for every
form. What does stop GitHub is an inline node in between, so when the character before the delimiter
could be part of a link (`[A-Za-z0-9._+-]`), an empty HTML comment `<!-- -->` is written before the
escape. The rendered text is unchanged; only the link is gone. Since that character must come first,
the comment never starts a line, where it would open an HTML block. Code spans are never linked, so
their content is left as is.

Trade-off: a viewer with raw HTML turned off (markdown-it's default) shows the comment as text.

Out of scope: `@name` mentions, which GitHub links only in comments; renderers with fuzzy linking
(markdown-it's `linkify` with `fuzzyLink`), which also link bare domains like `example.com`.

## Test

`test/test_markdown_codespan.ts` adds URL, `www.`, `@`, colon, slash and dot pieces to the generated
input. Its decoder refuses any unescaped `@`, `://` or `www.` (stricter than GFM), refuses an escaped
delimiter after a link character unless the comment precedes it, and accepts the comment nowhere else,
so every generated output must be link-free and still read back as typed. Exact cases cover each form,
mixed case, `a_www.`, explicit and angle links, delimiters after characters that cannot be part of a
link, colons and dots that must stay as they are, and code spans; another test checks that the
comment is never first.

Checked against external renderers: generated inputs were rendered by GitHub (`gh api markdown` in
`gfm` and `markdown` mode) and by `pandoc -f gfm -t html`. The outputs before this change contain
links in all three; after it they contain none apart from `@name` mentions in `gfm` mode, and in
`markdown` mode the visible text equals the input.
