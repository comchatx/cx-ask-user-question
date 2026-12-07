import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DefaultResourceLoader, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it } from "vitest";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { comchatx: { prompts?: Record<string, { zh?: string }> } };
const scratches: string[] = [];
afterEach(() => { for (const scratch of scratches.splice(0)) rmSync(scratch, { recursive: true, force: true }); });

it("the pinned pi lists the package's Try it templates as its manifest names them, each with a description and its Chinese, its body the description then the seller's words", async () => {
  const home = mkdtempSync(join(tmpdir(), "pi-prompts-"));
  scratches.push(home);
  const agentDir = join(home, "agent");
  const cwd = join(home, "project");
  for (const directory of [agentDir, cwd]) mkdirSync(directory);
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ defaultProjectTrust: "always", packages: [ROOT] }));
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager: SettingsManager.create(cwd, agentDir) });
  await loader.reload();
  const { prompts, diagnostics } = loader.getPrompts();
  expect(diagnostics).toEqual([]);
  const named = Object.keys(manifest.comchatx.prompts ?? {});
  expect(named.length).toBeGreaterThanOrEqual(2);
  expect(prompts.map((prompt) => prompt.name).sort()).toEqual([...named].sort());
  for (const prompt of prompts) {
    expect(prompt.description.trim(), prompt.name).not.toBe("");
    expect(manifest.comchatx.prompts?.[prompt.name]?.zh?.trim(), prompt.name).toBeTruthy();
    expect(readFileSync(join(ROOT, "prompts", `${prompt.name}.md`), "utf8").replace(/^---\n[\s\S]*?\n---\n/, ""), prompt.name).toBe(`${prompt.description} $@\n`);
  }
});
