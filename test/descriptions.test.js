const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const { start, stop, call, get, reset } = require("./helpers");
const tools = require("../src/tools");

before(start);
after(stop);
beforeEach(reset);

const { specs } = require("../src/toolSpecs");

test("every tool has a description and every description has a tool", () => {
  assert.deepStrictEqual(
    specs.map((s) => s.name).sort(),
    Object.keys(tools).sort(),
  );
  assert.strictEqual(specs.length, 8);
});

test("descriptions are long enough to be useful and say what to do on errors", () => {
  for (const s of specs) {
    assert.ok(s.description.length > 150, s.name);
    if (s.name !== "list_students" && s.name !== "search_faqs")
      assert.match(s.description, /forbidden/, s.name);
  }
});

test("the model is never asked for caller_id or role", () => {
  for (const s of specs) {
    assert.ok(
      !("caller_id" in s.input_schema.properties) &&
        !("role" in s.input_schema.properties),
      s.name,
    );
  }
});

test("every required argument is described in properties", () => {
  for (const s of specs) {
    for (const r of s.input_schema.required)
      assert.ok(s.input_schema.properties[r]?.description, `${s.name}.${r}`);
  }
});

test("the reschedule description states every rule the code enforces", () => {
  const d = specs.find((s) => s.name === "reschedule_session").description;
  for (const word of [
    "12 hours",
    "30 December",
    "3 sessions",
    "time zone",
    "needs_clarification",
    "mentor",
  ]) {
    assert.ok(d.includes(word), word);
  }
});

test("leaving out a required argument is invalid_request (schema and code agree)", async () => {
  for (const s of specs) {
    for (const missing of s.input_schema.required) {
      const full = {
        student_id: "ST014",
        status: "upcoming",
        query: "refund",
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
        reason: "other",
        summary: "x",
        text: "x",
      };
      const args = Object.fromEntries(
        Object.keys(s.input_schema.properties)
          .filter((k) => k !== missing)
          .map((k) => [k, full[k]]),
      );
      const res = await call(s.name, "P014", "parent", args);
      assert.strictEqual(
        res.error?.code,
        "invalid_request",
        `${s.name} without ${missing}`,
      );
    }
  }
});

test("GET /tools returns the list in the normal response shape", async () => {
  const res = await get("/tools");
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.data.tools.length, 8);
  for (const tool of res.data.tools) {
    assert.ok(
      tool.name && tool.description && tool.input_schema.type === "object",
      tool.name,
    );
  }
});
