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
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [lo, hi] = [light(a), light(b)].sort((x, y) => x - y); return (hi + 0.05) / (lo + 0.05); };
  assert.ok(contrast(ui.brandColor, "#FFFFFF") >= 2, "brandColor");
  assert.ok(contrast(ui.brandColorDark, "#212121") >= 2, "brandColorDark");
  for (const p of ui.defaultPrompt) assert.ok(p.length <= 128, p);
});
