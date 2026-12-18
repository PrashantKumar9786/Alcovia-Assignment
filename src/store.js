// Loads the JSON files and cleans them. The files on disk are never changed.
const fs = require("fs");
const path = require("path");

// Tests set ACTIONS_LOG_FILE so parallel test files never share one log
const LOG_FILE =
  process.env.ACTIONS_LOG_FILE ||
  path.join(__dirname, "..", "actions_log.jsonl");

const read = (name) =>
  JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "data", `${name}.json`), "utf8"),
  );

// " aarav khanna" -> "Aarav Khanna"
const cleanName = (name) =>
  name.trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());

// "17/12/2026" (day/month/year) -> "2026-12-17"
const cleanDate = (date) =>
  date.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");

// Any time zone -> India time, e.g. "2026-12-21T11:30:00+05:30"
const toIST = (time) =>
  new Date(Date.parse(time) + 330 * 60 * 1000).toISOString().slice(0, 19) +
  "+05:30";

function load() {
  // Keyed by session_id, so a repeated row is kept only once
  const sessions = new Map();
  for (const s of read("sessions")) {
    // Only these fields are copied. internal_note never enters the service.
    sessions.set(s.session_id, {
      session_id: s.session_id,
      student_id: s.student_id,
      mentor_id: s.mentor_id, // used by rules later, never sent to callers
      type: s.type,
      mentor_name: s.mentor_name,
      start: toIST(s.start),
      duration_min: s.duration_min,
      status: s.status,
      summary: s.summary_for_family || null,
    });
  }

  return {
    now: read("meta").now,
    students: read("students").map((s) => ({ ...s, name: cleanName(s.name) })),
    parents: read("parents"),
    coaches: read("coaches"),
    roadmaps: read("roadmaps"),
    sessions: [...sessions.values()],
    logs: read("progress_logs").map((l) => ({
      ...l,
      student_id: l.student_id.toUpperCase(),
      date: cleanDate(l.date),
    })),
    faqs: read("faqs"),
    actions: [], // every successful action, same as the log file
  };
}

// A fresh dataset always starts with an empty log
function fresh() {
  fs.writeFileSync(LOG_FILE, "");
  return load();
}

let db = fresh();

module.exports = {
  get db() {
    return db;
  },
  reset() {
    db = fresh();
  },
  // Writes one line to actions_log.jsonl and remembers it for later rules
  logAction(entry) {
    const line = { at: db.now, ...entry };
    fs.appendFileSync(LOG_FILE, JSON.stringify(line) + "\n");
    db.actions.push(line);
  },
  toIST,
};
