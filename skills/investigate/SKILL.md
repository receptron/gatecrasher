---
name: investigate
description: Deep-dive one feature the user is worried about ("can a customer see another shop's orders?", "check the refund flow") against .gatecrasher/ — map it to entry points and cells, build concrete attack scenarios per role, confirm or refute each, and, when asked, fix the code with tests derived from the policy. Use when the user types /gatecrasher:investigate or asks whether a specific feature leaks data or can be abused.
argument-hint: "\"<feature or question>\" [--fix]"
---

# /gatecrasher:investigate — follow one feature all the way down

In this file, `gatecrasher <command>` means `node "${CLAUDE_PLUGIN_ROOT}/dist/gatecrasher.mjs" <command>`.
Write that full command every time: shell variables do not carry over between commands, and zsh does
not word-split `$VAR`.

## 1. Pin the question

Restate the user's worry as cells: which roles, which entities, which actions. Find the entries in
`surface.json` that implement the feature; if the feature has entries that are not listed, add them
to your working notes and report the surface gap at the end. If `.gatecrasher/` does not exist,
offer to run `/gatecrasher:init` first, or proceed with a temporary map of just this feature.

## 2. Build attack scenarios

For each role that the policy denies or restricts, write the concrete sequence an attacker in that
role would try: the requests, the ids or fields they would change, the order of operations, the
second door they would use. Include chained scenarios across entries and triggers.

## 3. Confirm or refute each scenario

Prefer evidence that executes: an existing test, a new failing test, a request against a local
emulator or dev server. When running is not possible, trace the code path line by line and say
that the result is from reading, not running. Each scenario ends as **exploitable**, **blocked by
<the check, file:line>**, or **unknown, because <what could not be checked>**.

## 4. Fix (only with `--fix` or the user's go-ahead)

1. Write the test first, derived from the policy cell, in **both directions**: the role the policy
   allows still succeeds; the role it denies fails. Run it and see it fail for the right reason.
2. Put the rule in one place (a pure function or a single rule helper) and route every door to the
   same data through it, rather than patching only the reported entry.
3. Run the test, the project's suite, lint, and type check.
4. If the fix shows the policy itself was wrong, do not edit `policy.json` silently — present the
   change and let the human decide.

## 5. Report

Write `.gatecrasher/findings/<YYYY-MM-DD>-<slug>.json` (scope `feature: <name>`) and render it with
`gatecrasher report`. Reply with the answer to the user's question first, then each scenario's outcome,
then what was fixed and verified, and what remains unknown.
