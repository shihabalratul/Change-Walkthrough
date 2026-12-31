import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), "../skills/change-walkthrough/scripts/walkthrough.mjs");
let repo, tmp, url;
const put = (f, s) => { mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); writeFileSync(path.join(repo, f), s); };
const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8" });
const spec = () => path.join(tmp, "spec.json");
const run = (env, ...a) => new Promise((r) => execFile(process.execPath, [tool, ...a], { cwd: repo, env: { ...process.env, ...env } }, (e, out, err) => r({ code: e?.code || 0, out, err })));
const go = (...a) => run({}, ...a);
const link = () => JSON.parse(readFileSync(path.join(tmp, ".walkthrough-server.json"), "utf8")).url;
const call = (what, body, headers = { origin: new URL(url).origin }, base = url) => new Promise((r, no) => {
  const q = http.request(base + what, { method: body ? "POST" : "GET", headers, agent: false }, (res) => { let s = ""; res.on("data", (c) => (s += c)).on("end", () => { let json; try { json = JSON.parse(s); } catch {} r({ code: res.statusCode, text: s, json }); }); });
  q.on("error", no).end(body && JSON.stringify(body));
});
const state = async () => (await call("state")).json;
const press = async (step, message = "msg") => (await call("commit", { step, message, stamp: (await state()).stamp })).json;
const write = (...steps) => writeFileSync(spec(), JSON.stringify({ title: "All of it", steps: steps.map((changes, i) => ({ name: `S${i}`, heading: `Step ${i}`, text: "Text.", changes: changes.map(([file, block]) => ({ file, block, title: "t", how: "h" })) })) }));
const serve = async () => { const r = await go("serve", spec(), "--no-open"); assert.equal(r.code, 0, r.err); url = link(); return r; };

