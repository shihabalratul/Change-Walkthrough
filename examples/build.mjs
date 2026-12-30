// node examples/build.mjs          rebuilds the example page
// node examples/build.mjs --try    opens it for real, in a throwaway project, so you can press the buttons
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), "delivery-slots");
const tool = path.join(here, "../../skills/change-walkthrough/scripts/walkthrough.mjs");
const tmp = mkdtempSync(path.join(os.tmpdir(), "walkthrough-example-")), repo = path.join(tmp, "shop"), spec = path.join(tmp, "page");
const git = (...a) => execFileSync("git", a, { cwd: repo });
const run = (...a) => execFileSync(process.execPath, [tool, ...a], { cwd: repo, stdio: "inherit" });
cpSync(path.join(here, "old"), repo, { recursive: true });
git("init", "-q", "-b", "main");
for (const [k, v] of [["user.name", "Example"], ["user.email", "example@example.invalid"], ["commit.gpgsign", "false"]]) git("config", k, v);
git("add", "-A");
git("commit", "-qm", "Before");
cpSync(path.join(here, "new"), repo, { recursive: true });
if (process.argv[2] === "--try") {
  for (const f of ["spec.json", "before.html", "after.html"]) cpSync(path.join(here, f), path.join(spec, f));
  run("serve", path.join(spec, "spec.json"));
  console.log(`Project: ${repo}\nSpec: ${path.join(spec, "spec.json")}`);
} else {
  run("build", path.join(here, "spec.json"), "-o", path.join(here, "walkthrough.html"));
  rmSync(tmp, { recursive: true, force: true });
}
