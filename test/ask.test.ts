import { randomUUID } from "node:crypto";
import { validateToolArguments } from "@earendil-works/pi-ai";
import { expect, it, vi } from "vitest";
import askUserQuestion, { BOUNDS, CONFIRM_FORM, cardOf, NEVER, OPTION_FORM, PARAMETERS, PLUGINS_FORM, PROPOSE, PROPOSE_BOUNDS, PROPOSE_PARAMETERS, SUGGEST, SUGGEST_BOUNDS, SUGGEST_PARAMETERS, TOOL, addedOf, answerText, answersOf, confirmedOf, formOf, inputOf, proposalOf, proposalText, suggestionOf, suggestionText, waiting, type Params } from "../src/extensions/ask-user-question.js";

const tool = { name: TOOL, description: "", parameters: PARAMETERS as never };
const valid = (args: unknown): unknown => validateToolArguments(tool, { type: "toolCall", id: "c", name: TOOL, arguments: args as never });
/** The platform's hold: a dialog's body of more than this is not kept for a page that opens later. */
const HELD_BODY_BYTES = 16 * 1024;

it("bounds the form so that the largest one the schema passes, every character at its costliest, fits the platform's hold", () => {
  const costly = (length: number): string => "\u0001".repeat(length);
  const params: Params = { questions: Array.from({ length: BOUNDS.questions }, () => ({ question: costly(BOUNDS.question), multiSelect: true,
    options: Array.from({ length: BOUNDS.options }, () => ({ label: costly(BOUNDS.label), description: costly(BOUNDS.description) })) })) };
  expect(valid(params)).toEqual(params);
  const form = formOf(randomUUID(), params);
  const body = { form: "ui_request", id: randomUUID(), method: "input", title: form.questions[0]!.words, placeholder: JSON.stringify(form), timeout: NEVER };
  expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(HELD_BODY_BYTES);
});

it("refuses a call past any bound, or with no question or no option", () => {
  const one = { question: "How should this lot ship?", options: [{ label: "By sea" }] };
  for (const args of [{ questions: [] }, { questions: Array.from({ length: BOUNDS.questions + 1 }, () => one) }, { questions: [{ ...one, options: [] }] },
    { questions: [{ ...one, options: Array.from({ length: BOUNDS.options + 1 }, () => ({ label: "x" })) }] }, { questions: [{ ...one, question: "x".repeat(BOUNDS.question + 1) }] },
    { questions: [{ ...one, options: [{ label: "x".repeat(BOUNDS.label + 1) }] }] }, { questions: [{ ...one, options: [{ label: "x", description: "x".repeat(BOUNDS.description + 1) }] }] }]) {
    expect(() => valid(args), JSON.stringify(args).slice(0, 80)).toThrow();
  }
});

it("writes the call as the page's form: a question's words, each option's name and line, several answers where asked", () => {
  expect(formOf("a1", { questions: [{ question: "How?", options: [{ label: "By sea", description: "35 days" }, { label: "By air", description: "" }] }, { question: "Colours?", multiSelect: true, options: [{ label: "Blue" }] }] })).toEqual({
    form: OPTION_FORM, ask: "a1", questions: [{ words: "How?", options: [{ name: "By sea", line: "35 days" }, { name: "By air" }] }, { words: "Colours?", several: true, options: [{ name: "Blue" }] }] });
});

it("reads the page's answers a question each, and a declined card as every question unanswered, and says them to cx", () => {
  const form = formOf("a1", { questions: [{ question: "How?", options: [{ label: "By sea" }] }, { question: "Colours?", multiSelect: true, options: [{ label: "Blue" }, { label: "Grey" }] }, { question: "Where?", options: [{ label: "East" }] }] });
  const answers = answersOf(form, JSON.stringify({ form: OPTION_FORM, answers: [{ chosen: ["By sea"] }, { chosen: ["Blue", "Grey"], own: "green" }, null] }));
  expect(answers).toEqual([{ chosen: ["By sea"] }, { chosen: ["Blue", "Grey"], own: "green" }, null]);
  expect(answerText(form, answers)).toBe("The seller answered your questions:\n- How? → By sea\n- Colours? → Blue; Grey; in their own words: green\n- Where? → (skipped)");
  for (const declined of [undefined, "", "not the form"]) expect(answersOf(form, declined)).toEqual([null, null, null]);
  expect(answerText(form, [null, null, null])).toBe("The seller closed your questions without answering them.");
});

