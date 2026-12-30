// Reads a change from git and turns it into the walkthrough page.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "template.html");
const ICON = path.join(path.dirname(TEMPLATE), "icon.svg");
const IMAGES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
// Possible secrets. Never copied into the page and never committed from it.
export const SECRET = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa))$/i;
// Generated files nobody reads. Never copied into the page.
const GENERATED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|composer\.lock|Gemfile\.lock|go\.sum|.*\.min\.(js|css)|.*\.map)$/i;
const LEFT_OUT = { test: (f) => SECRET.test(f) || GENERATED.test(f) };

export class Stop extends Error {}
export const run = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 29, stdio: ["ignore", "pipe", "pipe"] });
export const quiet = (args, cwd) => { try { return run(args, cwd).trim(); } catch { return ""; } };

function findBase(root, wanted) {
  const real = (ref) => quiet(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], root);
  const from = (ref) => { const id = real(ref); return id && (quiet(["merge-base", id, "HEAD"], root) || id); };
  if (wanted) {
    const id = from(wanted);
    if (!id) throw new Stop(`Cannot find "${wanted}" in this repository.`);
    return id;
  }
  for (const ref of ["refs/remotes/origin/HEAD", "origin/main", "origin/master", "main", "master"]) {
    const id = from(ref);
    if (id) return id;
  }
  throw new Stop("Cannot tell which branch this work started from. Pass --base <ref>.");
}

// Every line of a file as { c: " " | "+" | "-", t: text, o: old line, w: new line, b: block }
function number(raw) {
  let o = 1, w = 1, b = 0, last = " ";
  return raw.map(([c, t]) => {
    if (c !== " " && last === " ") b++;
    last = c;
    return { c, t, o: c === "+" ? 0 : o++, w: c === "-" ? 0 : w++, b: c === " " ? 0 : b };
  });
}
const textLines = (s) => { const a = s.split("\n"); if (a.at(-1) === "") a.pop(); return a.map((l) => l.replace(/\r$/, "")); };
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

// quietly: an empty change is fine.
export function readChange(wanted, quietly) {
  const root = quiet(["rev-parse", "--show-toplevel"], process.cwd());
  if (!root) throw new Stop("Run this inside a git project.");
  const base = findBase(root, wanted);
  const files = {}, skipped = [];
  const names = run(["diff", "--no-ext-diff", "--no-renames", "--name-only", "-z", base, "--"], root).split("\0").filter(Boolean);
  for (const f of names) {
    if (LEFT_OUT.test(f)) { skipped.push(f); continue; }
    const out = run(["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", "-U9999999", base, "--", f], root);
    const at = out.search(/^@@ /m);
    if (at < 0) { skipped.push(f); continue; }
    files[f] = number(textLines(out.slice(out.indexOf("\n", at) + 1)).filter((l) => l[0] !== "\\").map((l) => [l[0] || " ", l.slice(1)]));
  }
  for (const f of run(["ls-files", "--others", "--exclude-standard", "-z"], root).split("\0").filter(Boolean)) {
    if (LEFT_OUT.test(f) || f.endsWith("/")) { skipped.push(f); continue; }
    const buf = readFileSync(path.join(root, f));
    if (isBinary(buf) || !buf.length) skipped.push(f);
    else files[f] = number(textLines(buf.toString("utf8")).map((l) => ["+", l]));
  }
  if (!quietly && !Object.keys(files).length && !skipped.length) throw new Stop("Nothing has changed. Pass --base <ref> to compare with something else.");
  return { root, base, files, skipped };
}

