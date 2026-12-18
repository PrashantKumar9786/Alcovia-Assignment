const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { start, stop, call, reset } = require("./helpers");

const LOG = path.join(__dirname, "..", "actions_log.jsonl");
const logLines = () =>
  fs
    .readFileSync(LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const code = (res) => res.error?.code;
const startOf = async (id, role, student, session) =>
  (
    await call("list_sessions", id, role, { student_id: student })
  ).data.sessions.find((s) => s.session_id === session).start;

before(start);
after(stop);
beforeEach(reset);

// ---------- reschedule: the happy path ----------
test("sample call works and the change shows in list_sessions", async () => {
  const res = await call("reschedule_session", "P014", "parent", {
    session_id: "S005",
    new_datetime: "2026-12-28T17:30:00+05:30",
  });
  assert.strictEqual(res.data.session.start, "2026-12-28T17:30:00+05:30");
  assert.strictEqual(res.data.session.student_id, "ST014");
  assert.strictEqual(
    await startOf("P014", "parent", "ST014", "S005"),
    "2026-12-28T17:30:00+05:30",
  );
  assert.strictEqual(logLines().length, 1);
});

test("a time in UTC is accepted and answered in India time", async () => {
  const res = await call("reschedule_session", "P014", "parent", {
    session_id: "S005",
    new_datetime: "2026-12-28T12:00:00Z",
  });
  assert.strictEqual(res.data.session.start, "2026-12-28T17:30:00+05:30");
});

test("the teen and the coach of the student may also reschedule", async () => {
  assert.ok(
    (
      await call("reschedule_session", "ST014", "teen", {
        session_id: "S005",
        new_datetime: "2026-12-27T16:00:00+05:30",
      })
    ).ok,
  );
  assert.ok(
    (
      await call("reschedule_session", "C02", "coach", {
        session_id: "S005",
        new_datetime: "2026-12-27T17:00:00+05:30",
      })
    ).ok,
  );
});

test("moving a session OUT of the winter break is allowed (S068)", async () => {
  const res = await call("reschedule_session", "P015", "parent", {
    session_id: "S068",
    new_datetime: "2027-01-05T18:30:00+05:30",
  });
  assert.ok(res.ok);
});

// ---------- reschedule: privacy ----------
test("another family cannot move the session; nothing changes", async () => {
  const res = await call("reschedule_session", "P001", "parent", {
    session_id: "S005",
    new_datetime: "2026-12-28T17:30:00+05:30",
  });
  assert.strictEqual(code(res), "forbidden");
  assert.strictEqual(
    await startOf("P014", "parent", "ST014", "S005"),
    "2026-12-29T16:30:00+05:30",
  );
  assert.strictEqual(logLines().length, 0);
});

test("a coach of another coach's student is refused", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "C01", "coach", {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ),
    "forbidden",
  );
});

test("a session that does not exist looks the same as someone else's", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P014", "parent", {
        session_id: "S999",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ),
    "forbidden",
  );
});

// ---------- reschedule: which sessions can be moved ----------
test("S007 starts in 1.5 hours: not enough notice", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P008", "parent", {
        session_id: "S007",
        new_datetime: "2026-12-26T17:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
});

test("S006 is marked scheduled but is in the past", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P002", "parent", {
        session_id: "S006",
        new_datetime: "2026-12-26T17:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
});

test("completed and cancelled sessions cannot be moved", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P010", "parent", {
        session_id: "S049",
        new_datetime: "2026-12-26T17:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(
    code(
      await call("reschedule_session", "P005", "parent", {
        session_id: "S009",
        new_datetime: "2026-12-26T17:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
});

// ---------- reschedule: the new time ----------
test("a time without a time zone needs clarification", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30",
      }),
    ),
    "needs_clarification",
  );
  assert.strictEqual(
    code(
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-28",
      }),
    ),
    "needs_clarification",
  );
});

test("nonsense and impossible dates are invalid_request", async () => {
  for (const bad of [
    "next Thursday",
    "2026-02-30T17:00:00+05:30",
    "2026-12-28T25:00:00+05:30",
    12345,
    null,
  ]) {
    assert.strictEqual(
      code(
        await call("reschedule_session", "P014", "parent", {
          session_id: "S005",
          new_datetime: bad,
        }),
      ),
      "invalid_request",
      String(bad),
    );
  }
});

test("a time in the past is refused", async () => {
  assert.strictEqual(
    code(
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-20T17:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
});

test("winter break (30 Dec to 3 Jan) is refused on both edges", async () => {
  for (const d of [
    "2026-12-30T17:00:00+05:30",
    "2026-12-31T17:00:00+05:30",
    "2027-01-03T17:00:00+05:30",
  ]) {
    assert.strictEqual(
      code(
        await call("reschedule_session", "P014", "parent", {
          session_id: "S005",
          new_datetime: d,
        }),
      ),
      "invalid_request",
      d,
    );
  }
  assert.ok(
    (
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2027-01-04T17:00:00+05:30",
      })
    ).ok,
  );
});

test("a UTC time that is inside the break in India is refused", async () => {
  // 2026-12-29T19:00Z is 2026-12-30 00:30 in India
  assert.strictEqual(
    code(
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-29T19:00:00Z",
      }),
    ),
    "invalid_request",
  );
});

