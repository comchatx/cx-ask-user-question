import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DefaultResourceLoader, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it } from "vitest";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pi: unknown; files: unknown; comchatx: { skills: Record<string, unknown> } };
const scratches: string[] = [];
afterEach(() => { for (const scratch of scratches.splice(0)) rmSync(scratch, { recursive: true, force: true }); });

const walk = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]));

it("the pinned pi lists the package's skills as its manifest names them, with nothing it could not read", async () => {
  const home = mkdtempSync(join(tmpdir(), "pi-package-"));
  scratches.push(home);
  const agentDir = join(home, "agent");
  const cwd = join(home, "project");
  for (const directory of [agentDir, cwd]) mkdirSync(directory);
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ defaultProjectTrust: "always", packages: [ROOT] }));
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager: SettingsManager.create(cwd, agentDir) });
  await loader.reload();
  const { skills, diagnostics } = loader.getSkills();
  const { extensions, errors } = loader.getExtensions();
  expect([errors, extensions.flatMap((extension) => [...extension.tools.keys()])]).toEqual([[], ["ask_user_question", "propose", "suggest_plugins"]]);
  // A tool says what it is, in its own words, before what it returns.
  expect(extensions.flatMap((extension) => [...extension.tools.values()]).find((tool) => tool.definition.name === "suggest_plugins")?.definition.description).toMatch(/^`suggest_plugins` is the install card for Plugins-page plugins: one to three, by their npm names, on one card in the seller's chat, each drawn as the Plugins page draws it, with its own install control; nothing is installed unless the seller presses\. Returns at once;/);
  expect(extensions.flatMap((extension) => [...extension.tools.values()]).find((tool) => tool.definition.name === "suggest_plugins")?.definition.promptSnippet).toBe("Install card for one to three Plugins-page plugins, answered later");
  expect(diagnostics).toEqual([]);
  expect(manifest.pi).toEqual({ extensions: ["./dist/extensions"], skills: ["./skills"], prompts: ["./prompts"] });
  // The Plugins page names a package's skills from its `comchatx` field alone.
  expect(skills.map((skill) => skill.name).sort()).toEqual(Object.keys(manifest.comchatx.skills).sort());
  // The description is cx's, as pi reads it; the seller's line is the manifest's own.
  expect(skills.map((skill) => skill.description)).toEqual(["The question card in the seller's chat, by `ask_user_question`, `propose` and `suggest_plugins`: the seller presses an answer on it. Options written in your words have nothing to press."]);
  expect(manifest.comchatx.skills).toEqual({ "cx-ask-user-question": { about: { en: "Tells cx how to ask you and how your answers come back.", zh: "告诉 cx 怎样提问、回答如何传回。" } } });
});

it("requires the board, which `place` writes a card to, says why in both languages, and does not name the Inbox", () => {
  expect((manifest.comchatx as { builds?: unknown }).builds).toEqual([{ on: "@comchatx/cx-board", need: "required", why: { en: "Puts cx's question cards on the board.", zh: "用于在看板上放 cx 的提问卡。" } }]);
});

it("ships its built extension, its skills, its README in English and in Chinese and its license, and nothing else", () => {
  // npm 12 keys its answer by the package's name; earlier ones answer a list.
  const answer = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: ROOT, encoding: "utf8" })) as { files: { path: string }[] }[] | Record<string, { files: { path: string }[] }>;
  const packed = Array.isArray(answer) ? answer : Object.values(answer);
  const skills = walk(join(ROOT, "skills")).map((path) => relative(ROOT, path));
  expect(packed[0]!.files.map((file) => file.path).sort()).toEqual(["LICENSE", "README.md", "README.zh-CN.md", "package.json", "dist/extensions/ask-user-question.js", "prompts/listing-brief.md", "prompts/next-push.md", "prompts/promo-plan.md", ...skills].sort());
  expect(manifest.files).toEqual(["dist", "skills", "prompts", "README.zh-CN.md"]);
});
