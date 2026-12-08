# Extra positional arguments are refused, and `--files a b c` takes every path

Issue: #5

## Cause

`--files` is declared with `multiple: true`, and `parseArgs` adds a value only when the flag is
repeated. In `cells --files a b c`, `b` and `c` became positionals, and `cells` ignored its
positionals. The usage text `--files <path> ...` reads as a list, so the natural invocation lost
paths without a word. Every other command ignored extra positionals the same way
(`validate extra junk`).

## Fix

Each command declares what it does with positionals (`src/node/positionals.ts`):

- `validate`, `matrix`, `questions`: none.
- `report`, `schema`: one.
- `cells`: once `--files` is given, every positional is a path too, appended after the `--files`
  values. Without `--files`, none.

Anything beyond that is a usage error (exit 64) that names the arguments it did not expect, checked
in `main` before the command runs. The rule sits next to each command in `COMMANDS`, so a new command
cannot be added without saying what it accepts.

Out of scope: options a command does not use (`validate --files x`, `--base` beside `--files`) are
still accepted and ignored, as before; checking them per command is a separate change. An empty path
(`--files ""`) still counts as no file, as before.

`cells a b` without `--files` stays an error rather than becoming paths: without the flag it would
silently fall back to `--base`, and the two ways of naming files should not depend on argument order.
A path that starts with `-` is written `--files=-odd.ts`, which `parseArgs` already accepts.

The command lookup now checks own properties: `gatecrasher constructor` used to find
`Object.prototype.constructor`, run it, and crash on the non-numeric exit code. The dispatch line
was being rewritten for the rule above, so the lookup is fixed in the same place.

## Test

`test/test_positionals.ts` covers the rule in both directions: none, one and the `cells` rule, with
empty, missing and extra arguments. `test/test_cli.ts` checks that `cells --files a b` takes both
paths, that `cells a` and `validate extra` exit 64 naming the extra argument, and that `report a b`
and `schema model extra` are refused, and that prototype names (`constructor`, `__proto__`) are
unknown commands. Run against the previous `cli.ts`, all three new CLI tests fail.
