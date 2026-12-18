// Throw this anywhere; the server turns it into { ok: false, error }
class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

module.exports = { ToolError };
