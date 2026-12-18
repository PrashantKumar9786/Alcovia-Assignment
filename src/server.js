const express = require("express");
const store = require("./store");
const tools = require("./tools");
const { allowedStudentIds } = require("./access");
const { ToolError } = require("./errors");
const { specs } = require("./toolSpecs");

const app = express();
app.use(express.json());

const fail = (res, code, message) =>
  res.json({ ok: false, error: { code, message } });

app.get("/tools", (req, res) => res.json({ ok: true, data: { tools: specs } }));

app.post("/tools/:name", (req, res) => {
  const { name } = req.params;
  if (!Object.hasOwn(tools, name))
    return fail(res, "not_found", "No such tool.");

  const { caller_id, role, args = {} } = req.body ?? {};
  if (
    typeof caller_id !== "string" ||
    !["teen", "parent", "coach"].includes(role)
  ) {
    return fail(
      res,
      "invalid_request",
      "caller_id and a valid role are required.",
    );
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return fail(res, "invalid_request", "args must be an object.");
  }
  // An unknown caller, or a wrong role for this ID, can do nothing
  if (allowedStudentIds(caller_id, role).length === 0) {
    return fail(res, "forbidden", "Unknown caller.");
  }

  try {
    const data = tools[name]({ id: caller_id, role }, args);
    res.json({ ok: true, data });
  } catch (err) {
    if (err instanceof ToolError) return fail(res, err.code, err.message);
    console.error(err);
    res
      .status(500)
      .json({
        ok: false,
        error: { code: "invalid_request", message: "Server error." },
      });
  }
});

app.post("/reset", (req, res) => {
  store.reset();
  res.json({ ok: true });
});

// Broken JSON in the request body
app.use((err, req, res, next) =>
  fail(res, "invalid_request", "Body must be valid JSON."),
);

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Listening on port ${port}`));
}

module.exports = app;
