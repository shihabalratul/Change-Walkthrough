import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(root, f), "utf8");
const json = (f) => JSON.parse(read(f));

test("every platform's manifest has the same name and version", () => {
  const { name, version } = json("package.json");
  for (const f of [".claude-plugin/plugin.json", "plugin.json"]) assert.deepEqual([json(f).name, json(f).version], [name, version], f);
  for (const f of [".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"]) assert.equal(json(f).plugins[0].name, name, f);
  assert.match(read(`skills/${name}/SKILL.md`), new RegExp(`^---\nname: ${name}\n`));
});

test("every local file the README and manifests point to exists", () => {
  const links = [...read("README.md").matchAll(/(?:\]\(|src=")(?!https?:|#)([^)"]+)/g)].map((m) => m[1]);
  const ui = json("plugin.json").extensions["com.openai"].interface;
  for (const f of [...links, ui.logo, ui.composerIcon, json(".claude-plugin/plugin.json").icon, ...json("package.json").pi.skills]) assert.ok(existsSync(path.join(root, f)), f);
});

test("the OpenAI listing fits the directory's limits", () => {
  const ui = json("plugin.json").extensions["com.openai"].interface;
  for (const [key, max] of Object.entries({ displayName: 30, shortDescription: 30, longDescription: 4000, developerName: 80 })) assert.ok(ui[key]?.length > 0 && ui[key].length <= max, key);
  for (const p of ui.defaultPrompt) assert.ok(p.length <= 128, p);
});
