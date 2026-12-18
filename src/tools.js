const store = require("./store");
const { allowedStudentIds, assertStudentAccess } = require("./access");
const { ToolError } = require("./errors");
const faq = require("./faq");

const bad = (message) => new ToolError("invalid_request", message);

// Reads args.student_id and checks that the caller may use it
function studentFrom(caller, args) {
  if (typeof args.student_id !== "string" || args.student_id.trim() === "") {
    throw bad("student_id is required. Call list_students to find it.");
  }
  const id = args.student_id.trim().toUpperCase();
  assertStudentAccess(caller, id);
  return id;
}

// A date must look like 2026-12-21 and be a real day
function dateFrom(value, field) {
  if (value === undefined) return undefined;
  const real =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (!real) throw bad(`${field} must be a real date like 2026-12-21.`);
  return value;
}

function listStudents(caller, args) {
  if (args.name !== undefined && typeof args.name !== "string")
    throw bad("name must be text.");
  const wanted = (args.name ?? "").trim().toLowerCase();
  const allowed = allowedStudentIds(caller.id, caller.role);

  const students = store.db.students
    .filter((s) => allowed.includes(s.student_id))
    .filter((s) => s.name.toLowerCase().includes(wanted))
    // Pick fields one by one so phone numbers can never leak
    .map(({ student_id, name, grade, coach_id, status }) => ({
      student_id,
      name,
      grade,
      coach_id,
      status,
    }));
  return { students };
}

function getRoadmap(caller, args) {
  const id = studentFrom(caller, args);
  const roadmap = store.db.roadmaps.find((r) => r.student_id === id);
  if (!roadmap) {
    throw new ToolError(
      "not_found",
      "This student has no roadmap yet. Do not guess its contents.",
    );
  }
  return roadmap;
}

function listSessions(caller, args) {
  const id = studentFrom(caller, args);
  const { status } = args;
  if (status !== undefined && !["upcoming", "past"].includes(status)) {
    throw bad('status must be "upcoming", "past" or left out.');
  }
  const now = Date.parse(store.db.now);

  const sessions = store.db.sessions
    .filter((s) => s.student_id === id)
    .filter((s) => {
      const future = Date.parse(s.start) > now;
      if (status === "upcoming") return future && s.status === "scheduled";
      if (status === "past") return !future;
      return true;
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(
      ({
        session_id,
        student_id,
        type,
        mentor_name,
        start,
        duration_min,
        status,
        summary,
      }) => ({
        session_id,
        student_id,
        type,
        mentor_name,
        start,
        duration_min,
        status,
        summary,
      }),
    );
  return { sessions };
}

function getProgress(caller, args) {
  const id = studentFrom(caller, args);
  const from = dateFrom(args.from, "from");
  const to = dateFrom(args.to, "to");
  if (from && to && from > to) throw bad("from must not be after to.");

  const entries = store.db.logs
    .filter((l) => l.student_id === id)
    .filter((l) => (!from || l.date >= from) && (!to || l.date <= to))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id),
    )
    .map(({ log_id, student_id, date, text }) => ({
      log_id,
      student_id,
      date,
      text,
    }));
  return { entries };
}

function searchFaqs(caller, args) {
  if (typeof args.query !== "string" || args.query.trim() === "") {
    throw bad("query is required and must be text.");
  }
  // Only coaches may read internal FAQs
  const visible = store.db.faqs.filter(
    (f) => f.audience === "all" || caller.role === "coach",
  );
  const results = faq
    .search(faq.currentOnly(visible), args.query)
    .map(({ faq_id, question, answer, updated_at }) => ({
      faq_id,
      question,
      answer,
      updated_at,
    }));
  return { results };
}

module.exports = {
  list_students: listStudents,
  get_roadmap: getRoadmap,
  list_sessions: listSessions,
  get_progress: getProgress,
  search_faqs: searchFaqs,
};
