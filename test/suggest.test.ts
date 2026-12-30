import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { endedCard, KIND, NEVER, PLUGINS_FORM, SUGGEST, suggestionOf, waiting } from "../src/extensions/ask-user-question.js";
import { agentFiles, loopbackModel, RpcPi } from "./rpc.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PI = join(ROOT, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "cli.js");
const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const stop of stops.splice(0).reverse()) await stop(); });

type Message = Record<string, unknown>;
const isInput = (message: Message): boolean => message["type"] === "extension_ui_request" && message["method"] === "input";
const PACKAGES = ["cx-review-lens", "@comchatx/cx-schedule"];
const INSTALLED = "The seller installed @comchatx/cx-schedule from your plugin card; it is loaded now.";
const RESULT = "The plugin card was asked for. An Install, once its plugin is installed and loaded, a close, or that none of the plugins could be shown, arrives as a later message.";

/** pi's agent directory and tenant for a loopback model that makes `calls`, with this package listed in the tenant. */
async function world(calls: { name: string; arguments: unknown }[]) {
  const home = mkdtempSync(join(realpathSync(tmpdir()), "cx-suggest-"));
  stops.push(() => rmSync(home, { recursive: true, force: true }));
  const agentDir = join(home, "agent");
  const cwd = join(home, "tenant");
  for (const directory of [agentDir, cwd, join(cwd, ".pi")]) mkdirSync(directory, { recursive: true });
  const model = await loopbackModel(calls);
  stops.push(model.close);
  const files = agentFiles(model.url);
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify(files.settings));
  writeFileSync(join(agentDir, "models.json"), JSON.stringify(files.models));
  writeFileSync(join(cwd, ".pi", "settings.json"), JSON.stringify({ packages: [ROOT] }));
  const env: NodeJS.ProcessEnv = { PATH: process.env["PATH"], HOME: home, PI_CODING_AGENT_DIR: agentDir, PI_OFFLINE: "1", PI_SKIP_VERSION_CHECK: "1", PI_TELEMETRY: "0" };
  const start = (args: readonly string[] = []): RpcPi => { const pi = new RpcPi(PI, args, { cwd, env }); stops.push(() => pi.stop()); return pi; };
  const entries = (): Message[] => {
    const sessions = join(agentDir, "sessions");
    const file = readdirSync(sessions, { recursive: true, encoding: "utf8" }).find((name) => name.endsWith(".jsonl"))!;
    return readFileSync(join(sessions, file), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Message);
  };
  const records = (): Message[] => entries().filter((entry) => entry["type"] === "custom_message" && entry["customType"] === KIND);
  const customs = (): Message[] => entries().filter((entry) => entry["type"] === "custom" && entry["customType"] === KIND);
  return { cwd, model, start, records, customs };
}

const nth = (pi: RpcPi, count: number): Promise<Message> => pi.when((message) => isInput(message) && pi.heard.filter(isInput).indexOf(message) === count - 1);

