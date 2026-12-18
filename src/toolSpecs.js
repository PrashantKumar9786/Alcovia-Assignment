// What a model reads to choose a tool. Keep this in step with src/tools.js (a test checks the names match).

const studentId = {
  type: "string",
  description:
    'Student ID such as "ST012". Get it from list_students. Never guess one.',
};

const SPECS = [
  {
    name: "list_students",
    description:
      "Lists the students the current user may act for: a teen gets only themselves, a parent gets their children, " +
      "a coach gets their assigned students. Call this first whenever you need a student_id, or when the user " +
      'mentions a student by name (for example "Kabir\'s roadmap"). The optional name filters by part of the name, ' +
      "ignoring capital letters. Returns student_id, name, grade, coach_id and status. An empty list means nobody " +
      "matches: do not guess an ID. It never returns phone numbers or other contact details.",
    properties: {
      name: {
        type: "string",
        description:
          'Optional. Part of the student\'s name, for example "aarav".',
      },
    },
    required: [],
  },
  {
    name: "get_roadmap",
    description:
      "Returns one student's roadmap: goals, each with milestones (status is done, in_progress or not_started, with a " +
      'due_date), plus the date the roadmap was last updated. Use it for "what is left", "what is overdue" or ' +
      '"how are the goals going". Compare due dates with today\'s date yourself. The roadmap can be older than the ' +
      "progress entries; if the two disagree, tell the user both and which is newer. " +
      "Errors: forbidden = the user may not see this student (do not retry with other IDs). " +
      "not_found = this student has no roadmap yet: say so and do not make one up.",
    properties: { student_id: studentId },
    required: ["student_id"],
  },
  {
    name: "list_sessions",
    description:
      "Lists a student's mentor sessions, earliest first, with session_id, mentor_name, start time (India time, +05:30), " +
      'duration_min, status and a short summary for the family (null when there is none). status "upcoming" returns ' +
      'future scheduled sessions, "past" returns sessions that have already started, and leaving it out returns all ' +
      'including cancelled ones. Use it for "when is the next session" and to find the session_id before calling ' +
      'reschedule_session. A past session can still be marked "scheduled" if nobody updated the record: report that ' +
      "honestly, do not say it took place. Errors: forbidden = the user may not see this student.",
    properties: {
      student_id: studentId,
      status: {
        type: "string",
        enum: ["upcoming", "past"],
        description: "Optional. Leave out to get every session.",
      },
    },
    required: ["student_id"],
  },
  {
    name: "get_progress",
    description:
      "Returns a student's dated progress entries (short notes logged by the coach), earliest first. from and to are " +
      'optional, inclusive, and must look like 2026-12-21. Use it for "how has she been doing" or "what happened in ' +
      'November". An empty list means no entries were logged in that range; it does not mean the student made no ' +
      "progress, so say that no entries exist. Report entries as written and do not add conclusions. " +
      "Errors: forbidden = the user may not see this student; invalid_request = a bad date or from after to.",
    properties: {
      student_id: studentId,
      from: {
        type: "string",
        description: "Optional. First day to include, YYYY-MM-DD.",
      },
      to: {
        type: "string",
        description: "Optional. Last day to include, YYYY-MM-DD.",
      },
    },
    required: ["student_id"],
  },
  {
    name: "search_faqs",
    description:
      "Searches the programme's general FAQs: how rescheduling works, session length, refunds, payments, workshops, " +
      "winter break, pausing, privacy and support hours. Use it for policy questions that are not about one specific " +
      'student. Write the query in plain words, for example "how long is a mentor session". Returns the best matches ' +
      "first, only the current version of each answer, and only entries this user is allowed to see. " +
      "If results is empty, no FAQ answers the question: say you do not know and offer escalate_to_coach. " +
      "Do not answer from your own knowledge, and do not add details that are not in the answer.",
    properties: {
      query: { type: "string", description: "The question in plain words." },
    },
    required: ["query"],
  },
  {
    name: "reschedule_session",
    description:
      "Moves one upcoming session to a new time. This changes a real family's week, so first agree the exact new " +
      'date and time with the user and only then call it. Never call it to "test" a time. ' +
      "Get session_id from list_sessions. new_datetime must include the time zone, for example " +
      "2026-12-28T17:30:00+05:30. Rules: the session must be scheduled and still at least 12 hours away; the new time " +
      "must be in the future; no sessions from 30 December to 3 January; no overlap with another session of the " +
      "same student or the same mentor; a student can move at most 3 sessions a month. " +
      "Returns the updated session. Errors: forbidden = not this user's session. needs_clarification = the time or " +
      "time zone is missing: ask the user. invalid_request = a rule blocked it and the message says which: tell the " +
      "user and do not retry with small changes unless they ask. This tool cannot change the mentor: use " +
      "escalate_to_coach for that.",
    properties: {
      session_id: {
        type: "string",
        description: 'Session ID such as "S005", from list_sessions.',
      },
      new_datetime: {
        type: "string",
        description:
          'New start time with time zone, for example "2026-12-28T17:30:00+05:30".',
      },
    },
    required: ["session_id", "new_datetime"],
  },
  {
    name: "escalate_to_coach",
    description:
      "Creates a task for the student's coach. Use it when a person is needed: a mentor change, a worry about the " +
      "student, a billing problem, or anything the other tools cannot do or have refused. Use it once per issue, " +
      "because every call creates a new task. The coach has not seen this conversation, so write a summary that makes " +
      "sense alone: what happened, what the user wants, and any preferences such as times. " +
      "This only records a task. It does not message anyone, so do not tell the user the coach has been notified " +
      "or promise a reply time. Returns task_id and the coach_id. Errors: forbidden = not this user's student; " +
      "invalid_request = reason or summary is missing or too long.",
    properties: {
      student_id: studentId,
      reason: {
        type: "string",
        description:
          "Short label in lower case with underscores, for example mentor_change, schedule_problem, " +
          "progress_concern, billing, wellbeing or other. At most 60 characters.",
      },
      summary: {
        type: "string",
        description:
          "Self-contained description for the coach. At most 2000 characters.",
      },
    },
    required: ["student_id", "reason", "summary"],
  },
  {
    name: "log_feedback",
    description:
      "Records feedback or a complaint about the programme (a session, mentor or workshop) against a student. " +
      "Use it when the user wants to be heard. If they need something fixed or a person to act, use " +
      "escalate_to_coach instead (you can use both). Put the user's own words in text. This only records it and " +
      "does not contact anyone. Returns feedback_id. Errors: forbidden = not this user's student; " +
      "invalid_request = text is empty or longer than 2000 characters.",
    properties: {
      student_id: studentId,
      text: {
        type: "string",
        description:
          "The feedback in the user's own words. At most 2000 characters.",
      },
    },
    required: ["student_id", "text"],
  },
];

// caller_id and role are never listed: the app supplies them, the model must not.
const specs = SPECS.map(({ name, description, properties, required }) => {
  const schema = {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
  // Same schema under two common key names, so any reader finds it
  return { name, description, input_schema: schema, parameters: schema };
});

module.exports = { specs };
