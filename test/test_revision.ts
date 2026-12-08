import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeRevision } from "../src/revision.js";

test("ordinary revisions are accepted", () => {
  ["origin/main", "main", "HEAD~3", "a1b2c3d", "refs/heads/feat-x"].forEach((revision) =>
    assert.equal(isSafeRevision(revision), true, revision),
  );
});

test("empty revisions and anything git could read as an option are refused", () => {
  ["", "-", "--output=/tmp/x", "-p", "--no-index"].forEach((revision) =>
    assert.equal(isSafeRevision(revision), false, revision),
  );
});