beforeEach(() => {
  repo = mkdtempSync(path.join(os.tmpdir(), "wt-"));
  tmp = mkdtempSync(path.join(os.tmpdir(), "wt-spec-"));
  git("init", "-q", "-b", "main");
  for (const [k, v] of [["user.name", "Sam"], ["user.email", "sam@example.invalid"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"]]) git("config", k, v);
  put("a.js", "one\r\ntwo\r\nthree\r\nfour\r\nfive é");
  put("b.js", "b\n");
  put("gone.js", "x\n");
  git("add", "-A");
  git("commit", "-qm", "first");
});
afterEach(async () => { await go("stop", spec()); for (const d of [repo, tmp]) rmSync(d, { recursive: true, force: true }); });

test("commits only the chosen step and leaves the rest alone", async () => {
  const now = "ONE\r\ntwo\r\nthree\r\nfour\r\nFIVE é";
  put("a.js", now); put("b.js", "B\n"); put("new.js", "n\n");
  write([["a.js", 2]], [["a.js", 1]], [["new.js", 1]]);
  await serve();
  const { id } = await press(0, "Only five");
  assert.ok(id);
  assert.equal(git("show", "HEAD:a.js"), "one\r\ntwo\r\nthree\r\nfour\r\nFIVE é");
  assert.equal(git("log", "-1", "--format=%an|%B").trim(), "Sam|Only five");
  assert.equal(git("diff", "--name-only", "HEAD~1", "HEAD").trim(), "a.js");
  assert.equal(git("diff", "--cached", "--name-only"), "");
  assert.equal(readFileSync(path.join(repo, "a.js"), "utf8"), now);
  const s = await state();
  assert.deepEqual(s.steps.map((x) => x.files.length), [0, 1, 1]);
  assert.equal(s.steps[0].commit, id);
  assert.match((await press(0)).error, /nothing left/);
  await press(1);
  assert.equal(git("show", "HEAD:a.js"), now);
  await press(2);
  assert.equal(git("show", "HEAD:new.js"), "n\n");
});

test("commit all takes everything except possible secrets, then ends the wait", async () => {
  put("a.js", "1\n"); put("pic.bin", "a\0b"); put("package-lock.json", "{}"); put(".env", "TOKEN=x"); put("*.js", "star\n");
  rmSync(path.join(repo, "gone.js"));
  write([["a.js", 1]]);
  await serve();
  assert.deepEqual((await state()).secret, [".env"]);
  const waiting = go("wait", spec(), "--seconds", "20");
  assert.ok((await press(null, "Everything")).id);
  assert.match((await waiting).out, /committed everything/);
  assert.equal(git("status", "--porcelain", "-uall").trim(), "?? .env");
  assert.equal(git("ls-tree", "--name-only", "HEAD", "gone.js"), "");
});

test("keeps what the user staged", async () => {
  put("a.js", "1\n"); put("b.js", "staged\n"); git("add", "b.js");
  write([["a.js", 1]], [["b.js", 1]]);
  await serve();
  await press(0);
  assert.equal(git("diff", "--cached", "--name-only").trim(), "b.js");
  put("b.js", "later\n");
  assert.match((await press(1)).error, /staged a different version of b\.js/);
  assert.equal(git("show", ":b.js"), "staged\n");
});

test("works on a branch where part of the work is already committed", async () => {
  git("checkout", "-qb", "feature");
  put("b.js", "B\n"); git("commit", "-qam", "second"); put("a.js", "1\n");
  write([["b.js", 1]], [["a.js", 1]]);
  await serve();
  const s = await state();
  assert.deepEqual([s.branch, s.left, ...s.steps.map((x) => x.files.length)], ["feature", 1, 0, 1]);
});

test("shows why git refused a commit, and commits nothing", { skip: process.platform === "win32" }, async () => {
  put("a.js", "1\n");
  put(".git/hooks/pre-commit", "#!/bin/sh\necho tests failed\nexit 1\n");
  chmodSync(path.join(repo, ".git/hooks/pre-commit"), 0o755);
  write([["a.js", 1]]);
  await serve();
  assert.match((await press(0)).error, /tests failed/);
  assert.equal(git("log", "--format=%s").trim(), "first");
});

test("refuses to commit code the user has not seen", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  await serve();
  const { stamp } = await state();
  put("a.js", "2\n");
  assert.match((await call("commit", { step: 0, message: "m", stamp })).json.error, /code changed/);
});

test("passes a request to the agent and back", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  await serve();
  const waiting = go("wait", spec(), "--seconds", "20");
  await call("change", { step: 0, message: "Make it 2", showing: "code" });
  const { out } = await waiting;
  for (const x of ["Request 1", "Step 0", "a.js:1-1", "the code", "Make it 2"]) assert.ok(out.includes(x), x);
  assert.match((await go("wait", spec(), "--seconds", "20")).out, /Make it 2/, "an unfinished request is given again");
  assert.match((await press(0)).error, /still working/);
  put("a.js", "2\nb\n"); put("c.js", "c\n");
  write([["a.js", 7]]);
  assert.match((await go("done", spec(), "1", "It is 2")).err, /no block 7/);
  write([["a.js", 1]]);
  assert.equal((await go("done", spec(), "1", "It is 2")).code, 0);
  assert.equal((await state()).requests[0].note, "It is 2");
  assert.match((await go("wait", spec(), "--seconds", "1")).out, /No request yet/);
});

test("answers only its own page", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  await serve();
  const { origin } = new URL(url), body = { step: 0, message: "m", stamp: (await state()).stamp };
  assert.equal((await call("", null, {}, `${origin}/`)).code, 404);
  assert.equal((await call("state", null, { host: "evil.example" })).code, 404);
  for (const headers of [{}, { origin: "null" }, { origin: "https://evil.example" }]) assert.equal((await call("commit", body, headers)).code, 403);
  assert.equal((await call("done", { id: 1 })).code, 403);
  assert.equal(git("log", "--format=%s").trim(), "first");
});

test("starts once and stops cleanly", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  await serve();
  const first = url;
  await serve();
  assert.equal(url, first);
  assert.equal((await go("stop", spec())).code, 0);
  for (let i = 0; i < 30 && existsSync(path.join(tmp, ".walkthrough-server.json")); i++) await new Promise((r) => setTimeout(r, 50));
  assert.match((await go("wait", spec())).err, /not running/);
});

// The private link lets its holder commit, so the agent must never be shown it.
const secret = () => new URL(link()).pathname.split("/")[1];

test("opens the page in the browser without showing the agent its private link", { skip: process.platform !== "linux" }, async () => {
  const bin = path.join(tmp, ".bin"), seen = path.join(tmp, ".seen");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "xdg-open"), `#!/bin/sh\nprintf %s "$1" > "${seen}"\n`);
  chmodSync(path.join(bin, "xdg-open"), 0o755);
  put("a.js", "1\n");
  write([["a.js", 1]]);
  const r = await run({ PATH: `${bin}:${process.env.PATH}`, DISPLAY: ":0" }, "serve", spec());
  assert.equal(r.code, 0, r.err);
  assert.equal(readFileSync(seen, "utf8"), link());
  assert.match(r.out, /open in the user's browser/);
  assert.ok(!(r.out + r.err).includes(secret()));
});

