// Run: node --test lib/team.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { branchIdOf, teamOf } from "./team.ts";

test("a leader's team is the other users of their branch only", () => {
  const users = [
    { id: "a", branchId: "br-delhi-01" },
    { id: "b", branchId: "br-delhi-01" },
    { id: "c", branchId: "br-kolkata-01" },
    { id: "d", name: "Old Account" },
    { id: "e", email: "mouparna@x.test" },
  ];
  assert.deepEqual(teamOf(users[0], users).map((u) => u.id), ["b", "d"]);
  assert.deepEqual(teamOf(users[2], users).map((u) => u.id), ["e"]);
  assert.equal(branchIdOf(users[4]), "br-kolkata-01");
});
