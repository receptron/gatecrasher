# Gatecrasher

**Define who can do what, then prove your app enforces it.**

Gatecrasher crashes your app's gates before attackers do. It is a Claude Code plugin and a
small typed CLI that writes down your application's **own authorization model** — who should be
able to read, list, create, update or delete what — and then checks every entry point and every
pull request against it.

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

The documents are reviewed and committed like code. From then on, a PR that adds an entry point
without listing it, or widens a cell without saying so, is caught mechanically.

## The CLI

The skills judge; the CLI is deterministic and gives the same answer every time.

```
gatecrasher validate [--dir .gatecrasher] [--json] [--strict]
                                                        schema + cross-reference checks, coverage gaps
gatecrasher matrix   [--dir .gatecrasher]               the policy as a table
gatecrasher cells    [--base origin/main | --files a,b] [--json] [--fail-on-uncovered]
                                                        changed files → entry points → cells
gatecrasher report   <findings.json>                    findings as Markdown
gatecrasher schema   <model|surface|policy|findings>    JSON Schema for each document
```

`validate` exits `1` on any error — including a cell that an entry point performs but the policy
does not decide. `undecided` cells are warnings; `--strict` makes them fail too, for a CI gate once
every cell has been settled. `cells` refuses changed paths outside the repository rather than
silently matching nothing.

`cells --fail-on-uncovered` exits `2` when a changed file matches `surface.include` but no entry
point lists it — a new door nobody has mapped.

Try it on the bundled example:

```
node dist/gatecrasher.mjs matrix --dir examples/shop/.gatecrasher
node dist/gatecrasher.mjs cells  --dir examples/shop/.gatecrasher --files src/routes/orders.ts,src/routes/refunds.ts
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