test("says how the user can open the page when no browser opens", { skip: process.platform !== "linux" }, async () => {
  const bin = path.join(tmp, ".bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "xdg-open"), "#!/bin/sh\nexit 3\n");
  chmodSync(path.join(bin, "xdg-open"), 0o755);
  put("a.js", "1\n");
  write([["a.js", 1]]);
  for (const env of [{ DISPLAY: ":0" }, { DISPLAY: "", WAYLAND_DISPLAY: "" }]) {
    const r = await run({ PATH: `${bin}:${process.env.PATH}`, ...env }, "serve", spec());
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /did not open[\s\S]*walkthrough\.mjs" link "/);
    assert.ok(!(r.out + r.err).includes(secret()));
  }
});

test("shows the private link only in a person's own terminal", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  const started = await serve();
  assert.ok(!(started.out + started.err).includes(secret()));
  const r = await go("link", spec());
  assert.equal(r.code, 1);
  assert.match(r.err, /own terminal/);
  assert.ok(!(r.out + r.err).includes(secret()));
});

// A browser built into the agent's app is opened by the agent, so it gets an address that works once.
const visit = (address, headers = {}) => new Promise((r, no) => http.get(address, { headers, agent: false }, (res) => { let s = ""; res.on("data", (c) => (s += c)).on("end", () => r({ code: res.statusCode, headers: res.headers, text: s })); }).on("error", no));
const inApp = async () => { const r = await go("serve", spec(), "--in-app"); assert.equal(r.code, 0, r.err); return { ...r, address: r.out.match(/http:\S+/)[0] }; };

test("opens in the agent's own browser with an address that works once", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  const r = await inApp();
  assert.ok(!(r.out + r.err).includes(secret()));
  const first = await visit(r.address);
  assert.equal(first.code, 303);
  const [set] = first.headers["set-cookie"], cookie = set.split(";")[0], room = new URL(first.headers.location, r.address).href;
  assert.match(set, /; HttpOnly/);
  assert.match(set, /; SameSite=Strict/);
  assert.ok(set.includes(`; Path=${new URL(room).pathname}`), "the cookie goes to this page only, not to other local servers");
  assert.ok(!set.includes(secret()) && !room.includes(secret()));
  assert.equal((await visit(r.address)).code, 410);
  assert.match((await visit(room, { cookie })).text, /All of it/);
  for (const headers of [{}, { cookie: cookie.slice(0, -1) + "x" }]) assert.equal((await visit(room, headers)).code, 404);

  const origin = new URL(room).origin, { stamp } = (await call("state", null, { cookie }, room)).json, body = { step: 0, message: "From the app", stamp };
  assert.equal((await call("commit", body, { origin }, room)).code, 404);
  assert.equal((await call("commit", body, { cookie, origin: "http://127.0.0.1:1" }, room)).code, 403);
  assert.ok((await call("commit", body, { cookie, origin }, room)).json.id);
  assert.equal(git("log", "-1", "--format=%s").trim(), "From the app");
});

test("gives a new one-time address for a page that is already running", async () => {
  put("a.js", "1\n");
  write([["a.js", 1]]);
  const one = await inApp(), first = link(), two = await inApp();
  assert.equal(link(), first);
  assert.notEqual(one.address, two.address);
  assert.equal((await visit(one.address)).code, 410, "asking again ends the earlier address");
  assert.equal((await visit(two.address)).code, 303);
});

test("does not open the user's browser as well", { skip: process.platform !== "linux" }, async () => {
  const bin = path.join(tmp, ".bin"), seen = path.join(tmp, ".seen");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "xdg-open"), `#!/bin/sh\ntouch "${seen}"\n`);
  chmodSync(path.join(bin, "xdg-open"), 0o755);
  put("a.js", "1\n");
  write([["a.js", 1]]);
  assert.equal((await run({ PATH: `${bin}:${process.env.PATH}`, DISPLAY: ":0" }, "serve", spec(), "--in-app")).code, 0);
  assert.ok(!existsSync(seen));
});
