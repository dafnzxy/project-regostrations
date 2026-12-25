import { test } from "node:test";
import assert from "node:assert/strict";
import { grow, seats, reconcileCapacity } from "../src/lib/capacity.mjs";
import { plan } from "../src/lib/docs-import.ts";
const event = {quota: 3, vipQuota: 1, formSchema:"[]"};
test("reserve VIP seats when regular capacity grows", () => {
  assert.deepEqual(grow(event,3,0), {quota:4,vipQuota:1});
  assert.deepEqual(seats(event,2,0), {regular:0,vip:1});
});
test("VIP overflow never takes a regular seat", () => {
  assert.deepEqual(grow(event,0,3), {quota:5,vipQuota:3});
});
test("no shrinking and no growth with available capacity", () => {
  assert.deepEqual(grow(event,1,1),{quota:3,vipQuota:1});
});
test("import skips duplicate addresses, frees rejected seats and counts both tiers", () => {
  const rows=[["Nama","Email","VIP"],["User A","a@example.com",""],["User B","b@example.com",""],["User C","c@example.com","Ya"],["User D","d@example.com","Ya"]];
  const existing=[{email:"A@example.com",isVip:false,status:"REJECTED"},{email:"e@example.com",isVip:false,status:"APPROVED"}];
  const p=plan(rows,event,existing,false,true);
  assert.deepEqual(p.patch,{quota:4,vipQuota:2});
  assert.equal(p.rows.length,3);
  assert.deepEqual(plan(rows,{...event,...p.patch},existing.concat(p.rows),false,true).patch,{});
});

const start = { quota: 100, vipQuota: 10, autoCapacity: false, status: "OPEN" };
const untouched = { ...start, capacitySnapshot: start };
test("stale edit preserves increased seats, public policy and closed status", () => {
  const now = { ...start, quota: 103, vipQuota: 11, autoCapacity: true, status: "CLOSED" };
  assert.deepEqual(reconcileCapacity(now, untouched, { regular: 92, vip: 11 }).next, now);
});
test("opt-in repairs historical overflow without consuming VIP seats", () => {
  const result = reconcileCapacity(start, { ...untouched, autoCapacity: true }, { regular: 94, vip: 10 });
  assert.deepEqual(result.next, { ...start, quota: 104, autoCapacity: true });
});
test("conflicting edits ask for review instead of overwriting the latest quota", () => {
  const result = reconcileCapacity({ ...start, quota: 105 }, { ...untouched, vipQuota: 20 }, { regular: 20, vip: 1 });
  assert.ok(result.issue);
  assert.equal(result.next, undefined);
});
test("fixed capacity cannot be reduced below active regular or VIP counts", () => {
  const used = { regular: 90, vip: 10 };
  assert.ok(reconcileCapacity(start, { ...untouched, quota: 99 }, used).issue);
  assert.ok(reconcileCapacity(start, { ...untouched, vipQuota: 9 }, used).issue);
  assert.equal(reconcileCapacity(start, { ...untouched, quota: 110 }, used).next.quota, 110);
});
