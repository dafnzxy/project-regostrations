import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "../src/lib/docs-import.ts";

test("Excel: keep first valid row, skip event duplicates, preserve VIP and phone", () => {
  const event = { quota: 1, vipQuota: 0, formSchema: "[]" };
  const existing = [{ email: " OLD@example.org ", isVip: false, status: "APPROVED" }];
  const data = [
    [], [], [], ["Nama Lengkap", "Alamat Email", "No. WhatsApp / HP", "VIP"],
    ["Old", "old@example.org", "", "Ya"],
    ["A", "new@example.org", "", ""],
    ["New", "NEW@example.org", "08123456789", "Ya"],
    ["Dup", "new@example.org", "", ""],
  ];
  const result = plan(data, event, existing, false, true);
  assert.deepEqual(result.rows.map(x=>[x.name,x.email,x.phone,x.isVip]), [["New","new@example.org","08123456789",true]]);
  assert.deepEqual(result.patch, {quota:2,vipQuota:1});
  assert.equal(result.warnings.length, 3);
  assert.equal(plan(data, {...event,...result.patch}, [...existing,...result.rows], false, true).rows.length, 0);
  assert.equal(plan(data, event, [], false, true).rows.length, 2);
});