it("finds the askings cx has no answer to, in the order asked: unanswered, or answered with the seller's answer and not yet handed to cx", () => {
  const form = (ask: string) => formOf(ask, { questions: [{ question: "How?", options: [{ label: "By sea" }] }] });
  const entry = (data: unknown) => ({ type: "custom", customType: "cx-ask-user-question", data });
  const handed = (ask: string) => ({ type: "custom_message", customType: "cx-ask-user-question", details: { form: OPTION_FORM, ask } });
  const value = JSON.stringify({ form: OPTION_FORM, answers: [{ chosen: ["By sea"] }] });
  const open = waiting([
    entry({ asked: form("a1") }), { type: "custom", customType: "other", data: { asked: form("x") } }, entry({ asked: form("a2") }), entry({ answered: "a1", value }), handed("a1"),
    entry({ asked: form("a3") }), entry({ answered: "a3", value }), entry({ asked: form("a4") }), entry({ answered: "a4", value: null }),
  ]);
  expect(open.map((one) => [one.asked.ask, one.answered])).toEqual([["a2", undefined], ["a3", { value }], ["a4", { value: undefined }]]);
});

const proposeTool = { name: PROPOSE, description: "", parameters: PROPOSE_PARAMETERS as never };
const validProposal = (args: unknown): unknown => validateToolArguments(proposeTool, { type: "toolCall", id: "c", name: PROPOSE, arguments: args as never });

it("bounds a proposal so that the largest the schema passes, every character at its costliest, fits the platform's hold, and refuses one past a bound", () => {
  const costly = (length: number): string => "\u0001".repeat(length);
  const params = { title: costly(PROPOSE_BOUNDS.title), message: costly(PROPOSE_BOUNDS.message) };
  expect(validProposal(params)).toEqual(params);
  const form = proposalOf(randomUUID(), params);
  const body = { form: "ui_request", id: randomUUID(), method: "input", title: form.title, placeholder: JSON.stringify(form), timeout: NEVER };
  expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(HELD_BODY_BYTES);
  for (const args of [{}, { title: "" }, { title: "x".repeat(PROPOSE_BOUNDS.title + 1) }, { title: "x", message: "x".repeat(PROPOSE_BOUNDS.message + 1) }]) expect(() => validProposal(args), JSON.stringify(args).slice(0, 60)).toThrow();
});

it("writes a proposal as the page's confirm form, reads the seller's 是 or 否, and says it to cx", () => {
  expect([proposalOf("p1", { title: "Export this plan?", message: "" }), proposalOf("p2", { title: "Export?", message: "One sheet." })]).toEqual([
    { form: CONFIRM_FORM, ask: "p1", title: "Export this plan?" }, { form: CONFIRM_FORM, ask: "p2", title: "Export?", message: "One sheet." }]);
  expect([confirmedOf(JSON.stringify({ form: CONFIRM_FORM, confirmed: true })), confirmedOf(JSON.stringify({ form: CONFIRM_FORM, confirmed: false })), confirmedOf(undefined), confirmedOf("{")]).toEqual([true, false, undefined, undefined]);
  const proposal = proposalOf("p1", { title: "Export this plan?" });
  expect([proposalText(proposal, true), proposalText(proposal, false), proposalText(proposal, undefined)]).toEqual(["The seller answered Yes to your proposal: Export this plan?", "The seller answered No to your proposal: Export this plan?", "The seller closed your proposal without answering it: Export this plan?"]);
  const entry = (data: unknown) => ({ type: "custom", customType: "cx-ask-user-question", data });
  const handed = { type: "custom_message", customType: "cx-ask-user-question", details: { form: OPTION_FORM, ask: "a1" } };
  expect(waiting([entry({ asked: proposal }), entry({ asked: formOf("a1", { questions: [{ question: "How?", options: [{ label: "x" }] }] }) }), entry({ answered: "a1", value: null }), handed])).toEqual([{ asked: proposal }]);
});


