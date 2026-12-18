// Every rule about moving a session lives in this file.
const store = require("./store");
const { ToolError } = require("./errors");

const HOUR = 60 * 60 * 1000;
const MIN_NOTICE_HOURS = 12; // FAQ F017 (the newer one)
const MAX_MOVES_PER_MONTH = 3; // FAQ F017
const BREAK_FROM = "12-30"; // FAQ F016: no sessions 30 Dec to 3 Jan
const BREAK_TO = "01-03";

const refuse = (message) => new ToolError("invalid_request", message);

// Turns the text into a time, or throws the right kind of error
function parseNewTime(value) {
  if (typeof value !== "string")
    throw refuse("new_datetime must be text like 2026-12-28T17:30:00+05:30.");
  const text = value.trim();

  const withZone =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(
      text,
    );
  if (withZone) {
    const [, y, mo, d, h, mi] = withZone.map(Number);
    const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth || h > 23 || mi > 59) {
      throw refuse("new_datetime is not a real date and time.");
    }
    const ms = Date.parse(text);
    if (Number.isNaN(ms))
      throw refuse("new_datetime is not a real date and time.");
    return ms;
  }
  // Looks like a date or time, but we cannot tell which time zone is meant
  if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(text)) {
    throw new ToolError(
      "needs_clarification",
      "new_datetime needs both a time and a time zone, for example 2026-12-28T17:30:00+05:30. Ask the person for the exact time.",
    );
  }
  throw refuse("new_datetime must look like 2026-12-28T17:30:00+05:30.");
}

// Throws if the session may not be moved to newMs. Returns nothing if it may.
function checkReschedule(session, newMs, caller) {
  const { now, sessions, actions } = store.db;
  const nowMs = Date.parse(now);
  const oldMs = Date.parse(session.start);

  if (session.status !== "scheduled") {
    throw refuse(
      `Only scheduled sessions can be moved. This one is ${session.status}.`,
    );
  }
  if (oldMs <= nowMs)
    throw refuse("This session has already started or passed.");
  if (oldMs - nowMs < MIN_NOTICE_HOURS * HOUR) {
    throw refuse(
      `Sessions need at least ${MIN_NOTICE_HOURS} hours' notice to be moved. Suggest the person contact their coach.`,
    );
  }
  if (newMs <= nowMs) throw refuse("The new time is in the past.");
  if (newMs === oldMs) throw refuse("The session is already at that time.");

  const newLocal = store.toIST(new Date(newMs).toISOString());
  const monthDay = newLocal.slice(5, 10);
  if (monthDay >= BREAK_FROM || monthDay <= BREAK_TO) {
    throw refuse(
      "There are no sessions from 30 December to 3 January (winter break). Pick a date outside it.",
    );
  }

  const thisMonth = now.slice(0, 7);
  const moves = actions.filter(
    (a) =>
      a.action === "reschedule_session" &&
      a.student_id === session.student_id &&
      a.at.slice(0, 7) === thisMonth,
  ).length;
  if (moves >= MAX_MOVES_PER_MONTH) {
    throw refuse(
      `This student has already moved ${MAX_MOVES_PER_MONTH} sessions this month, which is the limit.`,
    );
  }

  const newEnd = newMs + session.duration_min * 60 * 1000;
  const clash = sessions.find((o) => {
    if (o.session_id === session.session_id || o.status !== "scheduled")
      return false;
    if (
      o.student_id !== session.student_id &&
      o.mentor_id !== session.mentor_id
    )
      return false;
    const start = Date.parse(o.start);
    return newMs < start + o.duration_min * 60 * 1000 && start < newEnd;
  });
  if (clash) {
    const who =
      clash.student_id === session.student_id ? "the student" : "the mentor";
    throw refuse(
      `That time overlaps another session of ${who}. Pick a different time.`,
    );
  }
}

module.exports = { parseNewTime, checkReschedule };
