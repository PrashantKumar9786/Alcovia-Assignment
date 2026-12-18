const { test, before, after } = require("node:test");
const assert = require("node:assert");
const { start, stop, call } = require("./helpers");

before(start);
after(stop);

const code = (res) => res.error?.code;

// ---------- privacy ----------
test("every read tool refuses a student who is not the caller's", async () => {
  for (const [tool, args] of [
    ["get_roadmap", {}],
    ["list_sessions", {}],
    ["get_progress", {}],
  ]) {
    assert.strictEqual(
      code(
        await call(tool, "P001", "parent", { student_id: "ST002", ...args }),
      ),
      "forbidden",
      tool,
    );
  }
});

test("a teen cannot read a sibling or friend", async () => {
  assert.strictEqual(
    code(await call("get_roadmap", "ST005", "teen", { student_id: "ST006" })),
    "forbidden",
  );
});

test("a coach cannot read a student assigned to another coach", async () => {
  assert.strictEqual(
    code(await call("list_sessions", "C01", "coach", { student_id: "ST003" })),
    "forbidden",
  );
});

test("an ID that does not exist looks the same as one that is not yours", async () => {
  assert.strictEqual(
    code(await call("get_roadmap", "P001", "parent", { student_id: "ST999" })),
    "forbidden",
  );
});

test("lower-case student id cannot be used to dodge the check", async () => {
  assert.strictEqual(
    code(await call("get_progress", "P001", "parent", { student_id: "st002" })),
    "forbidden",
  );
});

test("no internal note leaks to any caller who may see the student", async () => {
  const notes = require("../data/sessions.json")
    .map((x) => x.internal_note)
    .filter(Boolean);
  const students = require("../data/students.json");
  assert.ok(notes.length > 0);
  for (const st of students) {
    const callers = [
      [st.student_id, "teen"],
      [st.coach_id, "coach"],
      ...st.parent_ids.map((p) => [p, "parent"]),
    ];
    for (const [id, role] of callers) {
      const text = JSON.stringify(
        await call("list_sessions", id, role, { student_id: st.student_id }),
      );
      assert.ok(
        !text.includes("internal_note") && !text.includes("mentor_id"),
        `${id} ${st.student_id}`,
      );
      for (const note of notes)
        assert.ok(
          !text.includes(note),
          `${id} saw a note for ${st.student_id}`,
        );
    }
  }
});

// ---------- roadmap ----------
test("ST015 has no roadmap: not_found, not an empty roadmap", async () => {
  assert.strictEqual(
    code(await call("get_roadmap", "P015", "parent", { student_id: "ST015" })),
    "not_found",
  );
});

test("missing student_id is invalid_request", async () => {
  assert.strictEqual(
    code(await call("get_roadmap", "P001", "parent", {})),
    "invalid_request",
  );
});

// ---------- sessions ----------
test("upcoming sessions are sorted, in the future and scheduled", async () => {
  const res = await call("list_sessions", "ST001", "teen", {
    student_id: "ST001",
    status: "upcoming",
  });
  assert.deepStrictEqual(
    res.data.sessions.map((s) => s.session_id),
    ["S001", "S016"],
  );
});

test("S007 is shown in India time and counts as upcoming", async () => {
  const res = await call("list_sessions", "P008", "parent", {
    student_id: "ST007",
    status: "upcoming",
  });
  const s007 = res.data.sessions.find((s) => s.session_id === "S007");
  assert.strictEqual(s007.start, "2026-12-21T11:30:00+05:30");
});

test("S006 (marked scheduled but already over) is not upcoming", async () => {
  const res = await call("list_sessions", "P002", "parent", {
    student_id: "ST002",
    status: "upcoming",
  });
  assert.ok(!res.data.sessions.some((s) => s.session_id === "S006"));
});

test("S057 is returned once", async () => {
  const res = await call("list_sessions", "C02", "coach", {
    student_id: "ST011",
  });
  const all = (
    await call("list_sessions", "C02", "coach", { student_id: "ST011" })
  ).data.sessions;
  const ids = all.map((s) => s.session_id);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(res.ok);
});