it("writes an asking as a board card: its title, asks, level where given, the form as one line of JSON in questions, and the questions and options in words", () => {
  const form = formOf("a1", { questions: [{ question: "How?", options: [{ label: "By sea", description: "35 days" }, { label: "By air" }] }, { question: "Colours?", multiSelect: true, options: [{ label: "Blue" }] }] });
  expect(cardOf(form, 2)).toBe(`---\ntitle: "How?"\nasks: true\nlevel: 2\nquestions: ${JSON.stringify(form)}\n---\n`);
  const proposal = proposalOf("p1", { title: "Export \"this\" plan?", message: "One sheet." });
  expect(cardOf(proposal, undefined)).toBe(`---\ntitle: "Export \\"this\\" plan?"\nasks: true\nquestions: ${JSON.stringify(proposal)}\n---\n`);
});

it("takes a place of a Markdown file and a level of 1 to 3 on both tools, and refuses any other", () => {
  const one = { question: "How?", options: [{ label: "By sea" }] };
  expect(valid({ questions: [one], place: { file: "/tenant/board/main/待办/a.md", level: 3 } })).toMatchObject({ place: { level: 3 } });
  expect(validProposal({ title: "Export?", place: { file: "a.md" } })).toMatchObject({ place: { file: "a.md" } });
  for (const place of [{}, { file: "a.txt" }, { file: "a.md", level: 4 }, { file: "a.md", level: 0 }, { file: "a.md", other: 1 }]) {
    expect(() => valid({ questions: [one], place }), JSON.stringify(place)).toThrow();
    expect(() => validProposal({ title: "x", place }), JSON.stringify(place)).toThrow();
  }
});

it("tells cx in its skill that place, on all three tools, writes the card on the seller's board", async () => {
  const { readFileSync } = await import("node:fs");
  const skill = readFileSync(new URL("../skills/cx-ask-user-question/SKILL.md", import.meta.url), "utf8");
  expect(skill).toContain("A card can stand in the seller's Inbox or in the chat; the tool's result says where. `place: { file }`, on all three, writes it to that file on the seller's board");
});

const suggestTool = { name: SUGGEST, description: "", parameters: SUGGEST_PARAMETERS as never };
const validSuggestion = (args: unknown): unknown => validateToolArguments(suggestTool, { type: "toolCall", id: "c", name: SUGGEST, arguments: args as never });

it("takes a plugin card of a title and one to three npm names, each once, the largest fitting the platform's hold, and refuses any other", () => {
  const longest = (at: number): string => `@${"a".repeat(100)}/${String(at).repeat(SUGGEST_BOUNDS.name - 102)}`;
  const params = { title: "\u0001".repeat(SUGGEST_BOUNDS.title), packages: [longest(1), longest(2), longest(3)] };
  expect(validSuggestion(params)).toEqual(params);
  const { title, placeholder } = inputOf(suggestionOf(randomUUID(), params));
  expect(Buffer.byteLength(JSON.stringify({ form: "ui_request", id: randomUUID(), method: "input", title, placeholder, timeout: NEVER }))).toBeLessThan(HELD_BODY_BYTES);
  expect(validSuggestion({ title: "For your listings", packages: ["@comchatx/cx-schedule", "pi-web-access"] })).toEqual({ title: "For your listings", packages: ["@comchatx/cx-schedule", "pi-web-access"] });
  for (const args of [{ packages: ["a"] }, { title: "", packages: ["a"] }, { title: "x".repeat(SUGGEST_BOUNDS.title + 1), packages: ["a"] }, { title: "x" }, { title: "x", packages: [] },
    { title: "x", packages: ["a", "b", "c", "d"] }, { title: "x", packages: ["a", "a"] }, { title: "x", packages: ["Upper"] }, { title: "x", packages: ["a b"] }, { title: "x", packages: ["a"], place: { file: "/tenant/board/a/b/c.txt" } }]) {
    expect(() => validSuggestion(args), JSON.stringify(args).slice(0, 60)).toThrow();
  }
});

