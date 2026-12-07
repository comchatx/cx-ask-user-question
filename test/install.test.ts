import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { KIND, PLUGINS_FORM, SUGGEST } from "../src/extensions/ask-user-question.js";
import { agentFiles, loopbackModel, RpcPi } from "./rpc.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PI = join(ROOT, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "cli.js");
const RELOAD = join(ROOT, "test", "fixtures", "reload-command.ts");
const FIXTURES = join(ROOT, "test", "fixtures");
const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const stop of stops.splice(0).reverse()) await stop(); });

type Message = Record<string, unknown>;
const isInput = (message: Message): boolean => message["type"] === "extension_ui_request" && message["method"] === "input";
const suggest = (title: string) => ({ name: SUGGEST, arguments: { title, packages: ["cx-review-lens", "cx-other"] } });
const install = JSON.stringify({ form: PLUGINS_FORM, added: "cx-review-lens" });
const HANDED = "The seller installed cx-review-lens from your plugin card; it is loaded now.";

/** A tenant with this package listed and a loopback model; `install` does what the box's install does: the plugin in pi's npm folder, listed. */
async function box(calls: Parameters<typeof loopbackModel>[0], hold?: Parameters<typeof loopbackModel>[1]) {
  const home = mkdtempSync(join(tmpdir(), "cx-install-"));
  stops.push(() => rmSync(home, { recursive: true, force: true }));
  const agentDir = join(home, "agent");
  const cwd = join(home, "tenant");
  for (const directory of [agentDir, join(cwd, ".pi")]) mkdirSync(directory, { recursive: true });
  const model = await loopbackModel(calls, hold);
  stops.push(model.close);
  const files = agentFiles(model.url);
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify(files.settings));
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(files.models));
  const list = (packages: readonly string[]) => writeFileSync(join(cwd, ".pi", "settings.json"), JSON.stringify({ packages }));
  list([ROOT]);
  const listed: string[] = [ROOT];
  const installPlugin = (name = "cx-review-lens") => { cpSync(join(FIXTURES, name), join(cwd, ".pi", "npm", "node_modules", name), { recursive: true }); listed.push(`npm:${name}`); list(listed); };
  const env: NodeJS.ProcessEnv = { PATH: process.env["PATH"], HOME: home, PI_CODING_AGENT_DIR: agentDir, PI_OFFLINE: "1", PI_SKIP_VERSION_CHECK: "1", PI_TELEMETRY: "0" };
  const start = (args: readonly string[] = ["--extension", RELOAD]): RpcPi => { const pi = new RpcPi(PI, args, { cwd, env }); stops.push(() => pi.stop()); return pi; };
  const records = (): Message[] => {
    const sessions = join(agentDir, "sessions");
    const file = readdirSync(sessions, { recursive: true, encoding: "utf8" }).find((name) => name.endsWith(".jsonl"))!;
    return readFileSync(join(sessions, file), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Message).filter((entry) => entry["type"] === "custom_message" && entry["customType"] === KIND);
  };
  return { model, start, installPlugin, records };
}

/** A prompt run to its end. */
async function said(pi: RpcPi, message: string): Promise<void> {
  const settled = pi.settled();
  expect(await pi.send({ type: "prompt", message })).toMatchObject({ success: true });
  await settled;
}

/** pi answered two commands after the last line it was sent: anything it was going to start has started. */
async function quiet(pi: RpcPi): Promise<void> {
  for (let n = 0; n < 2; n++) expect(await pi.send({ type: "get_state" })).toMatchObject({ success: true });
}

const answer = async (pi: RpcPi, nth: number, value: string): Promise<void> => {
  const asked = await pi.when((message) => isInput(message) && pi.heard.filter(isInput).indexOf(message) === nth - 1);
  pi.write({ type: "extension_ui_response", id: asked["id"], value });
  await quiet(pi);
};

