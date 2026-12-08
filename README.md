# Gatecrasher

English | [日本語](README.ja.md)

**Define who can do what, then prove your app enforces it.**

Gatecrasher crashes your app's gates before attackers do. It is a Claude Code plugin and a
small typed CLI that writes down your application's **own authorization model** — who should be
able to read, list, create, update or delete what — and then checks every entry point and every
pull request against it.

## Why

The bugs that hurt real applications most are often not clever exploits. They are code that is
correct line by line and still lets the wrong person read or change the wrong data: an endpoint
that loads an order by id and never asks whose it is, a list query that forgets the tenant, an
update that accepts the owner field from the request body, a screen that hides a button the API
still honours, two permitted operations that together grant a forbidden one. Each line passes
review. The application is still broken.

We went looking for a tool that would audit this — the data model, authentication and
authorization, API permissions and how they combine, across backend and frontend — and then keep
reviewing it correctly on every pull request. We found good pieces: diff-level AI security
reviews, OWASP and STRIDE checklists, AI-assisted static analysis, dynamic authorization testers.
None of them knew the one thing that decides these bugs: **what this particular app intends**. A
reviewer cannot say "a customer can read another customer's order" is wrong unless something tells
it that customers should not. So we built that something.

The shift is to treat authorization intent as a first-class artifact. Gatecrasher reads an existing
system — its models, every route, callable function, security rule, trigger and page — and writes
down who should be able to do what, asking a human wherever the code alone cannot say. From then
on, the audit, every PR review, and every "is this feature safe?" question are answered against
that written intent, not against a reviewer's guess.

### The world we are aiming for

- **Every application carries its own access policy in the repository**, reviewed like code,
  readable by people and checkable by machines — not scattered across middleware, rules and
  tribal knowledge.
- **A new door cannot open silently.** An entry point that is not mapped, or a permission that
  widens without a stated reason, fails review mechanically.
- **Questions of intent go to people; everything else is checked.** The tool never quietly turns
  today's behaviour into tomorrow's policy.
- **Claims are proved, not argued.** The long-term goal is that a finding comes with a request that
  succeeds when the policy says it must not — the same proof an attacker would have.

This matters more as AI writes more of the code. Generated code compiles, passes tests and looks
reasonable in review, and enforcing the _wrong_ policy is exactly the mistake it makes without
anyone noticing. The faster code is written, the more the intent has to be written down somewhere
a machine can hold the code to it.

## What it is

Generic AI security reviews find generic patterns. They cannot tell you that a customer can read
another customer's order, because nothing tells them the customer _shouldn't_. Broken access
control — IDOR / BOLA, unfiltered list endpoints, mass assignment, data hidden only in the UI,
escalation by chaining two allowed operations — is only visible against the app's intended policy.
Gatecrasher makes that policy a file in your repo.

## How it works

```
/gatecrasher:init         read the app, write .gatecrasher/, ask you about every undecided cell
/gatecrasher:audit        check every entry point against the policy → findings + report
/gatecrasher:review       for a PR: which entry points and policy cells did this change touch?
/gatecrasher:investigate  "can a shop owner see another shop's orders?" → scenarios, proof, fix
```

`init` writes three documents into the target repository:

| File                        | Holds                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `.gatecrasher/model.json`   | Roles and how the code recognises them; entities, ownership, tenancy, sensitive fields                                                |
| `.gatecrasher/surface.json` | Every entry point — routes, callable functions, security rules, triggers, jobs — what it checks and which entity × action it performs |
| `.gatecrasher/policy.json`  | role × entity × action → `allow` / `deny` / `conditional` (with the condition) / `undecided`                                          |

A **cell** is one role × entity × action. The policy records **intent**; when the only evidence for
a cell is the very check being audited, `init` leaves it `undecided` and asks you, so the documents
never silently bless an existing bug.

A role that reaches only a few cells, such as `anonymous`, can be given a **default deny**: every
cell not listed for it is `deny` (shown as `deny*` in the matrix), and the audit still checks those
cells. Only `deny` can be a default, so a gap fails closed. Effects that server code performs as a
consequence of a call — a trigger's write, an admin-SDK counter — are marked **indirect**; they need
no cell, and a review lists them separately as effects to check.

The documents are reviewed and committed like code. From then on, a PR that adds an entry point
without listing it, or widens a cell without saying so, is caught mechanically.

## The CLI

The skills judge; the CLI is deterministic and gives the same answer every time.

```
gatecrasher validate [--dir .gatecrasher] [--json] [--strict]
                                                        schema + cross-reference checks, coverage gaps
gatecrasher matrix   [--dir .gatecrasher] [--entity <id>] [--role <id>]
                                                        the policy as a table
gatecrasher questions [--dir .gatecrasher]              the undecided cells, as one batch for a human
gatecrasher cells    [--base origin/main | --files <path> ...] [--json] [--fail-on-uncovered]
                                                        changed files → entry points → cells
gatecrasher report   <findings.json>                    findings as Markdown
gatecrasher schema   <model|surface|policy|findings>    JSON Schema for each document (shape only)
```

`validate` exits `1` on any error — including a cell that an entry point performs directly but the
policy does not decide and the role has no default for. `undecided` cells are warnings; `--strict` makes them fail too, for a CI gate once
every cell has been settled. `cells` refuses changed paths outside the repository rather than
silently matching nothing.

`cells --files` reads every path that follows it (`--files a.ts b.ts`), so the output of
`git diff --name-only` can be passed as it is; write a path that starts with `-` as `--files=<path>`.
An argument or option a command does not take is a usage error (exit `64`) rather than being ignored —
`matrix --json` included, since `matrix` prints only Markdown — and so are `--base` with `--files`, and
an option given without its value.

`schema` describes shapes only; rules that span fields or documents are checked by `validate`, so a
document the JSON Schema accepts can still fail `validate`.

`cells --fail-on-uncovered` exits `2` when a changed file matches `surface.include` but no entry
point lists it — a new door nobody has mapped.

Try it on the bundled example:

```
node dist/gatecrasher.mjs matrix --dir examples/shop/.gatecrasher
node dist/gatecrasher.mjs questions --dir examples/shop/.gatecrasher
node dist/gatecrasher.mjs cells  --dir examples/shop/.gatecrasher --files src/routes/orders.ts src/routes/refunds.ts
```

## Install

As a Claude Code plugin:

```
/plugin marketplace add receptron/gatecrasher
/plugin install gatecrasher@gatecrasher
```

The plugin runs the CLI from the committed bundle `dist/gatecrasher.mjs` (Node 24+), so no install
step is needed. The npm package is not published yet.

## Status

Phase 1: the documents, the CLI, and the four skills. Next: `probe` — boot the app and exercise
every cell with a real user of each role, so a finding is proved by a response rather than by
reading code — and a GitHub Action for PR review.

## Development

```
yarn install
yarn format && yarn lint && yarn typecheck && yarn build && yarn test
yarn bundle   # regenerate dist/gatecrasher.mjs; CI fails if it is stale
```

## License

MIT
