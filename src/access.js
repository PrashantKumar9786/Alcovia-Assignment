// All "who can see what" rules live in this file only.
const store = require('./store');
const { ToolError } = require('./errors');

// Returns the student IDs this caller may act for
function allowedStudentIds(callerId, role) {
  const { students, parents, coaches } = store.db;

  if (role === 'teen') {
    return students.filter((s) => s.student_id === callerId).map((s) => s.student_id);
  }
  if (role === 'parent') {
    return parents.find((p) => p.parent_id === callerId)?.student_ids ?? [];
  }
  if (role === 'coach') {
    return coaches.find((c) => c.coach_id === callerId)?.student_ids ?? [];
  }
  return [];
}

// Unknown IDs get the same answer as other people's IDs,
// so a caller cannot find out which IDs exist.
function assertStudentAccess(caller, studentId) {
  if (!allowedStudentIds(caller.id, caller.role).includes(studentId)) {
    throw new ToolError('forbidden', 'You do not have access to this student.');
  }
}

module.exports = { allowedStudentIds, assertStudentAccess };