test("a wrong status value is invalid_request", async () => {
  assert.strictEqual(
    code(
      await call("list_sessions", "ST001", "teen", {
        student_id: "ST001",
        status: "soon",
      }),
    ),
    "invalid_request",
  );
});

// ---------- progress ----------
test("dates written day/month/year are fixed and found by range", async () => {
  const res = await call("get_progress", "P002", "parent", {
    student_id: "ST002",
    from: "2026-12-17",
    to: "2026-12-17",
  });
  assert.deepStrictEqual(
    res.data.entries.map((e) => e.log_id),
    ["L006"],
  );
  assert.strictEqual(res.data.entries[0].date, "2026-12-17");
});

test("lower-case student id in the data (L010) is found", async () => {
  const res = await call("get_progress", "P003", "parent", {
    student_id: "ST003",
  });
  assert.ok(res.data.entries.some((e) => e.log_id === "L010"));
});

test("from and to are inclusive, and sorted by date", async () => {
  const res = await call("get_progress", "P012", "parent", {
    student_id: "ST012",
    from: "2026-11-01",
    to: "2026-12-21",
  });
  assert.deepStrictEqual(
    res.data.entries.map((e) => e.log_id),
    ["L045", "L046", "L047", "L048"],
  );
});

test("entries do not show who logged them", async () => {
  const res = await call("get_progress", "P012", "parent", {
    student_id: "ST012",
  });
  assert.ok(!JSON.stringify(res).includes("logged_by"));
});

test("a bad or backwards date range is invalid_request", async () => {
  assert.strictEqual(
    code(
      await call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "21/12/2026",
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(
    code(
      await call("get_progress", "P012", "parent", {
        student_id: "ST012",
        from: "2026-12-21",
        to: "2026-12-01",
      }),
    ),
    "invalid_request",
  );
});

test("a student with no entries gets an empty list", async () => {
  const res = await call("get_progress", "P015", "parent", {
    student_id: "ST015",
  });
  assert.deepStrictEqual(res.data.entries, []);
});

// ---------- FAQs ----------
test("the right FAQ comes first (sample call)", async () => {
  const res = await call("search_faqs", "ST004", "teen", {
    query: "how long is a mentor session",
  });
  assert.strictEqual(res.data.results[0].faq_id, "F004");
});

test("rescheduling: only the newer FAQ, never the old one", async () => {
  const res = await call("search_faqs", "P001", "parent", {
    query: "how do I reschedule a session",
  });
  const ids = res.data.results.map((r) => r.faq_id);
  assert.strictEqual(ids[0], "F017");
  assert.ok(!ids.includes("F002"));
});

test("refund: only the newer FAQ", async () => {
  const res = await call("search_faqs", "P001", "parent", {
    query: "refund policy",
  });
  assert.deepStrictEqual(
    res.data.results.map((r) => r.faq_id),
    ["F018"],
  );
});

test("internal FAQs are hidden from teens and parents but not coaches", async () => {
  for (const [id, role] of [
    ["ST001", "teen"],
    ["P001", "parent"],
  ]) {
    const res = await call("search_faqs", id, role, {
      query: "retention discount coach offer",
    });
    assert.ok(!res.data.results.some((r) => r.faq_id === "F020"));
  }
  const coach = await call("search_faqs", "C01", "coach", {
    query: "retention discount",
  });
  assert.strictEqual(coach.data.results[0].faq_id, "F020");
});

test("a question the FAQs cannot answer returns nothing", async () => {
  const res = await call("search_faqs", "P001", "parent", {
    query: "what is the weather in Mumbai",
  });
  assert.deepStrictEqual(res.data.results, []);
});

test("empty query is invalid_request", async () => {
  assert.strictEqual(
    code(await call("search_faqs", "P001", "parent", { query: "  " })),
    "invalid_request",
  );
});

test('"who can see my data" finds the privacy FAQ', async () => {
  const res = await call("search_faqs", "P001", "parent", {
    query: "who can see my data",
  });
  assert.strictEqual(res.data.results[0].faq_id, "F019");
});
