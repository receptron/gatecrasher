---
name: review
description: Review a pull request or the current branch for authorization regressions against .gatecrasher/ — maps the diff to the entry points and policy cells it touches, flags new entry points missing from the surface, flags policy changes that widen access, and judges each affected cell. Use when the user types /gatecrasher:review, or asks for a security / permission review of a PR.
argument-hint: "[PR number | base branch, default: origin/main]"
---

# /gatecrasher:review — what did this change do to who-can-do-what?

In this file, `gatecrasher <command>` means `node "${CLAUDE_PLUGIN_ROOT}/dist/gatecrasher.mjs" <command>`.
Write that full command every time: shell variables do not carry over between commands, and zsh does
not word-split `$VAR`.

## 1. Get the change

- PR number: `gh pr view <n> --json baseRefName,headRefName,title,body` and `gh pr diff <n>`; check
  the branch out or read files at the head revision.
- Otherwise the current branch against `origin/main` (or the base the user named). Run
  `git fetch` first so the base is current.

If `.gatecrasher/` does not exist, stop and suggest `/gatecrasher:init`.

## 2. Map it mechanically

Run `gatecrasher validate` on the head. If it fails, each error is a blocking finding — typically an entry
point added without rules for its cells; the PR must update `.gatecrasher/` — and `cells` will refuse
to run until it is fixed. Then run `gatecrasher cells --base <base> --json --fail-on-uncovered`.

- **Exit 2 / `uncoveredFiles`**: a changed file can define entry points but none is listed. Read
  it. If it adds or changes an entry point, that entry must be added to `surface.json` **in this
  PR** — report it as a blocking finding.
- **`entries` and `cells`**: the directly affected entry points and every role's cell for them.
  A `default-deny` decision is still judged: the diff must not open the door for that role.
- **`effects`**: indirect operations of the affected entries. Check what the caller now controls
  in the input that reaches them.

`cells` only sees files that *are* entry points. Widen it by hand: for every changed file that is
not an entry, find which entries import or call it (shared auth helpers, rule functions,
middleware, query builders, serializers) and add their cells. A change to a shared auth helper
affects every entry that uses it — say so explicitly.

## 3. Policy changes

If the diff touches `.gatecrasher/policy.json`, list every cell whose decision changed. Any change
that **widens** access (deny → allow / conditional, a condition loosened — including the text of a
named condition in `conditions`, a role's default removed, an operation re-marked `indirect`, an
entry marked `inert` or `disabled`, a new role allowed) needs
an explicit human sign-off; report it as a blocking finding until the PR description explains it.
If `model.json` gains a sensitive field, check that responses and rules hide it.

## 4. Judge each affected cell

For each cell, read the new code path and answer: does the code still enforce the policy decision
exactly? Use the pattern table in `${CLAUDE_PLUGIN_ROOT}/skills/audit/SKILL.md` §2. Compare with
the base revision when the change is subtle: what check existed before and is it still on every
path?

Refute every blocking finding once before reporting it (see the audit skill, §4).

## 5. Report

Write `.gatecrasher/findings/<YYYY-MM-DD>-pr-<n>.json` (scope `PR #<n>` or the branch name) and
render it with `gatecrasher report`. In the reply, lead with **blocking / not blocking**, then findings by
severity, then the list of cells reviewed — the reviewer must be able to see what was and was not
covered.

Post to the PR (`gh pr review` or `gh pr comment`) **only when the user asked for it**.