it("in pi's RPC mode a plugin card returns at once and waits as the page's form; an Install, a close, and a card none of whose plugins showed each reach cx as one message that starts a turn", async () => {
  const call = { name: SUGGEST, arguments: { title: "For your listings", packages: PACKAGES } };
  const { model, start, records, customs } = await world([call, call, call]);
  const pi = start();
  const settled = pi.settled();
  expect(await pi.send({ type: "prompt", message: "What would help with my reviews?" })).toMatchObject({ success: true });
  const first = await nth(pi, 1);
  await settled;
  // The turn ended with the card unanswered: the tool's result came back without it.
  const ended = pi.heard.find((message) => message["type"] === "tool_execution_end")!;
  expect(ended).toMatchObject({ toolName: SUGGEST, isError: false });
  expect((ended["result"] as { content: { text: string }[] }).content.map((one) => one.text)).toEqual([RESULT]);
  const form = JSON.parse(String(first["placeholder"])) as { ask: string };
  expect([first["title"], first["timeout"], form]).toEqual(["For your listings", NEVER, { form: PLUGINS_FORM, ask: form.ask, packages: PACKAGES }]);

  // The Install is recorded and handed to cx as one message, which starts a turn; in it the model asks the next card.
  const handed = pi.settled();
  pi.write({ type: "extension_ui_response", id: first["id"], value: JSON.stringify({ form: PLUGINS_FORM, added: "@comchatx/cx-schedule" }) });
  const second = await nth(pi, 2);
  await handed;
  expect(customs().map((entry) => entry["data"])).toContainEqual({ answered: form.ask, value: JSON.stringify({ form: PLUGINS_FORM, added: "@comchatx/cx-schedule" }) });
  expect(model.texts.filter((text) => text === INSTALLED)).toEqual([INSTALLED]);

  // The second card's close is handed to cx and starts a turn, in which the model asks the third.
  pi.write({ type: "extension_ui_response", id: second["id"], cancelled: true });
  const third = await nth(pi, 3);
  expect(model.texts).toContain("The seller put the plugin card away without installing any.");
  const last = pi.settled();
  pi.write({ type: "extension_ui_response", id: third["id"], value: JSON.stringify({ form: PLUGINS_FORM, added: null }) });
  await last;
  expect(model.texts.at(-1)).toBe("None of the plugins you named could be shown to the seller.");
  expect(model.texts.filter((text) => text.startsWith("The seller"))).toEqual([INSTALLED, "The seller put the plugin card away without installing any."]);
  const asks = [second, third].map((one) => (JSON.parse(String(one["placeholder"])) as { ask: string }).ask);
  expect(records().map((entry) => entry["details"])).toEqual([
    { form: PLUGINS_FORM, ask: form.ask, title: "For your listings", packages: PACKAGES, added: "@comchatx/cx-schedule" },
    { form: PLUGINS_FORM, ask: asks[0], title: "For your listings", packages: PACKAGES, added: null },
    { form: PLUGINS_FORM, ask: asks[1], title: "For your listings", packages: PACKAGES, added: null, shown: false },
  ]);
}, 90_000);

it("in pi's RPC mode a plugin card left open is asked again, the same asking, when pi starts on the session again; its Install is then handed to cx once, and a later start hands nothing again", async () => {
  const { model, start, records } = await world([{ name: SUGGEST, arguments: { title: "For your listings", packages: PACKAGES } }]);
  const first = start();
  const settled = first.settled();
  await first.send({ type: "prompt", message: "What would help with my reviews?" });
  const asked = await first.when(isInput);
  await settled;
  await first.stop();
  const second = start(["--continue"]);
  const again = await second.when(isInput);
  expect([again["title"], again["placeholder"]]).toEqual([asked["title"], asked["placeholder"]]);
  const handed = second.settled();
  second.write({ type: "extension_ui_response", id: again["id"], value: JSON.stringify({ form: PLUGINS_FORM, added: "@comchatx/cx-schedule" }) });
  await handed;
  expect(model.texts.filter((text) => text === INSTALLED)).toEqual([INSTALLED]);
  expect(records().map((entry) => entry["content"])).toEqual([INSTALLED]);
  const before = model.texts.length;
  await second.stop();

  // A fresh start on the same session: the Install was handed, so nothing is asked, nothing is handed over, and no turn runs.
  const third = start(["--continue"]);
  expect(await third.send({ type: "get_state" })).toMatchObject({ success: true });
  expect(await third.send({ type: "get_state" })).toMatchObject({ success: true });
  expect([third.heard.filter(isInput), model.texts.length, records().length]).toEqual([[], before, 1]);
}, 90_000);