// live: the page is served by server.mjs, so it can commit and send requests.
export function makePage(specPath, { root, files: changed, skipped }, live = false) {
  const files = { ...changed };
  let spec;
  try { spec = JSON.parse(readFileSync(specPath, "utf8")); } catch (e) { throw new Stop(`Cannot read ${specPath}: ${e.message}`); }
  const dir = path.dirname(path.resolve(specPath));
  const errors = [], warnings = [], used = new Set(), assets = [], seen = new Map();
  const bad = (where, what) => errors.push(`${where}: ${what}`);
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const list = (v, where) => { if (v === undefined) return []; if (Array.isArray(v)) return v; bad(where, "must be a list"); return []; };
  const text = (obj, key, where, max, optional) => {
    const v = obj?.[key];
    if (v === undefined && optional) return "";
    if (typeof v !== "string" || !v.trim()) { bad(where, `"${key}" needs some text`); return ""; }
    const n = v.trim().split(/\s+/).length;
    if (n > max) warnings.push(`${where}: "${key}" has ${n} words. Aim for ${max} or fewer.`);
    return v.trim();
  };
  const asset = (name, where, type) => {
    if (typeof name !== "string") { bad(where, "needs a file name"); return -1; }
    const full = path.resolve(dir, name);
    if (seen.has(full)) return seen.get(full);
    if (!existsSync(full)) { bad(where, `cannot find ${full}`); return -1; }
    const mime = IMAGES[path.extname(full).toLowerCase()];
    if (type === "images" && !mime) { bad(where, "use a PNG, JPG, WebP or GIF image"); return -1; }
    assets.push(type === "images" ? `data:${mime};base64,${readFileSync(full).toString("base64")}` : readFileSync(full, "utf8"));
    seen.set(full, assets.length - 1);
    return assets.length - 1;
  };
  const play = (v, where) => list(v, where).map((p, i) => {
    const at = `${where}[${i}]`, side = (k) => list(p?.[k], `${at}.${k}`).map((a) => {
      if (!isObj(a) || !["click", "choose", "type", "call"].some((x) => typeof a[x] === "string")) bad(`${at}.${k}`, "each action needs click, choose, type or call");
      return a;
    });
    return { text: text(p, "text", at, 16), before: side("before"), after: side("after") };
  });
  const demo = (d, where) => {
    if (d === undefined) return null;
    if (!isObj(d) || !["images", "live", "html"].includes(d.type)) { bad(where, '"type" must be images, live or html'); return null; }
    if (d.type === "live") {
      const url = (k) => {
        try { const u = new URL(d[k]); if (/^https?:$/.test(u.protocol) && ["localhost", "127.0.0.1"].includes(u.hostname)) return u.href; } catch {}
        bad(`${where}.${k}`, "needs an address on localhost or 127.0.0.1");
        return "";
      };
      if (d.mark || d.play) bad(where, '"mark" and "play" do not work with type live');
      if (d.height !== undefined && !(d.height >= 200 && d.height <= 2000)) bad(where, '"height" must be from 200 to 2000');
      return { type: "live", before: url("before"), after: url("after"), height: d.height || 640, mark: {}, play: [] };
    }
    const mark = {};
    for (const k of ["before", "after"]) {
      const m = d.mark?.[k];
      if (m === undefined) continue;
      const ok = d.type === "html" ? typeof m === "string" : Array.isArray(m) && m.length === 4 && m.every((n) => typeof n === "number" && n >= 0 && n <= 100);
      if (ok) mark[k] = m; else bad(`${where}.mark.${k}`, d.type === "html" ? "must be a CSS selector" : "must be four numbers from 0 to 100");
    }
    if (d.type === "images" && d.play) bad(where, '"play" only works with type html');
    return { type: d.type, before: asset(d.before, `${where}.before`, d.type), after: asset(d.after, `${where}.after`, d.type), mark, play: d.type === "html" ? play(d.play, `${where}.play`) : [] };
  };
  const change = (c, where) => {
    const out = { file: c?.file, title: text(c, "title", where, 12), why: text(c, "why", where, 25, true), how: text(c, "how", where, 40), rows: [] };
    const lines = files[c?.file];
    if (!lines) { bad(where, `"${c?.file}" is not a changed file. Copy the name from the diff command.`); return out; }
    const idx = lines.flatMap((l, i) => (l.b === c.block ? [i] : []));
    if (!Number.isInteger(c.block) || !idx.length) { bad(where, `${c.file} has no block ${c.block}. Run the diff command again.`); return out; }
    let rows = idx;
    if (c.lines !== undefined) {
      const [a, b] = Array.isArray(c.lines) ? c.lines : [];
      if (!Number.isInteger(a) || !Number.isInteger(b)) { bad(where, '"lines" must be two line numbers'); return out; }
      rows = idx.filter((i) => { const n = lines[i].w || lines[i].o; return n >= a && n <= b; });
      if (!rows.length) { bad(where, `lines ${a} to ${b} are not in block ${c.block}`); return out; }
    }
    if (rows.length > 30) warnings.push(`${where}: shows ${rows.length} lines. Use "lines" to show only the part that matters.`);
    used.add(`${c.file}#${c.block}`);
    out.rows = rows;
    return out;
  };

  if (!isObj(spec)) throw new Stop("spec.json must hold an object.");
  const blocks = [];
  const data = { live, title: text(spec, "title", "spec", 10), note: text(spec, "note", "spec", 25, true), steps: [], fixes: [], names: {}, assets, skipped };
  const steps = list(spec.steps, "steps");
  if (!steps.length || steps.length > 6) bad("steps", "write 1 to 6 steps");
  steps.forEach((s, i) => {
    const at = `steps[${i}]`;
    const step = { name: text(s, "name", at, 3), heading: text(s, "heading", at, 12), text: text(s, "text", at, 30), demo: demo(s?.demo, `${at}.demo`), changes: list(s?.changes, `${at}.changes`).map((c, j) => change(c, `${at}.changes[${j}]`)) };
    if (!step.demo && !step.changes.length) bad(at, "needs a demo or changes");
    if (s?.problem !== undefined) {
      const w = `${at}.problem`, p = s.problem;
      step.problem = { title: text(p, "title", w, 14), text: text(p, "text", w, 35), play: play(p?.play, `${w}.play`) };
      if (step.problem.play.length && step.demo?.type !== "html") bad(w, '"play" needs a clickable demo in this step');
      data.fixes.push({ title: step.problem.title, fix: text(p, "fix", w, 50) });
    }
    if (s?.commit !== undefined) step.commit = text(s, "commit", at, 15);
    const mine = [...step.changes.map((c, j) => ({ file: c.file, block: s.changes[j]?.block })), ...list(s?.also, `${at}.also`)];
    for (const b of mine.slice(step.changes.length)) if (!files[b?.file]?.some((l) => l.b === b.block && l.b)) bad(`${at}.also`, `${b?.file} has no block ${b?.block}`);
    blocks.push(mine.map(({ file, block }) => ({ file, block })));
    data.steps.push(step);
  });
  list(spec.fixes, "fixes").forEach((f, i) => data.fixes.push({ title: text(f, "title", `fixes[${i}]`, 14), fix: text(f, "fix", `fixes[${i}]`, 50) }));
  list(spec.related, "related").forEach((f, i) => {
    const full = path.resolve(root, String(f)), rel = path.relative(root, full).split(path.sep).join("/");
    if (rel.startsWith("..") || LEFT_OUT.test(rel) || !existsSync(full)) return bad(`related[${i}]`, `cannot use ${f}`);
    if (!files[rel]) files[rel] = number(textLines(readFileSync(full, "utf8")).map((l) => [" ", l]));
  });
  if (spec.names !== undefined && !isObj(spec.names)) bad("names", "must be an object");
  for (const [k, v] of Object.entries(isObj(spec.names) ? spec.names : {})) {
    if (!/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(k) || typeof v !== "string") bad(`names.${k}`, "use a plain name from the code and a short text");
    else data.names[k] = v;
  }
  if (errors.length) throw new Stop(`The spec has ${errors.length} ${errors.length === 1 ? "problem" : "problems"}:\n- ${errors.join("\n- ")}`);

  // Small blocks nobody explained, such as imports, are committed with the first step that touches their file.
  for (const [file, ls] of Object.entries(files)) {
    const step = blocks.find((x) => x.some((b) => b.file === file));
    const taken = new Set(blocks.flat().filter((b) => b.file === file).map((b) => b.block));
    if (step) for (const b of new Set(ls.map((l) => l.b))) if (b && !taken.has(b)) step.push({ file, block: b });
  }
  data.files = Object.fromEntries(Object.entries(files).map(([f, ls]) => [f, ls.map((l) => l.c + l.t)]));
  data.rest = Object.entries(files).flatMap(([file, ls]) => {
    const left = [...new Set(ls.map((l) => l.b).filter(Boolean))].filter((b) => !used.has(`${file}#${b}`));
    return left.length ? [{ file, count: left.length }] : [];
  });
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fill = { "{{TITLE}}": esc(data.title), "{{ICON}}": `data:image/svg+xml;base64,${readFileSync(ICON).toString("base64")}`, "{{DATA}}": JSON.stringify(data).replace(/</g, "\\u003c") };
  const html = readFileSync(TEMPLATE, "utf8").replace(/\{\{(TITLE|ICON|DATA)\}\}/g, (m) => fill[m]);
  return { html, data, blocks, warnings };
}
