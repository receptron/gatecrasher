# Document format v1 revision

Issue: #3

Dogfooding `/gatecrasher:init` on a real Firebase app produced valid documents, but the format
forced awkward representations. The format is not published yet, so `version` stays `1` and the
documents are revised in place.

## Decisions

### Default deny per role (chosen over per-entry callers)

`policy.defaults: [{ role, decision: "deny", rationale }]`. A role with a default needs no rule for
the cells it is denied; any cell not listed is `deny`. Only `deny` can be a default, so a gap fails
closed. The matrix still shows every cell (`deny*` for a defaulted one), and the audit checks
defaulted cells like any other: a default deny is a claim that the role cannot reach the operation,
not a reason to skip it.

Per-entry `callers` was rejected: it would hide exactly the bug we look for — a role that is not
supposed to reach an entry but does.

### Roles

`kind: "user" | "service"` (default `user`; `service` = a signed external caller or a device key)
and optional `notes` for evidence. Platform code (triggers, schedulers) is not a role.

### Direct and indirect operations

`operation.indirect: true` (+ optional `via`) marks an effect that server code performs as a
consequence of the call — an admin-SDK counter update, a trigger's write. Cells are required only
for **direct** operations of caller-facing entries; operations of `trigger` and `schedule` entries
are always indirect. `cells` reports indirect operations as `effects`, so a review still sees them,
and the audit checks what the caller controls in their input.

### Entries

- `locations: [{ file, line? }]`, at least one, the first primary. `cells` matches any of them.
- `status: "active" | "inert" | "disabled"` (default `active`). Only a non-active entry may have no
  operations.

### Policy

- `conditions: [{ id, text }]`; a conditional rule gives `condition` (text) **or** `conditionRef`.
- Rules gain `evidence: [{ file, line?, says }]`, `recommendation`, and `question` (an id shared by
  cells that one human answer settles).

## CLI

- `validate`: missing direct cells are errors unless the role has a default deny; unknown default
  roles, duplicate defaults, unknown or unused condition refs, `conditional` without either form,
  active entries without operations.
- `matrix [--entity <id>] [--role <id>]`, legend with explicit `deny` / `deny*`.
- `questions`: the undecided cells as one Markdown batch, grouped by `question` (or by entity),
  with rationale, evidence, and recommendation.
- `cells`: matches every location; returns `effects` for indirect operations.

## Skills

- `init`: evidence ranking (agreement across doors; docs, prior security reviews and threat models;
  UI; a single door is not enough on its own), defaults for roles that reach few cells, `service`
  roles, indirect operations, inert entries, multiple locations, named conditions, `question` ids,
  a shared vocabulary of entity ids and actions before fanning out to subagents, splitting an entity
  when its parts get different decisions, and `gatecrasher questions` for the batch.
- `audit` / `review`: check defaulted cells and indirect effects.

## Not in scope

An import-graph pass for `cells`, `probe`, the GitHub Action, npm publish.