// ---------- reschedule: double booking ----------
test("the same mentor cannot be in two places (S005 onto S040, both M05)", async () => {
  const res = await call("reschedule_session", "P014", "parent", {
    session_id: "S005",
    new_datetime: "2026-12-29T18:30:00+05:30",
  });
  assert.strictEqual(code(res), "invalid_request");
  assert.match(res.error.message, /mentor/);
});

test("the same student cannot have two sessions at once (S004 onto S003)", async () => {
  const res = await call("reschedule_session", "P004", "parent", {
    session_id: "S004",
    new_datetime: "2026-12-23T17:30:00+05:30",
  });
  assert.strictEqual(code(res), "invalid_request");
  assert.match(res.error.message, /student/);
});

test("back-to-back sessions are fine (no overlap)", async () => {
  // S003 runs 17:00-17:45, so 17:45 is free for the same student
  assert.ok(
    (
      await call("reschedule_session", "P004", "parent", {
        session_id: "S004",
        new_datetime: "2026-12-23T17:45:00+05:30",
      })
    ).ok,
  );
});

// ---------- reschedule: monthly limit ----------
test("the 4th move in a month is refused; reset gives a clean start", async () => {
  const times = ["16:00", "17:00", "18:00"];
  for (const t of times) {
    assert.ok(
      (
        await call("reschedule_session", "P014", "parent", {
          session_id: "S005",
          new_datetime: `2026-12-27T${t}:00+05:30`,
        })
      ).ok,
      t,
    );
  }
  const fourth = await call("reschedule_session", "P014", "parent", {
    session_id: "S005",
    new_datetime: "2026-12-27T19:00:00+05:30",
  });
  assert.strictEqual(code(fourth), "invalid_request");
  assert.match(fourth.error.message, /limit/);
  assert.strictEqual(logLines().length, 3);

  await reset();
  assert.strictEqual(logLines().length, 0);
  assert.ok(
    (
      await call("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-27T19:00:00+05:30",
      })
    ).ok,
  );
});

test("the limit is per student, not per parent", async () => {
  // P004 has two children. Use up ST006's moves; ST005 must still be able to move.
  for (const t of ["16:00", "16:45", "17:45"]) {
    const r = await call("reschedule_session", "P004", "parent", {
      session_id: "S004",
      new_datetime: `2026-12-27T${t}:00+05:30`,
    });
    assert.ok(r.ok, t);
  }
  assert.strictEqual(
    code(
      await call("reschedule_session", "P004", "parent", {
        session_id: "S004",
        new_datetime: "2026-12-27T19:00:00+05:30",
      }),
    ),
    "invalid_request",
  );
  assert.ok(
    (
      await call("reschedule_session", "P004", "parent", {
        session_id: "S002",
        new_datetime: "2026-12-27T16:00:00+05:30",
      })
    ).ok,
  );
});

// ---------- escalate_to_coach ----------
test("escalation sample call: task goes to the right coach", async () => {
  const res = await call("escalate_to_coach", "P009", "parent", {
    student_id: "ST009",
    reason: "mentor_change",
    summary: "Session timings clash with football practice.",
  });
  assert.deepStrictEqual(res.data.task, {
    task_id: "T-0001",
    student_id: "ST009",
    coach_id: "C02",
    reason: "mentor_change",
  });
  const next = await call("escalate_to_coach", "P009", "parent", {
    student_id: "ST009",
    reason: "other",
    summary: "Second issue.",
  });
  assert.strictEqual(next.data.task.task_id, "T-0002");
  assert.strictEqual(logLines().length, 2);
});

test("escalating for someone else's child is refused and not logged", async () => {
  assert.strictEqual(
    code(
      await call("escalate_to_coach", "P001", "parent", {
        student_id: "ST009",
        reason: "other",
        summary: "x",
      }),
    ),
    "forbidden",
  );
  assert.strictEqual(logLines().length, 0);
});

test("escalation needs a reason and a summary", async () => {
  assert.strictEqual(
    code(
      await call("escalate_to_coach", "P009", "parent", {
        student_id: "ST009",
        summary: "x",
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(
    code(
      await call("escalate_to_coach", "P009", "parent", {
        student_id: "ST009",
        reason: "other",
        summary: "   ",
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(
    code(
      await call("escalate_to_coach", "P009", "parent", {
        student_id: "ST009",
        reason: "other",
        summary: "x".repeat(2001),
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(logLines().length, 0);
});

// ---------- log_feedback ----------
test("feedback sample call", async () => {
  const res = await call("log_feedback", "ST010", "teen", {
    student_id: "ST010",
    text: "The last workshop was too fast.",
  });
  assert.deepStrictEqual(res.data.feedback, {
    feedback_id: "FB-0001",
    student_id: "ST010",
  });
  assert.strictEqual(logLines()[0].text, "The last workshop was too fast.");
});

test("feedback for another student is refused; empty text is invalid", async () => {
  assert.strictEqual(
    code(
      await call("log_feedback", "ST010", "teen", {
        student_id: "ST001",
        text: "hi",
      }),
    ),
    "forbidden",
  );
  assert.strictEqual(
    code(
      await call("log_feedback", "ST010", "teen", {
        student_id: "ST010",
        text: "",
      }),
    ),
    "invalid_request",
  );
  assert.strictEqual(logLines().length, 0);
});
