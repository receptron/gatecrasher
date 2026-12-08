# Options a command does not take are usage errors

Issue: #10

## Cause

`parseCli` reads every command's options with one `parseArgs`, and nothing says which command uses
which. An option a command does not read is dropped without a word, so `matrix --json` prints Markdown
to a caller expecting JSON, and `cells --base x --files y` silently uses only `--files`. `--dir` and
`--base` had defaults inside `parseArgs`, so "given" and "defaulted" could not be told apart. Errors
from `parseArgs` itself (an unknown option, a missing value) escaped as exit `1`.

## Fix

Decided on the issue: option 1, everything an error (exit `64`).

- Each entry in `COMMANDS` lists the options the command takes, beside its positional rule.
- `parseArgs` has no defaults, so the keys it returns are exactly the options given; the defaults are
  applied afterwards.
- `optionProblem` in `src/node/options.ts` (pure) names every given option the command does not take,
  in the order given, and otherwise refuses `--base` with `--files`.
- A `parseArgs` error is recognised by its `ERR_PARSE_ARGS_*` code and becomes a usage error.
- `--help` / `-h` is still taken by every command and wins over everything else.
- `matrix` gets no `--json`; asking for it is an error.

Order of checks: parse, help, command name, options, positionals.

## Test

`test/test_options.ts` covers the pure rules both ways: taken options in any order, untaken ones named
in order, the conflict in either order, the untaken check before the conflict, which names count as
options, and which errors count as `parseArgs` errors. `test/test_cli.ts` tries every option against
every command that does not take it, every command with all the options it does take, the examples
from the issue, `parseArgs` refusals, and help with an untaken option. Breaking any rule (a command
losing or gaining an option, the conflict, the catch, a default put back into `parseArgs`) makes them fail.
