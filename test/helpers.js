const os = require("os");
const path = require("path");

// Each test file runs in its own process, so each gets its own log file.
// This must be set before the app is loaded.
const LOG_FILE = path.join(os.tmpdir(), `alcovia-actions-${process.pid}.jsonl`);
process.env.ACTIONS_LOG_FILE = LOG_FILE;

const app = require("../src/server");

let server;
let base;

async function start() {
  await new Promise((done) => {
    server = app.listen(0, done);
  });
  base = `http://localhost:${server.address().port}`;
}
const stop = () => server.close();

async function call(tool, caller_id, role, args = {}) {
  const res = await fetch(`${base}/tools/${tool}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ caller_id, role, args }),
  });
  return res.json();
}

async function get(path) {
  return (await fetch(`${base}${path}`)).json();
}

async function reset() {
  await fetch(`${base}/reset`, { method: "POST" });
}

module.exports = { start, stop, call, get, reset, LOG_FILE };
