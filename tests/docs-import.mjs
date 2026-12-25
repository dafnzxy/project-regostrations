import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, plan, documentId } from "../src/lib/docs-import.ts";
const event = {
  title: "Lama",
  startsAt: new Date("2026-11-01T06:00Z"),
  endsAt: null,
  quota: 3,
  vipQuota: 1,
  formSchema:
    '[{"id":"a","type":"text","label":"Nama Perusahaan","required":true}]',
};
const lines = extract(
  "<html><body><p>Judul: Forum &amp; Diskusi</p><p>Tanggal: Rabu, 23 Desember 2026</p><p>Waktu: 11.30–16.00 WIB</p><table><tr><td>Nama</td><td>Email</td><td>Nama Perusahaan</td><td>VIP</td></tr><tr><td><p>Andi</p></td><td>ANDI@example.org</td><td>PT ABC</td><td></td></tr></table></body></html>",
);
test("link", () => {
  assert.equal(
    documentId(
      "https://docs.google.com/document/d/123456789ABCDEF/edit?usp=sharing",
    ),
    "123456789ABCDEF",
  );
  for (const v of [
    "https://example.com",
    "https://docs.google.com.evil.org/document/d/123456789ABCDEF",
    "https://docs.google.com/spreadsheets/d/123456789ABCDEF",
  ])
    assert.throws(() => documentId(v));
});
test("details and tables in WIB", () => {
  const p = plan(lines, event, [], true, true);
  assert.equal(p.patch.title, "Forum & Diskusi");
  assert.equal(p.patch.startsAt.toISOString(), "2026-12-23T04:30:00.000Z");
  assert.equal(p.patch.endsAt.toISOString(), "2026-12-23T09:00:00.000Z");
  assert.equal(p.rows[0].email, "andi@example.org");
  assert.equal(p.rows[0].answers, '{"a":"PT ABC"}');
  assert.deepEqual(plan(lines, event, [], false, true).patch, {});
  assert.equal(plan(lines, event, [], true, false).rows.length, 0);
});
test("expand for overflow, skip invalid and duplicate; preserve VIP space", () => {
  const p = plan(
    [
      ...lines,
      lines[4],
      ["Bob", "b@example.org", "ABC", ""],
      ["Cat", "c@example.org", "ABC", "Ya"],
      ["Dan", "d@example.org", "", ""],
      ["Foo", "invalid", "PT", ""],
      ["Joe", "j@example.org", "PT", ""],
    ],
    event,
    [{ email: "Andi@example.org", isVip: false }],
    true,
    true,
  );
  assert.deepEqual(
    p.rows.map((r) => r.name),
    ["Bob", "Cat", "Joe"],
  );
  assert.equal(p.warnings.length, 4);
  assert.equal(p.patch.quota, 4);
  assert.equal(p.patch.vipQuota, undefined);
});
test("bad schedules and ambiguous columns", () => {
  for (const v of [
    "Tanggal: 31/02/2027",
    "Waktu: 19:00-18:00",
    "Waktu: 17.00 WITA",
  ])
    assert.throws(() => plan([[v]], event, [], true, false));
  assert.throws(() =>
    plan([["Nama", "Email", "Email"]], event, [], false, true),
  );
});