it("sends a plugin card as the page's form, the title as the input's, and says to cx the seller's Install, their close, or a card none of whose plugins showed", () => {
  const suggestion = suggestionOf("s1", { title: "For your listings", packages: ["cx-review-lens", "@comchatx/cx-schedule"] });
  expect(suggestion).toEqual({ form: PLUGINS_FORM, ask: "s1", title: "For your listings", packages: ["cx-review-lens", "@comchatx/cx-schedule"] });
  expect(inputOf(suggestion)).toEqual({ title: "For your listings", placeholder: JSON.stringify({ form: PLUGINS_FORM, ask: "s1", packages: ["cx-review-lens", "@comchatx/cx-schedule"] }) });
  const read = (value: string | undefined) => { const answer = addedOf(suggestion, value); return [answer.added, suggestionText(answer)]; };
  expect(addedOf(suggestion, JSON.stringify({ form: PLUGINS_FORM, added: "@comchatx/cx-schedule" }))).toEqual({ added: "@comchatx/cx-schedule", shown: true });
  expect(read(JSON.stringify({ form: PLUGINS_FORM, added: "@comchatx/cx-schedule" }))).toEqual(["@comchatx/cx-schedule", "The seller installed @comchatx/cx-schedule from your plugin card; it is loaded now."]);
  expect(read(undefined)).toEqual([null, "The seller put the plugin card away without installing any."]);
  expect(read(JSON.stringify({ form: PLUGINS_FORM, added: null }))).toEqual([null, "None of the plugins you named could be shown to the seller."]);
  for (const value of [JSON.stringify({ form: PLUGINS_FORM, added: "pi-web-access" }), JSON.stringify({ form: CONFIRM_FORM, confirmed: true }), "{", ""]) expect(read(value)[0], value).toBeNull();
  const entry = (data: unknown) => ({ type: "custom", customType: "cx-ask-user-question", data });
  expect(waiting([entry({ asked: suggestion })])).toEqual([{ asked: suggestion }]);
});

it("tells cx in its skill what suggest_plugins puts in front of the seller and how the answer comes back", async () => {
  const { readFileSync } = await import("node:fs");
  const skill = readFileSync(new URL("../skills/cx-ask-user-question/SKILL.md", import.meta.url), "utf8");
  expect(skill).toContain("`suggest_plugins` is the install card for Plugins-page plugins: one to three, by their npm names, on one card, each drawn as the Plugins page draws it, with its own install control; nothing is installed unless the seller presses. An Install, once its plugin is installed and loaded, the seller's close, or that none of the plugins could be shown, arrives as a later message.");
  expect(skill).toContain("- The three tools return at once:");
  expect(skill).not.toContain("Pressing Install does not send you a message");
});

it("registers its three tools for cx; a helper's pi, where no page draws a card, has none of them, and its list of skills leaves this one out alone", () => {
  const loadedIn = (child: string | undefined) => {
    const registerTool = vi.fn(), handlers = new Map<string, (event: unknown) => unknown>();
    vi.stubEnv("PI_SUBAGENT_CHILD", child);
    try { askUserQuestion({ registerTool, on: (name: string, handler: (event: unknown) => unknown) => handlers.set(name, handler) } as never); } finally { vi.unstubAllEnvs(); }
    return { tools: registerTool.mock.calls.map(([one]) => (one as { name: string }).name), handlers };
  };
  const cx = loadedIn(undefined), helper = loadedIn("1");
  expect([cx.tools, [...cx.handlers.keys()]]).toEqual([[TOOL, PROPOSE, SUGGEST], ["session_shutdown", "session_start"]]);
  expect([helper.tools, [...helper.handlers.keys()]]).toEqual([[], ["before_agent_start"]]);
  const systemPromptOptions = { skills: [{ name: "cx-board" }, { name: "cx-ask-user-question" }] };
  expect(helper.handlers.get("before_agent_start")!({ systemPromptOptions })).toBeUndefined();
  expect(systemPromptOptions.skills).toEqual([{ name: "cx-board" }]);
});
