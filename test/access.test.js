const { test, before, after } = require("node:test");
const assert = require("node:assert");
const { start, stop, call } = require("./helpers");

before(start);
after(stop);

const listStudents = (caller_id, role, args = {}) =>
  call("list_students", caller_id, role, args);
const ids = (res) => res.data.students.map((s) => s.student_id);

test("parent sees only their own children, with no phone numbers", async () => {
  const res = await listStudents("P004", "parent");
  assert.deepStrictEqual(ids(res), ["ST005", "ST006"]);
  assert.ok(!JSON.stringify(res).includes("+91"));
});

test("a parent ID claiming to be a coach is refused", async () => {
  const res = await listStudents("P001", "coach");
  assert.strictEqual(res.error.code, "forbidden");
});

test("name search finds both Aaravs for their coach", async () => {
  const res = await listStudents("C02", "coach", { name: "aarav" });
  assert.deepStrictEqual(ids(res), ["ST003", "ST011"]);
});

test("searching another family by name returns nothing", async () => {
  const res = await listStudents("P001", "parent", { name: "Zoya" });
  assert.deepStrictEqual(ids(res), []);
});
