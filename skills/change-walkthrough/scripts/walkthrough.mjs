#!/usr/bin/env node
// The commands an agent runs. No dependencies.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Stop, makePage, readChange } from "./lib.mjs";

const USAGE = `Usage, from inside the project:
  node walkthrough.mjs diff [--base <ref>]
  node walkthrough.mjs serve <spec.json> [--base <ref>] [--in-app | --no-open]
  node walkthrough.mjs wait <spec.json> [--seconds <n>]
  node walkthrough.mjs done <spec.json> <request number> "<what you changed>"
  node walkthrough.mjs stop <spec.json>
  node walkthrough.mjs build <spec.json> -o <page.html> [--base <ref>]

For a person, in their own terminal:
  node walkthrough.mjs link <spec.json>`;
// Longest block the diff command prints in full, to keep an agent's reading short.
const MAX_BLOCK = 60;

function options(argv) {
  const o = { rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base" || a === "--seconds" || a === "-o" || a === "--out") {
      if (!argv[i + 1]) throw new Stop(`${a} needs a value.`);
      o[{ "--base": "base", "--seconds": "seconds" }[a] || "out"] = argv[++i];
    } else if (a === "--no-open") o.noOpen = true;
    else if (a === "--in-app") o.inApp = true;
    else if (a.startsWith("-")) throw new Stop(`Unknown option ${a}.\n${USAGE}`);
    else o.rest.push(a);
  }
  return o;
}

function showDiff(o) {
  const { base, files, skipped } = readChange(o.base);
  const out = [`Compared with ${base.slice(0, 10)}. Use the file name and block number in spec.json.`];
  for (const [f, lines] of Object.entries(files)) {
    out.push("", `== ${f}`);
    const size = {}, shown = {};
    for (const l of lines) if (l.b) size[l.b] = (size[l.b] || 0) + 1;
    lines.forEach((l, i) => {
      if (l.b && lines[i - 1]?.b !== l.b) out.push(`-- block ${l.b}`);
      if (l.b && size[l.b] > MAX_BLOCK + 5) {
        shown[l.b] = (shown[l.b] || 0) + 1;
        if (shown[l.b] === MAX_BLOCK + 1) out.push(`      ... ${size[l.b] - MAX_BLOCK} more lines in this block. Open the file if you need them.`);
        if (shown[l.b] > MAX_BLOCK) return;
      }
      if (lines.slice(Math.max(0, i - 2), i + 3).some((x) => x.b)) out.push(`${String(l.w || l.o).padStart(5)} ${l.c} ${l.t}`);
    });
  }
  if (skipped.length) out.push("", "Changed, but left out (binary, empty, generated or possibly secret):", ...skipped.map((f) => `   ${f}`));
  console.log(out.join("\n"));
}

function report({ data, warnings }) {
  for (const w of warnings) console.warn(`Warning: ${w}`);
  if (data.rest.length) console.log(`Not explained in a step (the page lists these): ${data.rest.map((r) => `${r.file} (${r.count})`).join(", ")}`);
}

function build(o) {
  if (!o.rest[0] || !o.out) throw new Stop(USAGE);
  const page = makePage(o.rest[0], readChange(o.base)), out = path.resolve(o.out);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, page.html);
  report(page);
  console.log(`Page: ${out}`);
}

const specOf = (o) => { if (!o.rest[0]) throw new Stop(USAGE); return path.resolve(o.rest[0]); };
const stateOf = (spec) => path.join(path.dirname(spec), ".walkthrough-server.json");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Talks to the running page. Resolves to null if it does not answer within the time given.
function ask(spec, what, body, seconds = 130) {
  let state;
  try { state = JSON.parse(readFileSync(stateOf(spec), "utf8")); } catch { throw new Stop("The page is not running. Start it with the serve command."); }
  return new Promise((done, fail) => {
    const req = http.request(state.url + what, { method: body ? "POST" : "GET", agent: false }, (res) => {
      let s = "";
      res.setEncoding("utf8").on("data", (c) => (s += c)).on("end", () => { clearTimeout(t); try { const r = JSON.parse(s); r.error && what !== "state" ? fail(new Stop(r.error)) : done(r); } catch { fail(new Stop("The page gave an answer that could not be read.")); } });
    });
    const t = setTimeout(() => { done(null); req.destroy(); }, seconds * 1000);
    req.on("error", () => { clearTimeout(t); fail(new Stop("The page is not running any more. Start it with the serve command.")); });
    req.end(body && JSON.stringify(body));
  });
}

