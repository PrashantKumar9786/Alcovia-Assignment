const app = require('../src/server');

let server;
let base;

async function start() {
  await new Promise((done) => { server = app.listen(0, done); });
  base = `http://localhost:${server.address().port}`;
}
const stop = () => server.close();

async function call(tool, caller_id, role, args = {}) {
  const res = await fetch(`${base}/tools/${tool}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caller_id, role, args }),
  });
  return res.json();
}

async function get(path) {
  return (await fetch(`${base}${path}`)).json();
}

async function reset() {
  await fetch(`${base}/reset`, { method: 'POST' });
}

module.exports = { start, stop, call, get, reset };
