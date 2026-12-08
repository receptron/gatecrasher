# Bare URLs and email addresses are not links in the Markdown reports

Issue: #12

## Cause

`escapeInline` escapes the characters that open Markdown constructs, but GFM also turns bare text
into links: `http://`, `https://` and `ftp://` followed by a domain, `www.` followed by a domain,
and email addresses. None of `:`, `.` or `@` was escaped, so a URL or address quoted in a finding,
an entry point or a policy note became a clickable link in every report.

## Fix

Decided on the issue: option 1, for every field. In `src/markdown.ts` the escaped set grows by the
delimiter each autolink needs: a `:` followed by `//`, the `.` after `www` (any case), and every
`@` (which also covers `mailto:` and `xmpp:`). A backslash before ASCII punctuation is removed by
the renderer, so the text reads as typed and nothing is linked. Code spans are never linked, so
their content is left as is.

Out of scope: renderers with fuzzy linking (markdown-it's `linkify` with `fuzzyLink`) also link bare
domains like `example.com`; GFM does not, and escaping every dot would make the raw Markdown hard to read.

## Test

`test/test_markdown_codespan.ts` adds URL, `www.`, `@`, colon, slash and dot pieces to the generated
input, and its decoder refuses any unescaped `@`, `://` or `www.` (stricter than GFM), so every
generated output must be free of autolinks and still read back as typed. Exact cases cover each
form, mixed case, `a_www.` (an intraword underscore does not stop a www link), explicit and angle
links, colons and dots that must stay as they are, and code spans. Checked against pandoc
(`pandoc -f gfm -t html`): over generated inputs the outputs before this change contain links and
the outputs after it contain none.
