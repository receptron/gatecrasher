# Phase 1: authorization model documents, CLI, and four skills

Issue: #1

## Idea

Every broken-access-control bug is a disagreement between what the code does and what the app
*should* allow. Generic reviewers cannot see the second half. Gatecrasher writes it down first, as
three documents in the target repo, and then judges the code against them.

```
.gatecrasher/
  model.json    roles, entities, ownership, tenancy, sensitive fields
  surface.json  every entry point and the operations (entity × action) it performs
  policy.json   role × entity × action → allow | deny | conditional | undecided
  findings/     audit and review results (findings.json + rendered report)
```

A **cell** is one (role, entity, action) triple. The policy is the set of cells a human has
signed off; `undecided` marks the ones nobody has decided yet, so the gap is visible instead of
silently treated as allow.

## Split: deterministic CLI vs LLM skills

| Part | Does | Why it lives there |
|---|---|---|
| Schemas (zod) | Define the three documents and findings | One source for types, validation, and JSON Schema handed to the LLM |
| `validate` | Schema + cross-reference checks, coverage gaps | Must give the same answer every time |
| `matrix` | Render the policy as a table per entity | Humans review the policy by reading this |
| `cells` | Changed files → entry points → cells; changed files that look like entry points but are not in the surface | The PR review must not depend on the LLM noticing a new endpoint |
| `report` | Render findings | Stable output format |
| `schema` | Print JSON Schema | So the skills write valid documents |
| `/gatecrasher:init` | Read the app, write the documents, ask the human about undecided cells | Needs judgment |
| `/gatecrasher:audit` | Check every entry point against its cells | Needs judgment, bounded by the documents |
| `/gatecrasher:review` | Review a PR: run `cells`, judge each affected cell, demand document updates | Same |
| `/gatecrasher:investigate` | Deep-dive one feature, fix with tests | Same |

Pure functions (schemas, validation, matrix, cells, report) are exported for the browser as well;
file and git access stay in `src/node/`.

## Distribution

The CLI is bundled into one dependency-free file, `dist/gatecrasher.mjs`, and committed, so the
plugin skills can run `node "${CLAUDE_PLUGIN_ROOT}/dist/gatecrasher.mjs"` without an install step.
CI fails if the committed bundle is stale. npm publishing comes later.

## First subject

A Firebase app: Firestore security rules, callable Cloud Functions, a Vue frontend, and roles
carried in custom claims (super admin, operator, restaurant owner, sub-accounts, group
sub-accounts, phone / LINE customers, anonymous). Dogfooding `init` on it is how phase 1 is
judged.

## Out of scope

`probe` (dynamic proof with real users per role), a GitHub Action wrapper, npm publish.
