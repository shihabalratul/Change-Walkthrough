import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), "../skills/change-walkthrough/scripts/walkthrough.mjs");
let repo, tmp;
const put = (f, s, root = repo) => { mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); writeFileSync(path.join(root, f), s); };
const git = (...a) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: repo });
const go = (...a) => spawnSync(process.execPath, [tool, ...a], { cwd: repo, encoding: "utf8" });
const step = (extra) => ({ name: "One", heading: "It adds", text: "Now it adds.", ...extra });
const build = (spec) => { put("spec.json", JSON.stringify(spec), tmp); return go("build", path.join(tmp, "spec.json"), "-o", path.join(tmp, "out.html")); };
const data = () => JSON.parse(readFileSync(path.join(tmp, "out.html"), "utf8").match(/<script type="application\/json" id="data">(.*)<\/script>/)[1]);

beforeEach(() => {
  repo = mkdtempSync(path.join(os.tmpdir(), "wt-"));
  tmp = mkdtempSync(path.join(os.tmpdir(), "wt-spec-"));
  git("init", "-q", "-b", "main");
  put("a.js", "one\ntwo\nthree\nfour\nfive\n");
  put("sp ace é.js", "x\n");
  git("add", "-A");
  git("commit", "-qm", "first");
});
afterEach(() => { for (const d of [repo, tmp]) rmSync(d, { recursive: true, force: true }); });

test("lists committed, uncommitted and new files with numbered blocks", () => {
  git("checkout", "-qb", "feature");
  put("a.js", "ONE\ntwo\nthree\nfour\nfive\n");
  git("commit", "-qam", "second");
  put("a.js", "ONE\ntwo\nthree\nfour\nFIVE\n");
  put("sp ace é.js", "y\n");
  put("new.js", "hello\n");
  const out = go("diff").stdout;
  assert.match(out, /== a\.js[\s\S]*block 1[\s\S]*block 2/);
  assert.match(out, /== sp ace é\.js/);
  assert.match(out, /== new\.js\n-- block 1\n\s+1 \+ hello/);
  assert.doesNotMatch(go("diff", "--base", "HEAD").stdout, /\+ ONE/);
});

test("leaves out secrets, lock files and binaries, and says so", () => {
  put(".env", "TOKEN=topsecret\n");
  put("package-lock.json", "{}\n");
  put("pic.bin", "a\0b");
  put("a.js", "1\n");
  const out = go("diff").stdout;
  assert.doesNotMatch(out, /topsecret/);
  for (const f of [".env", "package-lock.json", "pic.bin"]) assert.ok(out.includes(`   ${f}`), f);
  assert.equal(build({ title: "T", steps: [step({ changes: [{ file: "a.js", block: 1, title: "t", how: "h" }] })] }).status, 0);
  assert.doesNotMatch(readFileSync(path.join(tmp, "out.html"), "utf8"), /topsecret/);
});

test("copies the real lines and lists blocks nobody explained", () => {
  put("a.js", "ONE\ntwo\nthree\nfour\n</script><b>$&\n");
  const r = build({ title: "T </script>", steps: [step({ changes: [{ file: "a.js", block: 2, title: "t", how: "h" }] })] });
  assert.equal(r.status, 0, r.stderr);
  const d = data(), c = d.steps[0].changes[0];
  assert.deepEqual(c.rows.map((i) => d.files["a.js"][i]), ["-five", "+</script><b>$&"]);
  assert.equal(c.why, "");
  assert.deepEqual(d.rest, [{ file: "a.js", count: 1 }]);
});

test("reports every mistake in the spec at once", () => {
  put("a.js", "ONE\n");
  const r = build({ title: "T", steps: [step({ changes: [{ file: "a.js", block: 9, title: "t", how: "h" }, { file: "no.js", block: 1, title: "t", how: "h" }], demo: { type: "images", before: "none.png", after: "none.png" } })], related: ["../x"] });
  assert.equal(r.status, 1);
  for (const x of ["no block 9", "no.js", "cannot find", "related[0]"]) assert.ok(r.stderr.includes(x), x);
});

test("shortens long blocks in the diff", () => {
  put("long.js", Array.from({ length: 200 }, (_, i) => `line${i + 1}`).join("\n") + "\n");
  const out = go("diff").stdout;
  assert.match(out, /line60\n\s+\.\.\. 140 more lines/);
  assert.doesNotMatch(out, /line61\b/);
});

test("accepts screenshots and local live apps, and refuses other addresses", () => {
  put("a.js", "ONE\n");
  put("p.png", "x", tmp);
  const live = (before) => ({ type: "live", before, after: "http://localhost:3001/" });
  assert.equal(build({ title: "T", steps: [step({ demo: { type: "images", before: "p.png", after: "p.png", mark: { after: [1, 2, 3, 4] } } }), step({ demo: live("http://127.0.0.1:3000/") })] }).status, 0);
  assert.equal(data().assets.length, 1);
  for (const x of ["https://example.com/", "javascript:alert(1)", "http://localhost.example.com/"]) assert.equal(build({ title: "T", steps: [step({ demo: live(x) })] }).status, 1, x);
});

test("explains itself when there is nothing to show", () => {
  assert.match(go("diff").stderr, /Nothing has changed/);
  assert.match(go("diff", "--base", "nope").stderr, /Cannot find "nope"/);
});