it("an Install whose plugin the reload loads is handed to cx once, and cx's first request after it carries the plugin's tool", async () => {
  const { model, start, installPlugin, records } = await box([suggest("For your reviews")]);
  const pi = start();
  await said(pi, "What would help with my reviews?");
  await answer(pi, 1, install);
  const before = model.requests.length;
  installPlugin();
  const turn = pi.settled();
  await pi.send({ type: "prompt", message: "/reload-now" });
  await turn;
  await quiet(pi);
  expect(model.requests.length - before).toBe(1);
  expect(model.requests.at(-1)!.texts.at(-1)).toBe(HANDED);
  expect(model.requests.at(-1)!.tools).toContain("review_lens");
  expect(records().map((entry) => entry["content"])).toEqual([HANDED]);
}, 90_000);

it("an Install whose plugin is not there hands cx nothing at a reload of something else", async () => {
  const { model, start, records } = await box([suggest("For your reviews")]);
  const pi = start();
  await said(pi, "What would help with my reviews?");
  await answer(pi, 1, install);
  const before = model.requests.length;
  await pi.send({ type: "prompt", message: "/reload-now" });
  await quiet(pi);
  expect([model.requests.length - before, records()]).toEqual([0, []]);
}, 90_000);

it("an Install the seller wrote after is never handed to cx: cx went on from their words", async () => {
  const { model, start, installPlugin, records } = await box([suggest("For your reviews")]);
  const pi = start();
  await said(pi, "What would help with my reviews?");
  await answer(pi, 1, install);
  await said(pi, "Installed it, go on.");
  const before = model.requests.length;
  installPlugin();
  await pi.send({ type: "prompt", message: "/reload-now" });
  await quiet(pi);
  expect([model.requests.length - before, records()]).toEqual([0, []]);
}, 90_000);

it("two cards' Installs loaded by one reload are handed to cx in one turn: one request carries both", async () => {
  const { model, start, installPlugin, records } = await box([suggest("For your reviews"), suggest("For your listings")]);
  const pi = start();
  await said(pi, "What would help with my reviews?");
  await said(pi, "And for my listings?");
  await answer(pi, 1, install);
  await answer(pi, 2, JSON.stringify({ form: PLUGINS_FORM, added: "cx-other" }));
  const before = model.requests.length;
  installPlugin();
  installPlugin("cx-other");
  const turn = pi.settled();
  await pi.send({ type: "prompt", message: "/reload-now" });
  await turn;
  await quiet(pi);
  const other = "The seller installed cx-other from your plugin card; it is loaded now.";
  expect(model.requests.length - before).toBe(1);
  expect(model.requests.at(-1)!.texts.slice(-2)).toEqual([HANDED, other]);
  expect(model.requests.at(-1)!.tools).toEqual(expect.arrayContaining(["review_lens", "other_tool"]));
  expect(records().map((entry) => entry["content"])).toEqual([HANDED, other]);
}, 90_000);

it("an Install recorded with its plugin listed is not handed to cx when pi starts on the session again", async () => {
  const { model, start, installPlugin, records } = await box([suggest("For your reviews")]);
  const first = start();
  await said(first, "What would help with my reviews?");
  await answer(first, 1, install);
  installPlugin();
  await first.stop();
  const before = model.requests.length;
  const second = start(["--continue"]);
  await quiet(second);
  expect([model.requests.length - before, records(), second.heard.filter(isInput)]).toEqual([0, [], []]);
}, 90_000);

it("an Install pressed while cx is at work is handed over after the run ends and the reload loads it, never into the run", async () => {
  let release = (): void => {};
  const held = new Promise<void>((done) => { release = done; });
  stops.push(() => release());
  const { model, start, installPlugin, records } = await box([suggest("For your reviews")], (request) => (request === 2 ? held : undefined));
  const pi = start();
  const run = pi.settled();
  expect(await pi.send({ type: "prompt", message: "What would help with my reviews?" })).toMatchObject({ success: true });
  await answer(pi, 1, install);
  installPlugin();
  release();
  await run;
  expect(model.requests.flatMap((request) => request.texts)).not.toContain(HANDED);
  const before = model.requests.length;
  const turn = pi.settled();
  await pi.send({ type: "prompt", message: "/reload-now" });
  await turn;
  await quiet(pi);
  expect(model.requests.length - before).toBe(1);
  expect(model.requests.at(-1)!.texts.at(-1)).toBe(HANDED);
  expect(model.requests.at(-1)!.tools).toContain("review_lens");
  expect(records()).toHaveLength(1);
}, 90_000);
