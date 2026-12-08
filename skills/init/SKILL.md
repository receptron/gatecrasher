---
name: init
description: Map an existing app's authorization model into .gatecrasher/ — the data model (roles, entities, ownership, tenancy, sensitive fields), the attack surface (every entry point and what it does), and the policy (role × entity × action → allow / deny / conditional / undecided). Use when the user types /gatecrasher:init, asks to "set up Gatecrasher", or before the first audit or review of a repository that has no .gatecrasher/ directory.
argument-hint: "[path to the app, default: current repository]"
---

# /gatecrasher:init — write down who should be able to do what

Everything else in Gatecrasher judges code against the three documents this skill writes. A
document that silently copies what the code does today blesses every bug in it, so the rule of
this skill is: **the policy records intent, and intent the code alone cannot prove stays
`undecided` until a human settles it.**

In this file, `gatecrasher <command>` means `node "${CLAUDE_PLUGIN_ROOT}/dist/gatecrasher.mjs" <command>`.
Write that full command every time: shell variables do not carry over between commands, and zsh does
not word-split `$VAR`.

## 1. Learn the stack

Read the README, package manifests, framework config, and deploy config. Name, in one line each:
the backend framework(s), the data stores, the auth provider, how a role reaches the code (session
field, token claim, database lookup), and the frontend. Note every **second door to the same
data** — e.g. Firestore / Supabase security rules *and* server functions using an admin SDK that
bypasses those rules; a REST API *and* a GraphQL API; a public bucket *and* a signed-URL endpoint.
Authorization bugs live in the gap between doors.

## 2. Roles

Find every way the code distinguishes callers: claims, role columns, membership tables, API keys,
service accounts, webhooks signed by a third party, "anonymous". Include roles that exist only as
a combination (a sub-account acting for a parent). For each, record `identifiedBy` exactly as the
code checks it, with the file reference in `notes`.

Mark a signed external caller or a device holding a key as `kind: "service"`. Platform code —
triggers, schedulers, the admin SDK acting on its own — is **not** a role; it appears as the
entries that run it.

## 3. Entities

List each kind of record that some role must not freely read or write: tables, collections and
sub-collections, buckets, queues. For each, find the **ownership** field and the **tenancy**
boundary, and list **sensitive fields** (personal data, secrets, prices or margins, internal
flags, anything whose exposure or modification matters). Group trivial lookup data instead of
listing it. Split an entity when its parts get different decisions — a public profile and a
private settings sub-document are two entities, not one with a condition on every cell.

## 4. Surface — every entry point

Enumerate exhaustively, by searching rather than by reading what seems relevant. At minimum:

- HTTP routes and handlers, server actions, RPC / callable functions, GraphQL resolvers, tRPC
  procedures, WebSocket handlers
- Database and storage security rules (each `match` block that grants something is an entry)
- Triggers (on-write, on-create), queues, schedulers, webhooks, CLI / admin scripts that run in
  production
- Frontend pages that read data directly from a client SDK

For each entry, record:

- `locations` — every file that implements it, repo-relative with a line, the primary first. A
  route whose check lives in a service file lists both, so a change to either reaches it.
- `auth` — what the code **actually checks**, in plain words. "requires sign-in; does not check
  ownership" is a valid and important answer.
- `operations` — the entity × action pairs it performs. Mark an effect that server code performs
  as a consequence of the call, not by the caller's own permission, `indirect: true` with `via`
  (an admin SDK bumping a counter, a write that fires a trigger). Operations of `trigger` and
  `schedule` entries are always indirect. Only direct operations need policy cells; indirect ones
  are still audited, through what the caller controls in the input.
- `status` — `inert` for code that exists but does nothing reachable (an empty handler, a rule
  that grants nothing), `disabled` for an entry switched off (commented-out route, feature flag
  off). Only an active entry must perform an operation.

Set `include` (required, forward-slash globs) to cover every file able to define an entry point, so
a review can flag new ones.

For large surfaces use subagents in parallel (one per directory or per entity group). **First fix
the shared vocabulary** — the entity ids, the action list and the role ids — and give it to every
subagent with the schema from `gatecrasher schema surface`; otherwise each invents its own names and
the merge costs more than the fan-out saved. Tell them to return entries only, with evidence.

## 5. Policy — intent, not behaviour

Pick a small action vocabulary (`read`, `list`, `create`, `update`, `delete`, plus domain verbs
like `refund` or `invite` where they carry distinct risk). For each cell an entry point performs
directly:

- **allow / deny** only when intent is evident from something other than the access check itself.
  Rank the evidence: agreement across every door to the same data; product docs, prior security
  reviews and threat models; UI that offers or withholds the action; naming, tests and comments.
  A single door agreeing with itself is not enough on its own
- **conditional** when access depends on ownership, tenancy, state, or fields — write the
  condition precisely (`only orders where customer_id == caller`; `price is not writable`). When
  several rules share one condition, name it once in `conditions` and point at it with
  `conditionRef`
- **undecided** whenever the only evidence is the check under audit, or two doors disagree. Put
  the evidence for each side in `rationale` and `evidence` (file, line, what it says), and your
  recommended answer in `recommendation`. Give cells that one human answer settles the same
  `question` id

A role that reaches only a few cells — `anonymous`, a webhook — gets a `defaults` entry
(`{ role, decision: "deny", rationale }`) and rules only for what it may do. Only `deny` can be a
default, so a cell nobody wrote fails closed. The matrix shows such cells as `deny*`, and the audit
checks them like any other: a default deny claims the role cannot reach the operation.

Record `evidence` on decided rules too when the reason is not obvious.

## 6. Validate, render, ask

1. Write `.gatecrasher/model.json`, `surface.json`, `policy.json`. Get the exact shapes from
   `gatecrasher schema model|surface|policy` — shapes only; `validate` is the authority.
2. Run `gatecrasher validate` until there are no errors. An error saying a cell has no rule means step 5
   is not done; the remaining warnings are the undecided cells.
3. Run `gatecrasher matrix` and show it.
4. Run `gatecrasher questions` and ask the human about **every** undecided cell **in one batch** —
   that output, grouped by `question` id (or entity), with the evidence and your recommendation.
   Record the answers, re-run `validate`, and leave a cell `undecided` only if the human chose to
   defer it.

## 7. Hand over

Tell the user: the counts (roles, entities, entries, cells by decision), the doors that disagree,
anything that already looks wrong (do not audit yet — list it as "seen while mapping"), and that
`.gatecrasher/` should be committed and reviewed like code. Suggest `/gatecrasher:audit` next.