it("an Install, a close or none shown, recorded but not yet handed over, waits to be handed over at the next start", () => {
  const card = suggestionOf("card", { title: "For your listings", packages: PACKAGES });
  const entries = (value: string | null) => [{ type: "custom", customType: KIND, data: { asked: card } }, { type: "custom", customType: KIND, data: { answered: "card", value } }];
  const install = JSON.stringify({ form: PLUGINS_FORM, added: "cx-review-lens" });
  expect(waiting(entries(install))).toEqual([{ asked: card, answered: { value: install } }]);
  expect(waiting(entries(null))).toEqual([{ asked: card, answered: { value: undefined } }]);
  const none = JSON.stringify({ form: PLUGINS_FORM, added: null });
  expect(waiting(entries(none))).toEqual([{ asked: card, answered: { value: none } }]);
});

it("in pi's RPC mode a fourth name, or a name given twice, is refused by the tool's schema and asks the seller nothing; three names, each once, are asked", async () => {
  const { start } = await world([
    { name: SUGGEST, arguments: { title: "For your listings", packages: [...PACKAGES, "pi-web-access", "billion-context"] } },
    { name: SUGGEST, arguments: { title: "For your listings", packages: ["cx-review-lens", "cx-review-lens"] } },
    { name: SUGGEST, arguments: { title: "For your listings", packages: [...PACKAGES, "pi-web-access"] } },
  ]);
  const pi = start();
  for (const message of ["What would help?", "And now?", "And three?"]) {
    const settled = pi.settled();
    await pi.send({ type: "prompt", message });
    await settled;
  }
  const ended = pi.heard.filter((message) => message["type"] === "tool_execution_end");
  expect(ended.map((one) => [one["toolName"], one["isError"]])).toEqual([[SUGGEST, true], [SUGGEST, true], [SUGGEST, false]]);
  expect(pi.heard.filter(isInput).map((one) => (JSON.parse(String(one["placeholder"])) as { packages: string[] }).packages)).toEqual([[...PACKAGES, "pi-web-access"]]);
}, 90_000);

it("puts a plugin card on a file of the seller's board, asks it there, and marks that file with how it ended, once and also after a restart", async () => {
  // The third is asked while the second waits, so it names other plugins: the same ones would make no card.
  const at = (n: number) => ({ name: SUGGEST, arguments: { title: "For your listings", packages: n === 3 ? PACKAGES.slice(0, 1) : PACKAGES, place: { file: `board/main/inbox/${n}.md`, level: 2 } } });
  const { cwd, model, start, records } = await world([at(1), at(2), at(3)]);
  const file = (n: number): string => join(cwd, "board", "main", "inbox", `${n}.md`), read = (n: number): string => readFileSync(file(n), "utf8");
  const first = start();
  for (const [n, value] of [[1, JSON.stringify({ form: PLUGINS_FORM, added: PACKAGES[1] })], [2, JSON.stringify({ form: PLUGINS_FORM, added: null })]] as const) {
    const settled = first.settled();
    await first.send({ type: "prompt", message: `Ask ${n}` });
    const dialog = await nth(first, n);
    await settled;
    const form = JSON.parse(dialog["placeholder"] as string) as { ask: string };
    expect(form).toMatchObject({ form: PLUGINS_FORM, packages: PACKAGES, card: file(n) });
    expect(read(n)).toBe(`---\ntitle: "For your listings"\nasks: true\nlevel: 2\nquestions: ${JSON.stringify({ form: PLUGINS_FORM, ask: form.ask, title: "For your listings", packages: PACKAGES })}\n---\n`);
    const told = first.settled();
    first.write({ type: "extension_ui_response", id: dialog["id"], value });
    await told;
  }
  expect(read(1)).toMatch(/\nwritten: [\dTZ:.-]+\ndone: answered\ndoneAt: [\dTZ:.-]+\n---\n$/);
  expect(read(2)).toContain("\ndone: unanswered\n");
  const settled = first.settled();
  await first.send({ type: "prompt", message: "Ask 3" });
  await nth(first, 3);
  await settled;
  await first.stop();
  const second = start(["--continue"]);
  const again = await nth(second, 1);
  expect(JSON.parse(again["placeholder"] as string)).toMatchObject({ card: file(3) });
  const told = second.settled();
  second.write({ type: "extension_ui_response", id: again["id"], cancelled: true });
  await told;
  expect(read(3)).toContain("\ndone: dismissed\n");
  const details = records().map((one) => one["details"] as Message);
  expect(details.map((one) => [one["card"], one["added"], one["shown"]])).toEqual([[file(1), PACKAGES[1], undefined], [file(2), null, false], [file(3), null, undefined]]);
  expect(model.texts.filter((text) => text.startsWith("The plugin card is on the board at "))).toHaveLength(3);
}, 60_000);

