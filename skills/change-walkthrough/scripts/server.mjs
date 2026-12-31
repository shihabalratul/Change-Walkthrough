// Serves the walkthrough on this computer only, so its buttons can commit and send requests to the agent.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { SECRET, Stop, makePage, quiet, readChange, run } from "./lib.mjs";

const IDLE = 2 * 60 * 60 * 1000;
// How long a one-time address for the agent's own browser can wait to be opened.
const INVITE = 10 * 60 * 1000;
const sha1 = (s) => createHash("sha1").update(s).digest("hex");

// Where each block sits in the current file: after line lo, before line hi.
function spans(lines) {
  const out = {};
  let last = 0, open = 0;
  for (const l of lines) {
    if (l.b !== open) {
      if (open) out[open][1] = l.w;
      if (l.b) out[l.b] = [last, Infinity];
      open = l.b;
    }
    if (l.w) last = l.w;
  }
  return out;
}

// The uncommitted blocks that make up the given blocks of the walkthrough.
export function pick(change, head, blocks) {
  const out = new Map();
  for (const { file, block } of blocks) {
    if (!head.files[file]) continue;
    const [lo, hi] = spans(change.files[file])[block];
    for (const [b, [l, h]] of Object.entries(spans(head.files[file]))) {
      if (Math.max(lo, l) < Math.min(hi, h)) out.set(file, (out.get(file) || new Set()).add(Number(b)));
    }
  }
  return out;
}

const split = (buf) => buf.toString("latin1").match(/[^\n]*\n|[^\n]+$/g) || [];