// Opens the page in the user's browser. Resolves to false if that did not work.
function openBrowser(url) {
  if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return Promise.resolve(false);
  const [cmd, ...args] = { darwin: ["open"], win32: ["rundll32", "url.dll,FileProtocolHandler"] }[process.platform] || ["xdg-open"];
  return new Promise((done) => {
    const p = spawn(cmd, [...args, url], { detached: true, stdio: "ignore", windowsHide: true });
    // Some openers keep running for as long as the browser does.
    const t = setTimeout(() => done(true), 5000);
    p.on("error", () => { clearTimeout(t); done(false); }).on("exit", (code) => { clearTimeout(t); done(code === 0); });
    p.unref();
  });
}

async function start(o) {
  const spec = specOf(o), file = stateOf(spec);
  const change = readChange(o.base);
  report(makePage(spec, change));
  let running = false;
  if (existsSync(file)) { try { running = !!(await ask(spec, "state", null, 10)); } catch {} }
  if (!running) {
    rmSync(file, { force: true });
    const log = openSync(path.join(path.dirname(spec), ".walkthrough-server.log"), "a");
    spawn(process.execPath, [fileURLToPath(import.meta.url), "_server", spec, "--base", change.base], { cwd: change.root, detached: true, stdio: ["ignore", log, log], windowsHide: true }).unref();
    for (let i = 0; i < 100 && !existsSync(file); i++) await pause(100);
    await pause(100);
    if (!existsSync(file)) throw new Stop("The page could not start. Use the build command instead.");
  }
  if (o.inApp) {
    const { address } = await ask(spec, "invite", {}, 10) || {};
    if (!address) throw new Stop("The page did not answer. Run the serve command again.");
    console.log(`The page is ready. Open this address now in the browser built into your app:\n  ${address}\nIt works once. To open the page again, or if it did not open, run this command again. If you cannot open it there, run it without --in-app to use the user's own browser.`);
    return console.log("When it is open, run the wait command to get the user's requests.");
  }
  // The address lets whoever has it commit, so it goes to the browser and is never printed here, where an agent would read it.
  const opened = !o.noOpen && await openBrowser(JSON.parse(readFileSync(file, "utf8")).url);
  console.log(opened ? "The page is open in the user's browser." : `The page is ready, but a browser did not open. Ask the user to run this in their own terminal and open the link it gives:\n  node "${fileURLToPath(import.meta.url)}" link "${spec}"`);
  console.log("Now run the wait command to get the user's requests.");
}

function showLink(o) {
  const file = stateOf(specOf(o));
  if (!process.stdout.isTTY) throw new Stop("This link lets whoever has it commit, so it is only shown to a person. Ask the user to run this command in their own terminal.");
  if (!existsSync(file)) throw new Stop("The page is not running. Start it with the serve command.");
  console.log(JSON.parse(readFileSync(file, "utf8")).url);
}

async function wait(o) {
  const seconds = o.seconds === undefined ? 540 : Number(o.seconds);
  if (!(seconds > 0)) throw new Stop("--seconds needs a number.");
  const r = await ask(specOf(o), "wait", {}, seconds);
  if (!r) return console.log("No request yet. The page is still open. Run wait again to keep listening.");
  if (r.replaced) return console.log("Another wait command took over. Stop this one.");
  if (r.finished) return console.log("The user has committed everything. You are done. Run the stop command.");
  const q = r.request;
  console.log([`Request ${q.id} from the user${q.heading ? `, about the step "${q.name}" (${q.heading})` : ""}`, ...(q.places.length ? [`Code: ${q.places.join(", ")}`, `They were looking at: the ${q.showing}`] : []), "", q.message, "", `Make this change and do not commit it. Update spec.json and the demo to match, then run: done <spec.json> ${q.id} "<what you changed>"`].join("\n"));
}

try {
  const [command, ...rest] = process.argv.slice(2), o = options(rest);
  if (command === "diff") showDiff(o);
  else if (command === "build") build(o);
  else if (command === "serve") await start(o);
  else if (command === "link") showLink(o);
  else if (command === "wait") await wait(o);
  else if (command === "done") {
    const r = await ask(specOf(o), "done", { id: Number(o.rest[1]), note: o.rest[2] });
    for (const w of r?.warnings || []) console.warn(`Warning: ${w}`);
    console.log("The user can see it now. Run wait for the next request.");
  } else if (command === "stop") { await ask(specOf(o), "stop", {}); console.log("Stopped."); }
  else if (command === "_server") (await import("./server.mjs")).serve(o.rest[0], o.base, stateOf(o.rest[0]));
  else throw new Stop(USAGE);
} catch (e) {
  console.error(e instanceof Stop ? e.message : e.stderr || e.stack);
  process.exitCode = 1;
}
