---
name: audit
description: Audit every entry point of an app against its .gatecrasher/ policy — missing ownership checks (IDOR / BOLA), unfiltered lists, mass assignment, sensitive fields leaked in responses, data hidden only in the UI, client-trusted values, and privilege escalation by chaining operations or triggers. Writes findings.json and a report. Use when the user types /gatecrasher:audit or asks for a full authorization / access-control audit. Requires /gatecrasher:init first.
argument-hint: "[entity or entry id to limit the scope]"
---

# /gatecrasher:audit — compare what the code allows with what the policy says

In this file, `gatecrasher <command>` means `node "${CLAUDE_PLUGIN_ROOT}/dist/gatecrasher.mjs" <command>`.
Write that full command every time: shell variables do not carry over between commands, and zsh does
not word-split `$VAR`.

This skill **does not fix anything**. It produces findings a human can check, each with evidence
and a concrete path to exploit it. Fixing is `/gatecrasher:investigate`.

## 0. Preconditions

Run `gatecrasher validate`. If `.gatecrasher/` is missing or has errors, stop and suggest
`/gatecrasher:init`. Run `gatecrasher matrix` and keep it in view. Check that the surface is current: list
files matching `surface.include` and flag any that no entry references (they may be new doors).

## 1. Judge every cell an entry point performs

For each entry, for each operation, for each role, trace **what the code actually lets that role
do**, then compare with the policy cell:

- Follow the request from the entry to the data access. Note every check on the way and every
  value taken from the caller.
- A check is only real if it runs on every path (early returns, error branches, alternate
  handlers) and compares against server-side truth, not a value the caller sent.
- For conditional cells, the condition is the test: is it enforced exactly, or a weaker version
  (tenant checked but not owner; owner checked on read but not on update)?
- Cells shown as `deny*` are denied by the role's default. Check them like any other: the default
  claims the role cannot reach the operation at all, and a door that lets it through is a finding.
- For each **indirect** operation (`indirect: true`, and every operation of a trigger or schedule
  entry), ask what the caller controls: which input fields reach the write, and whether a caller
  can make server code do on their behalf what their own cell forbids.
- Entries marked `inert` or `disabled`: confirm they really are unreachable.

## 2. The patterns to hunt for

| Pattern | What to look for |
|---|---|
| Object-level (IDOR / BOLA) | Loaded by an id from the request with no ownership / tenancy check |
| List filtering | Queries that return other users' or tenants' rows; filters applied after pagination or only in the UI |
| Mass assignment | Update / create accepts the whole body; caller can set owner, role, price, status, tenant |
| Field exposure | Responses or client-readable documents include `sensitiveFields` the role should not see |
| UI-only hiding | A button is hidden but the endpoint or rule allows the action |
| Client-trusted values | uid, role, price, amount, tenant, or "isAdmin" taken from the request |
| Second door | Rules deny, but a server function with an admin SDK does the same thing without the check, or the reverse |
| Chained escalation | Two allowed operations that combine into a forbidden one (create an invite to self, then accept; write a field a trigger trusts) |
| Triggers and jobs | A write an untrusted role may make causes privileged code to act on its contents |
| Auth edge cases | Anonymous / unverified accounts treated as signed-in; stale claims; sub-account acting outside its parent's scope |

## 3. Scale with subagents

For more than ~20 entries, split by entity or directory and run subagents in parallel. Give each
the three documents, its slice of entries, the table above, and the `findings` schema
(`gatecrasher schema findings`). Ask for findings with evidence only — no fixes.

## 4. Refute before reporting

For every `critical` or `high` finding, run a second, independent pass whose job is to **disprove**
it: find the check that the first pass missed, the middleware that runs earlier, the rule that
blocks the path. Keep the finding only if the refutation fails, and say what was checked. If the
`codex` CLI is available, use it for this pass to get a reader not anchored on yours.

## 5. Write the result

- `.gatecrasher/findings/<YYYY-MM-DD>-audit.json` (scope `full audit` or the limited scope), valid
  against `gatecrasher schema findings`
- `gatecrasher report <that file> > .gatecrasher/findings/<YYYY-MM-DD>-audit.md`

Severity: **critical** — any user can read or change other users' sensitive data or act as
another role; **high** — the same, limited to a tenant or needing an uncommon role; **medium** —
over-exposure of non-sensitive data or a check that is only weakened; **low / info** — hardening.

Also report **policy gaps** found along the way (cells the code performs that the policy does not
cover, undecided cells that now have evidence) as `info` findings, and tell the user to update
`policy.json` rather than doing it yourself.

Finish with the counts by severity and the top findings in plain language.
