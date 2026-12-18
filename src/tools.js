const store = require('./store');
const { allowedStudentIds, assertStudentAccess } = require('./access');
const { ToolError } = require('./errors');
const faq = require('./faq');
const schedule = require('./schedule');

const bad = (message) => new ToolError('invalid_request', message);

// Reads args.student_id and checks that the caller may use it
function studentFrom(caller, args) {
  if (typeof args.student_id !== 'string' || args.student_id.trim() === '') {
    throw bad('student_id is required. Call list_students to find it.');
  }
  const id = args.student_id.trim().toUpperCase();
  assertStudentAccess(caller, id);
  return id;
}

// A date must look like 2026-12-21 and be a real day
function dateFrom(value, field) {
  if (value === undefined) return undefined;
  const real = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (!real) throw bad(`${field} must be a real date like 2026-12-21.`);
  return value;
}

// The only fields of a session a caller may see
const publicSession = ({ session_id, student_id, type, mentor_name, start, duration_min, status, summary }) => ({
  session_id, student_id, type, mentor_name, start, duration_min, status, summary,
});

// Text must be a non-empty string, not too long
function textFrom(value, field, max) {
  if (typeof value !== 'string' || value.trim() === '') throw bad(`${field} is required and must be text.`);
  if (value.trim().length > max) throw bad(`${field} must be at most ${max} characters.`);
  return value.trim();
}

function listStudents(caller, args) {
  if (args.name !== undefined && typeof args.name !== 'string') throw bad('name must be text.');
  const wanted = (args.name ?? '').trim().toLowerCase();
  const allowed = allowedStudentIds(caller.id, caller.role);

  const students = store.db.students
    .filter((s) => allowed.includes(s.student_id))
    .filter((s) => s.name.toLowerCase().includes(wanted))
    // Pick fields one by one so phone numbers can never leak
    .map(({ student_id, name, grade, coach_id, status }) => ({
      student_id, name, grade, coach_id, status,
    }));
  return { students };
}

function getRoadmap(caller, args) {
  const id = studentFrom(caller, args);
  const roadmap = store.db.roadmaps.find((r) => r.student_id === id);
  if (!roadmap) {
    throw new ToolError('not_found', 'This student has no roadmap yet. Do not guess its contents.');
  }
  return roadmap;
}

function listSessions(caller, args) {
  const id = studentFrom(caller, args);
  const { status } = args;
  if (status !== undefined && !['upcoming', 'past'].includes(status)) {
    throw bad('status must be "upcoming", "past" or left out.');
  }
  const now = Date.parse(store.db.now);

  const sessions = store.db.sessions
    .filter((s) => s.student_id === id)
    .filter((s) => {
      const future = Date.parse(s.start) > now;
      if (status === 'upcoming') return future && s.status === 'scheduled';
      if (status === 'past') return !future;
      return true;
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(publicSession);
  return { sessions };
}

function getProgress(caller, args) {
  const id = studentFrom(caller, args);
  const from = dateFrom(args.from, 'from');
  const to = dateFrom(args.to, 'to');
  if (from && to && from > to) throw bad('from must not be after to.');

  const entries = store.db.logs
    .filter((l) => l.student_id === id)
    .filter((l) => (!from || l.date >= from) && (!to || l.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id))
    .map(({ log_id, student_id, date, text }) => ({ log_id, student_id, date, text }));
  return { entries };
}

function searchFaqs(caller, args) {
  if (typeof args.query !== 'string' || args.query.trim() === '') {
    throw bad('query is required and must be text.');
  }
  // Only coaches may read internal FAQs
  const visible = store.db.faqs.filter((f) => f.audience === 'all' || caller.role === 'coach');
  const results = faq.search(faq.currentOnly(visible), args.query)
    .map(({ faq_id, question, answer, updated_at }) => ({ faq_id, question, answer, updated_at }));
  return { results };
}

function rescheduleSession(caller, args) {
  if (typeof args.session_id !== 'string' || args.session_id.trim() === '') {
    throw bad('session_id is required. Call list_sessions to find it.');
  }
  const session = store.db.sessions.find((s) => s.session_id === args.session_id.trim().toUpperCase());
  // A session that does not exist gets the same answer as someone else's session
  if (!session) throw new ToolError('forbidden', 'You do not have access to this session.');
  assertStudentAccess(caller, session.student_id);

  const newMs = schedule.parseNewTime(args.new_datetime);
  schedule.checkReschedule(session, newMs, caller);

  const oldStart = session.start;
  const newStart = store.toIST(new Date(newMs).toISOString());
  store.logAction({
    action: 'reschedule_session', caller_id: caller.id, role: caller.role,
    session_id: session.session_id, student_id: session.student_id, from: oldStart, to: newStart,
  });
  session.start = newStart;
  return { session: publicSession(session) };
}

function escalateToCoach(caller, args) {
  const id = studentFrom(caller, args);
  const reason = textFrom(args.reason, 'reason', 60);
  const summary = textFrom(args.summary, 'summary', 2000);
  const student = store.db.students.find((s) => s.student_id === id);

  const number = store.db.actions.filter((a) => a.action === 'escalate_to_coach').length + 1;
  const task = { task_id: `T-${String(number).padStart(4, '0')}`, student_id: id, coach_id: student.coach_id, reason };
  store.logAction({ action: 'escalate_to_coach', caller_id: caller.id, role: caller.role, summary, ...task });
  return { task };
}

function logFeedback(caller, args) {
  const id = studentFrom(caller, args);
  const text = textFrom(args.text, 'text', 2000);

  const number = store.db.actions.filter((a) => a.action === 'log_feedback').length + 1;
  const feedback = { feedback_id: `FB-${String(number).padStart(4, '0')}`, student_id: id };
  store.logAction({ action: 'log_feedback', caller_id: caller.id, role: caller.role, text, ...feedback });
  return { feedback };
}

module.exports = {
  list_students: listStudents,
  get_roadmap: getRoadmap,
  list_sessions: listSessions,
  get_progress: getProgress,
  search_faqs: searchFaqs,
  reschedule_session: rescheduleSession,
  escalate_to_coach: escalateToCoach,
  log_feedback: logFeedback,
};