// Commits only the picked blocks. Never touches the working files, or anything the user staged.
// picks: Map of file to a Set of block numbers, or null for the whole file.
export function commit(root, head, picks, message) {
  if (!picks.size) throw new Stop("There is nothing left to commit here.");
  if (!message.trim()) throw new Stop("Write a short commit message.");
  for (const f of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"]) {
    if (existsSync(path.resolve(root, quiet(["rev-parse", "--git-path", f], root)))) throw new Stop("Git is in the middle of a merge or rebase. Finish that first.");
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "walkthrough-index-"));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(tmp, "index"), GIT_TERMINAL_PROMPT: "0" };
  const git = (args, input = "") => execFileSync("git", args, { cwd: root, env, input, maxBuffer: 1 << 29, timeout: 120000, stdio: ["pipe", "pipe", "pipe"] });
  const staged = (f, e) => { const [mode, id] = execFileSync("git", ["--literal-pathspecs", "ls-files", "-s", "--", f], { cwd: root, env: e, encoding: "utf8" }).split(/\s/); return id ? `${mode} ${id}` : ""; };
  try {
    git(["read-tree", "HEAD"]);
    const sync = [];
    for (const [f, blocks] of picks) {
      const [mode, , old] = quiet(["ls-tree", "HEAD", "--", f], root).split(/\s/);
      const was = old ? `${mode} ${old}` : "", mine = staged(f, process.env);
      git(["--literal-pathspecs", "add", "-A", "-f", "--", f]);
      const full = staged(f, env);
      if (mine === was) sync.push(f);
      else if (mine !== full) throw new Stop(`You have staged a different version of ${f}. Commit or unstage it first.`);
      const lines = head.files[f], count = lines ? Math.max(...lines.map((l) => l.b)) : 0;
      if (!blocks || blocks.size === count) continue;
      const [newMode, id] = full.split(" ");
      const before = split(git(["cat-file", "blob", old])), after = split(git(["cat-file", "blob", id]));
      const kept = lines.flatMap((l) => (l.c === "+" ? (blocks.has(l.b) ? [after[l.w - 1]] : []) : l.c === "-" && blocks.has(l.b) ? [] : [before[l.o - 1]]));
      const text = kept.map((t, i) => (i < kept.length - 1 && !t.endsWith("\n") ? `${t}\n` : t)).join("");
      const blob = git(["hash-object", "-w", "--stdin"], Buffer.from(text, "latin1")).toString().trim();
      git(["update-index", "--add", "--cacheinfo", newMode, blob, f]);
    }
    try {
      git(["commit", "-q", "-F", "-"], message.trim() + "\n");
    } catch (e) {
      throw new Stop(`Git did not make the commit.\n${`${e.stderr || ""}${e.stdout || ""}`.trim() || e.message}`);
    }
    if (sync.length) run(["--literal-pathspecs", "reset", "-q", "--", ...sync], root);
    return run(["rev-parse", "--short", "HEAD"], root).trim();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function serve(spec, base, stateFile) {
  const root = quiet(["rev-parse", "--show-toplevel"], process.cwd()), dir = path.dirname(spec);
  const token = randomBytes(24).toString("hex"), requests = [], commits = {};
  // A browser the agent opens gets in with a one-time address, then a cookie that only that browser holds.
  // The cookie is limited to the room's path, because browsers send cookies to every port on this computer.
  const room = `page-${randomBytes(6).toString("hex")}`, pass = randomBytes(24).toString("hex");
  let invite = null;
  let cache = {}, waiting = null, finished = false, used = Date.now(), origin = "";

  const files = (r, w) => {
    try { return r.length ? r.map((f) => { try { const s = statSync(path.join(w, f)); return `${f}:${s.mtimeMs}:${s.size}`; } catch { return f; } }).join() : ""; } catch { return ""; }
  };
  // Everything the page shows, worked out again only when something on disk has changed.
  function view() {
    const mark = [quiet(["rev-parse", "HEAD"], root), quiet(["status", "--porcelain", "-z", "-uall"], root), files(cache.names || [], root), files(readdirSync(dir).filter((f) => !f.startsWith(".")), dir)].join("|");
    if (cache.mark === mark) return cache;
    const change = readChange(base, true), head = readChange("HEAD", true);
    const next = { change, head, names: [...Object.keys(change.files), ...change.skipped] };
    try {
      const page = makePage(spec, change, true);
      next.page = page;
      next.stamp = sha1(JSON.stringify([page.html]));
      next.picks = page.blocks.map((b) => pick(change, head, b));
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      next.error = e.message;
      next.stamp = sha1(e.message);
    }
    next.all = new Map([...Object.keys(head.files), ...head.skipped.filter((f) => !SECRET.test(f) && !f.endsWith("/"))].map((f) => [f, null]));
    next.secret = head.skipped.filter((f) => SECRET.test(f));
    // The mark must cover the files just read, so work it out again next time if the list grew.
    next.mark = cache.names?.join() === next.names.join() ? mark : "";
    return (cache = next);
  }
  function state() {
    const v = view();
    return {
      stamp: v.stamp, error: v.error || "", left: v.all.size, all: [...v.all.keys()], secret: v.secret,
      branch: quiet(["branch", "--show-current"], root) || "no branch", listening: !!waiting,
      steps: (v.picks || []).map((p, i) => ({ files: [...p.keys()], commit: commits[i] || "" })),
      requests: requests.map(({ id, step, done, note, taken }) => ({ id, step, done, note, taken })),
    };
  }
  const tell = () => {
    if (!waiting) return;
    const r = requests.find((x) => !x.done);
    if (!r && !finished) return;
    const res = waiting;
    waiting = null;
    if (r) r.taken = true;
    if (!r) finished = false;
    res.json(r ? { request: r } : { finished: true });
  };
  const actions = {
    commit({ step, message, stamp }) {
      const v = view();
      if (v.error || stamp !== v.stamp) throw new Stop("The code changed since you opened this page. Reload it and look again.");
      if (requests.some((r) => !r.done)) throw new Stop("Your agent is still working on a change. Commit when it has finished.");
      const picks = step === null ? v.all : v.picks[step];
      if (!picks) throw new Stop("There is no such step.");
      const id = commit(root, v.head, picks, String(message || ""));
      v.picks.forEach((p, i) => { if (p.size && (step === null || i === step)) commits[i] = id; });
      cache.mark = "";
      if (!state().left) { finished = true; tell(); }
      return { id };
    },
    change({ step, message, showing }) {
      if (typeof message !== "string" || !message.trim()) throw new Stop("Write what you want changed.");
      const v = view(), s = v.page?.data.steps[step];
      const places = s ? s.changes.map((c) => { const n = c.rows.map((i) => v.change.files[c.file][i].w).filter(Boolean); return n.length ? `${c.file}:${n[0]}-${n.at(-1)}` : `${c.file} (removed lines)`; }) : [];
      requests.push({ id: requests.length + 1, step: s ? step : null, name: s?.name || "", heading: s?.heading || "", showing: showing === "code" ? "code" : "demo", places, message: message.trim(), done: false });
      tell();
      return {};
    },
    done({ id, note }) {
      const r = requests.find((x) => x.id === id);
      if (!r) throw new Stop(`There is no request ${id}.`);
      cache.mark = "";
      const v = view();
      if (v.error) throw new Stop(`The code changed, so spec.json needs an update before the user can see it.\n${v.error}`);
      r.done = true;
      r.note = String(note || "");
      return { warnings: v.page.warnings };
    },
    invite() {
      invite = { code: randomBytes(24).toString("hex"), until: Date.now() + INVITE };
      return { address: `${origin}/open/${invite.code}` };
    },
    stop() { setTimeout(() => close(), 50); return {}; },
  };
  const server = http.createServer((req, res) => {
    const send = (code, type, body) => { if (!res.writableEnded) res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors 'none'" }).end(body); };
    res.json = (body, code = 200) => send(code, "application/json", JSON.stringify(body));
    const [, key, what = "", more] = (req.url || "").split("/");
    // Host stops other sites that point their name at this computer. The key, or the cookie, stops everyone else.
    if (`http://${req.headers.host}` !== origin || more !== undefined) return send(404, "text/plain", "Not found");
    if (key === "open" && req.method === "GET") {
      if (!invite || what !== invite.code || Date.now() > invite.until) return send(410, "text/plain", "This address was already used or is too old. Ask your agent to open the page again.");
      invite = null;
      res.setHeader("Set-Cookie", `walkthrough=${pass}; Path=/${room}/; HttpOnly; SameSite=Strict`);
      res.setHeader("Location", `/${room}/`);
      return send(303, "text/plain", "");
    }
    const known = key === room && (req.headers.cookie || "").split("; ").includes(`walkthrough=${pass}`);
    if (key !== token && !known) return send(404, "text/plain", "Not found");
    used = Date.now();
    const guard = (fn) => { try { fn(); } catch (e) { if (!(e instanceof Stop)) console.error(e); res.json({ error: e.message }, 409); } };
    if (req.method === "GET" && what === "") return guard(() => {
      const v = view();
      const why = (v.error || "").replace(/[&<]/g, (c) => ({ "&": "&amp;", "<": "&lt;" })[c]);
      send(200, "text/html; charset=utf-8", v.error ? `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="4"><title>Updating</title><body style="font:18px/1.5 sans-serif;max-width:40em;margin:3em auto;padding:0 1em"><h1>The code changed</h1><p>This page needs an update from your agent. It reloads by itself when that is done.</p><pre style="white-space:pre-wrap;font-size:14px">${why}</pre>` : v.page.html);
    });
    if (req.method === "GET" && what === "state") return guard(() => res.json(state()));
    if (req.method !== "POST") return send(404, "text/plain", "Not found");
    // Page buttons come from this page only. Agent commands come from no page at all.
    const page = ["commit", "change"].includes(what);
    if (page ? req.headers.origin !== origin : req.headers.origin !== undefined) return res.json({ error: "Not allowed" }, 403);
    if (what === "wait") {
      waiting?.json({ replaced: true });
      waiting = res;
      res.on("close", () => { if (waiting === res) waiting = null; used = Date.now(); });
      return tell();
    }
    let body = "";
    req.setEncoding("utf8").on("data", (c) => { body += c; if (body.length > 1e5) req.destroy(); }).on("end", () => guard(() => {
      if (!Object.hasOwn(actions, what)) return send(404, "text/plain", "Not found");
      let input;
      try { input = JSON.parse(body || "{}"); } catch { throw new Stop("That request could not be read."); }
      res.json(actions[what](input));
    }));
  });
  const close = () => { rmSync(stateFile, { force: true }); process.exit(0); };
  setInterval(() => { if (!waiting && Date.now() - used > IDLE) close(); }, 60000);
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, close);
  server.listen(0, "127.0.0.1", () => {
    origin = `http://127.0.0.1:${server.address().port}`;
    writeFileSync(stateFile, JSON.stringify({ url: `${origin}/${token}/`, base }), { mode: 0o600 });
  });
}