it("the same plugins asked for again while their card waits make no second card; another plugin, or a card whose file is gone, is asked for", async () => {
  const at = (n: number): string => `board/p1/inbox/again-${n}.md`;
  const call = (n: number, packages: readonly string[]) => ({ name: SUGGEST, arguments: { title: `Card ${n}`, packages, place: { file: at(n) } } });
  const { cwd, start, customs } = await world([call(1, PACKAGES), call(2, [...PACKAGES].reverse()), call(3, PACKAGES.slice(0, 1)), call(4, PACKAGES), call(5, PACKAGES)]);
  const there = (): boolean[] => [1, 2, 3, 4, 5].map((n) => existsSync(join(cwd, at(n))));
  const pi = start();
  const ask = async (): Promise<void> => { const settled = pi.settled(); await pi.send({ type: "prompt", message: "Remind me every day" }); await settled; };
  await ask();
  // The words cx ended the turn with stand on the card, as the Inbox puts them there.
  writeFileSync(join(cwd, at(1)), `${readFileSync(join(cwd, at(1)), "utf8")}\nWhy these two.\n`);
  const card = readFileSync(join(cwd, at(1)), "utf8");
  await ask();
  expect(readFileSync(join(cwd, at(1)), "utf8")).toBe(card);
  expect(pi.heard.filter(isInput)).toHaveLength(1);
  await ask();
  expect(there()).toEqual([true, false, true, false, false]);
  const told = pi.heard.filter((message) => message["type"] === "tool_execution_end")[1]!["result"] as { content: { text: string }[]; details: unknown };
  // `{ ask, file }` there says "asked on this card just now": the Inbox would put this turn's words over the first ones.
  expect(told.details).toEqual({});
  expect(told.content[0]!.text).toBe(`The seller already has a card for the same plugins, not answered yet, on the board at ${join(cwd, at(1))}.`);
  rmSync(join(cwd, at(1)));
  await ask();
  expect(there()).toEqual([false, false, true, true, false]);
  // Answered, the card no longer stands for a new asking.
  const dialog = pi.heard.filter(isInput).at(-1)!, handed = pi.settled();
  pi.write({ type: "extension_ui_response", id: dialog["id"], cancelled: true });
  await handed;
  expect(there()).toEqual([false, false, true, true, true]);
  expect(customs().filter((entry) => (entry["data"] as { asked?: unknown }).asked !== undefined)).toHaveLength(4);
}, 90_000);

it("marks only the card of its own asking, and one with no end yet, every other line and byte as it was", () => {
  const at = new Date("2026-12-23T13:00:00.000Z"), wrote = new Date("2026-12-23T12:00:00.000Z");
  const card = '---\ntitle: "T"\nquestions: {"ask":"a1"}\n---\n\nWhy these two.\n\n---\ndone: no\n';
  expect(endedCard(card, "a1", "answered", wrote, at)).toBe(card.replace('"a1"}\n', '"a1"}\nwritten: 2026-12-23T12:00:00.000Z\ndone: answered\ndoneAt: 2026-12-23T13:00:00.000Z\n'));
  const moved = card.replace("\n---\n", "\nwritten: 2026-12-22T00:00:00.000Z\n---\n");
  expect(endedCard(moved, "a1", "answered", wrote, at)).not.toContain("T12:00:00");
  expect(endedCard(card, "a2", "answered", wrote, at)).toBeUndefined();
  expect(endedCard(endedCard(card, "a1", "answered", wrote, at)!, "a1", "dismissed", wrote, at)).toBeUndefined();
});
