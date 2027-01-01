import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ExtensionAPI, ExtensionContext, ExtensionToolContext } from "@earendil-works/pi-coding-agent";

/** This package's one skill, by its name in `skills/`. */
const SKILL = "cx-ask-user-question";
/** The mark of the ComChatX page's option form: the page draws an input whose placeholder carries it as one card. */
export const OPTION_FORM = "comchatx.options/1";
/** The mark of the page's confirm form: one thing proposed, drawn as the yes-or-no card. */
export const CONFIRM_FORM = "comchatx.confirm/1";
/** The mark of the page's plugin card: one to three npm names, each drawn as the Plugins page draws it, with its own Install. */
export const PLUGINS_FORM = "comchatx.plugins/1";
export const TOOL = "ask_user_question";
export const PROPOSE = "propose";
export const SUGGEST = "suggest_plugins";
/** The kind of this package's entries: an asking sent, an asking answered, and the message that hands the answers to cx. */
export const KIND = "cx-ask-user-question";
/** pi's longest timeout: the page's hold sets no wait of its own on a dialog that carries one, and Node counts it. */
export const NEVER = 2 ** 31 - 1;

/**
 * The bounds on what cx may ask in one call. The platform holds a dialog of up to 16 KiB for a page that opens later, and the form rides
 * in the dialog twice JSON-encoded; with every character at its costliest (a control character, seven bytes there) the largest form these
 * allow is under that, so no form the schema passes is dropped.
 */
export const BOUNDS = { questions: 4, options: 4, question: 100, label: 30, description: 60 } as const;
/** The bounds on one proposal, held to the same hold. */
export const PROPOSE_BOUNDS = { title: 100, message: 300 } as const;
/** The bounds on one plugin card: its title as a proposal's, one to three npm names, each at most npm's 214 characters. */
export const SUGGEST_BOUNDS = { title: 100, packages: 3, name: 214 } as const;
/** An npm package's name as npm shapes it: lower case, an optional scope. */
export const NPM_NAME = "^(?:@[a-z0-9~-][a-z0-9._~-]*/)?[a-z0-9~-][a-z0-9._~-]*$";

/** Where cx puts the asking instead of the chat: a card's file on the seller's board, and how urgent the card is. */
export const PLACE = {
  type: "object",
  additionalProperties: false,
  required: ["file"],
  properties: {
    file: { type: "string", minLength: 4, pattern: "\\.md$", description: "The card's file on the seller's board, as /tenant/board/<board>/<tab>/<name>.md. The card is written at that path and replaces a file already there." },
    level: { type: "integer", enum: [1, 2, 3], description: "How urgent the card is: 1 routine, 2 urgent, 3 very urgent." },
  },
  description: "Write the card to this file on the seller's board. Without it, the card can stand in the seller's Inbox or in the chat.",
} as const;

/** What cx says about the asking: in the call, since a model may hand the words beside a call on only shortened, among its thinking. */
export const BODY = { type: "string", minLength: 1, description: "What the seller reads under the question on the card's file, in Markdown, whole: what you found, reasons, links. A card in the chat does not show it." } as const;

export const PROPOSE_PARAMETERS = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: PROPOSE_BOUNDS.title, description: "The one thing proposed, as a yes-or-no question the seller reads." },
    message: { type: "string", maxLength: PROPOSE_BOUNDS.message, description: "What will happen on a yes, under the question." },
    body: BODY,
    place: PLACE,
  },
} as const;

export const SUGGEST_PARAMETERS = {
  type: "object",
  additionalProperties: false,
  required: ["title", "packages"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: SUGGEST_BOUNDS.title, description: "What the seller reads at the card's head." },
    packages: {
      type: "array", minItems: 1, maxItems: SUGGEST_BOUNDS.packages, uniqueItems: true,
      items: { type: "string", minLength: 1, maxLength: SUGGEST_BOUNDS.name, pattern: NPM_NAME },
      description: "The plugins, by their npm names, each once.",
    },
    body: BODY,
    place: PLACE,
  },
} as const;

export const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  required: ["questions"],
  properties: {
    questions: {
      type: "array", minItems: 1, maxItems: BOUNDS.questions,
      description: "The questions, shown together on one card, one at a time.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "options"],
        properties: {
          question: { type: "string", minLength: 1, maxLength: BOUNDS.question, description: "The question, as the seller reads it." },
          options: {
            type: "array", minItems: 1, maxItems: BOUNDS.options,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["label"],
              properties: {
                label: { type: "string", minLength: 1, maxLength: BOUNDS.label, description: "The option's name." },
                description: { type: "string", maxLength: BOUNDS.description, description: "One line under the name: what choosing it means." },
              },
            },
          },
          multiSelect: { type: "boolean", description: "True when the seller may choose more than one option." },
        },
      },
    },
    body: BODY,
    place: PLACE,
  },
} as const;

export type Place = { readonly file: string; readonly level?: 1 | 2 | 3 };
export type Params = { readonly body?: string; readonly place?: Place; readonly questions: readonly { readonly question: string; readonly options: readonly { readonly label: string; readonly description?: string }[]; readonly multiSelect?: boolean }[] };
type Choice = { readonly name: string; readonly line?: string };
export type Form = { readonly form: typeof OPTION_FORM; readonly ask: string; readonly questions: readonly { readonly words: string; readonly options: readonly Choice[]; readonly several?: true }[] };
export type Answer = { readonly chosen: readonly string[]; readonly own?: string } | null;
export type ProposeParams = { readonly title: string; readonly message?: string; readonly body?: string; readonly place?: Place };
export type Proposal = { readonly form: typeof CONFIRM_FORM; readonly ask: string; readonly title: string; readonly message?: string };
export type SuggestParams = { readonly title: string; readonly packages: readonly string[]; readonly body?: string; readonly place?: Place };
/** A plugin card as the package records it; the page is sent its form, the title going as the input's title. */
export type Suggestion = { readonly form: typeof PLUGINS_FORM; readonly ask: string; readonly title: string; readonly packages: readonly string[]; readonly card?: string };
/** Any form this package asks: what is recorded, and asked again, under its `ask`. */
export type Asked = Form | Proposal | Suggestion;

export const suggestionOf = (ask: string, params: SuggestParams, card?: string): Suggestion =>
  ({ form: PLUGINS_FORM, ask, title: params.title, packages: [...params.packages], ...(card === undefined ? {} : { card }) });

/** The input's title and placeholder for an asking: a plugin card's form carries no title, which the input's title holds. */
export function inputOf(form: Asked): { readonly title: string; readonly placeholder: string } {
  if (form.form === PLUGINS_FORM) return { title: form.title, placeholder: JSON.stringify({ form: PLUGINS_FORM, ask: form.ask, packages: form.packages, card: form.card }) };
  return { title: form.form === CONFIRM_FORM ? form.title : form.questions[0]!.words, placeholder: JSON.stringify(form) };
}

/**
 * The seller's answer to a plugin card, as the page sends it: the plugin they installed, `null` where none could be shown, and undefined
 * where they put the card away. A value the page did not send reads as `null`.
 */
export function addedOf(suggestion: Suggestion, value: string | undefined): { readonly added: string | null; readonly shown: boolean } {
  if (value === undefined) return { added: null, shown: true };
  let read: unknown;
  try { read = JSON.parse(value); } catch { read = undefined; }
  const added = typeof read === "object" && read !== null && (read as { form?: unknown }).form === PLUGINS_FORM ? (read as { added?: unknown }).added : undefined;
  if (typeof added === "string" && suggestion.packages.includes(added)) return { added, shown: true };
  return { added: null, shown: !(added === null) };
}

/** What cx reads of a plugin card: the seller's Install, which the page sends once that plugin is installed and loaded, their close, or that none showed. */
export const suggestionText = (answer: { readonly added: string | null; readonly shown: boolean }): string =>
  answer.added !== null ? `The seller installed ${answer.added} from your plugin card; it is loaded now.`
    : answer.shown ? "The seller put the plugin card away without installing any." : "None of the plugins you named could be shown to the seller.";

export const proposalOf = (ask: string, params: ProposeParams): Proposal =>
  ({ form: CONFIRM_FORM, ask, title: params.title, ...(params.message === undefined || params.message === "" ? {} : { message: params.message }) });

/** The seller's 是 or 否, as the page sends it; undefined where the card was closed without either. */
export function confirmedOf(value: string | undefined): boolean | undefined {
  let read: unknown;
  try { read = value === undefined ? undefined : JSON.parse(value); } catch { read = undefined; }
  const confirmed = typeof read === "object" && read !== null && (read as { form?: unknown }).form === CONFIRM_FORM ? (read as { confirmed?: unknown }).confirmed : undefined;
  return typeof confirmed === "boolean" ? confirmed : undefined;
}

/** What cx reads of a proposal answered. */
export const proposalText = (proposal: Proposal, confirmed: boolean | undefined): string => confirmed === undefined ? `The seller closed your proposal without answering it: ${proposal.title}` : `The seller answered ${confirmed ? "Yes" : "No"} to your proposal: ${proposal.title}`;

export function formOf(ask: string, params: Params): Form {
  return {
    form: OPTION_FORM, ask,
    questions: params.questions.map((one) => ({
      words: one.question,
      options: one.options.map((option) => (option.description === undefined || option.description === "" ? { name: option.label } : { name: option.label, line: option.description })),
      ...(one.multiSelect === true ? { several: true as const } : {}),
    })),
  };
}

/** The answers the page sent, one a question, or every question unanswered where the seller declined the card. */
export function answersOf(form: Form, value: string | undefined): readonly Answer[] {
  let read: unknown;
  try { read = value === undefined ? undefined : JSON.parse(value); } catch { read = undefined; }
  const answers = typeof read === "object" && read !== null && (read as { form?: unknown }).form === OPTION_FORM ? (read as { answers?: unknown }).answers : undefined;
  return form.questions.map((_, at) => {
    const one: unknown = Array.isArray(answers) ? answers[at] : null;
    if (typeof one !== "object" || one === null) return null;
    const chosen = (one as { chosen?: unknown }).chosen;
    const own = (one as { own?: unknown }).own;
    return { chosen: Array.isArray(chosen) ? chosen.filter((name): name is string => typeof name === "string") : [], ...(typeof own === "string" && own !== "" ? { own } : {}) };
  });
}

/** What cx reads: each question and the seller's answer to it. */
export function answerText(form: Form, answers: readonly Answer[]): string {
  if (answers.every((one) => one === null)) return "The seller closed your questions without answering them.";
  return ["The seller answered your questions:", ...form.questions.map((question, at) => {
    const answer = answers[at] ?? null;
    const said = answer === null ? "(skipped)" : [...answer.chosen, ...(answer.own === undefined ? [] : [`in their own words: ${answer.own}`])].join("; ");
    return `- ${question.words} → ${said}`;
  })].join("\n");
}

/**
 * The asking as a card of the seller's board: its title, `asks`, `level` where cx gave one, and the form as one line of JSON in `questions`.
 * It has no words under its head: what stands there is what cx says to the seller about it, and the form already holds what is asked.
 */
export function cardOf(form: Asked, level: Place["level"]): string {
  const title = form.form === OPTION_FORM ? form.questions[0]!.words : form.title;
  return ["---", `title: ${JSON.stringify(title)}`, "asks: true", ...(level === undefined ? [] : [`level: ${level}`]), `questions: ${JSON.stringify({ ...form, card: undefined })}`, "---", ""].join("\n");
}

/** Puts cx's words under a card just written. Not in the `write` itself: pi leaves a call's arguments out of its record past 8 KiB, and the chat then has no line for the card. */
const saidUnder = (file: string, body: string | undefined): void => { if (body !== undefined) appendFileSync(file, `\n${body}\n`); };

/** Has pi's own `write` put the card at its file, so the conversation's record names the card. Nothing waits on the seller. */
async function place(form: Form | Proposal, where: Place, body: string | undefined, ctx: ExtensionToolContext, signal: AbortSignal | undefined): Promise<string> {
  const file = resolve(ctx.cwd, where.file);
  const { isError, result } = await ctx.executeTool("write", { path: file, content: cardOf(form, where.level) }, signal === undefined ? {} : { signal });
  if (isError) throw new Error(result.content.map((one) => (one.type === "text" ? one.text : "")).join("\n"));
  saidUnder(file, body);
  return file;
}

/** The card marked with how its asking ended, or undefined where the file holds another asking by now, or an end already. */
export function endedCard(text: string, ask: string, done: "answered" | "dismissed" | "unanswered", written: Date, at: Date): string | undefined {
  const head = /^---\n([\s\S]*?\n)---(?=\n|$)/.exec(text)?.[1];
  if (head === undefined || !head.includes(ask) || /^done:/m.test(head)) return undefined;
  const marks = `${/^written:/m.test(head) ? "" : `written: ${written.toISOString()}\n`}done: ${done}\ndoneAt: ${at.toISOString()}\n`;
  return `---\n${head}${marks}${text.slice(4 + head.length)}`;
}

/** Marks an install card's own file, which only this package does. A card the seller deleted or moved has nothing to mark. */
function endCard(form: Suggestion, answer: ReturnType<typeof addedOf>): void {
  if (form.card === undefined) return;
  try {
    const text = endedCard(readFileSync(form.card, "utf8"), form.ask, answer.added !== null ? "answered" : answer.shown ? "dismissed" : "unanswered", statSync(form.card).mtime, new Date());
    if (text !== undefined) writeFileSync(form.card, text);
  } catch { /* gone */ }
}
/** Whether the seller can still answer an install card: it stands in the chat, or its file holds this asking with no end. */
function stands(form: Suggestion): boolean {
  if (form.card === undefined) return true;
  try { return endedCard(readFileSync(form.card, "utf8"), form.ask, "answered", new Date(), new Date()) !== undefined; } catch { return false; }
}
const placed = (file: string): string => `The card is on the board at ${file}. An answer given on it arrives as a later message naming the card. An answer given in the chat leaves the card waiting until \`done: answered\`, \`doneAt\` and the seller's own words as \`answer\` stand in its head.`;

type Entry = { readonly type: string; readonly customType?: string; readonly data?: unknown; readonly details?: unknown };
/** An asking cx does not have the answer to: unanswered, or answered with a value the seller gave that never reached cx. */
export type Waiting = { readonly asked: Asked; readonly answered?: { readonly value: string | undefined } };
/**
 * The askings of the conversation's branch that cx has no answer to, in the order asked. An asking is done when the message that hands
 * its answer to cx is in the record; the answer the seller gave is recorded first, so one that never reached cx is handed over, not asked again.
 */
export function waiting(entries: readonly Entry[]): readonly Waiting[] {
  const open = new Map<string, Waiting>();
  for (const entry of entries) {
    if (entry.customType !== KIND) continue;
    if (entry.type === "custom_message") { const ask = (entry.details as { ask?: unknown } | undefined)?.ask; if (typeof ask === "string") open.delete(ask); continue; }
    if (entry.type !== "custom") continue;
    const data = entry.data as { asked?: Asked; answered?: string; value?: string | null } | undefined;
    if (data?.asked !== undefined) open.set(data.asked.ask, { asked: data.asked });
    const was = data?.answered === undefined ? undefined : open.get(data.answered);
    if (was === undefined) continue;
    const value = data?.value ?? undefined;
    open.set(was.asked.ask, { asked: was.asked, answered: { value } });
  }
  return [...open.values()];
}

/**
 * In a helper's pi, which cx Helpers starts with `PI_SUBAGENT_CHILD=1`, no tool is registered and the skill on them is not listed: no
 * page draws a card a helper asks for, so the question would reach nobody. A helper asks cx, and cx asks the seller.
 */
export default function askUserQuestion(pi: ExtensionAPI): void {
  if (process.env["PI_SUBAGENT_CHILD"] === "1") {
    pi.on("before_agent_start", ({ systemPromptOptions: given }) => { given.skills = given.skills.filter(({ name }) => name !== SKILL); });
    return;
  }
  // pi ends this runtime on a reload and on a session's replacement; an answer to a dialog it asked then is the old session's, and ends here.
  let live = true;
  pi.on("session_shutdown", () => { live = false; });
  /** Hands the seller's answer to cx as a message, its `details` the page's record of the answered card. */
  const handOver = (form: Asked, value: string | undefined): void => {
    if (form.form === PLUGINS_FORM) {
      const answer = addedOf(form, value);
      endCard(form, answer);
      pi.sendMessage({ customType: KIND, content: suggestionText(answer), display: true, details: { form: PLUGINS_FORM, ask: form.ask, title: form.title, packages: form.packages, added: answer.added, ...(answer.shown ? {} : { shown: false }), ...(form.card === undefined ? {} : { card: form.card }) } }, { triggerTurn: true });
      return;
    }
    if (form.form === CONFIRM_FORM) {
      const confirmed = confirmedOf(value);
      // The page's confirm record holds a yes or a no alone; a closed one is recorded as a question left unanswered, which the page draws as such.
      const details = confirmed === undefined ? { form: OPTION_FORM, ask: form.ask, questions: [{ words: form.title }], answers: [null] } : { form: CONFIRM_FORM, ask: form.ask, title: form.title, confirmed };
      pi.sendMessage({ customType: KIND, content: proposalText(form, confirmed), display: true, details }, { triggerTurn: true });
      return;
    }
    const answers = answersOf(form, value);
    pi.sendMessage({
      customType: KIND, content: answerText(form, answers), display: true,
      details: { form: OPTION_FORM, ask: form.ask, questions: form.questions.map(({ words }) => ({ words })), answers },
    }, { triggerTurn: true });
  };
  /** Puts the form in front of the seller and, whenever they answer, records the answer and hands it to cx. Nothing waits on it. */
  const ask = (form: Asked, ctx: ExtensionContext): void => {
    const { title, placeholder } = inputOf(form);
    void ctx.ui.input(title, placeholder, { timeout: NEVER }).then((value) => {
      if (!live) return;
      pi.appendEntry(KIND, { answered: form.ask, value: value ?? null });
      handOver(form, value);
    });
  };
  // The computer was switched off, or pi restarted, with an asking open: a card unanswered is asked again, as the same asking, and an
  // answer the seller gave that cx never got is handed to cx.
  pi.on("session_start", (_event, ctx) => {
    for (const one of waiting(ctx.sessionManager.getBranch() as readonly Entry[])) {
      if (one.answered === undefined) ask(one.asked, ctx); else handOver(one.asked, one.answered.value);
    }
  });
  pi.registerTool({
    name: TOOL,
    label: "Ask the seller",
    description: "Put one to four questions with options in front of the seller on one card. Returns at once; the answers arrive later as a message.",
    promptSnippet: "Ask the seller one to four questions with options, answered later",
    parameters: PARAMETERS as never,
    async execute(_call, params, signal, _update, ctx) {
      const form = formOf(randomUUID(), params as Params);
      const { place: where, body } = params as Params;
      if (where !== undefined) { const file = await place(form, where, body, ctx, signal); return { content: [{ type: "text", text: placed(file) }], details: { ask: form.ask, file } }; }
      pi.appendEntry(KIND, { asked: form });
      ask(form, ctx);
      return { content: [{ type: "text", text: "The card with these questions is asked of the seller. Their answers will arrive as a later message." }], details: { ask: form.ask } };
    },
  });
  pi.registerTool({
    name: PROPOSE,
    label: "Propose to the seller",
    description: "Put one thing in front of the seller for a yes or a no, on one card. Returns at once; the seller's Yes or No arrives later as a message.",
    promptSnippet: "Propose one thing to the seller for a yes or a no, answered later",
    parameters: PROPOSE_PARAMETERS as never,
    async execute(_call, params, signal, _update, ctx) {
      const form = proposalOf(randomUUID(), params as ProposeParams);
      const { place: where, body } = params as ProposeParams;
      if (where !== undefined) { const file = await place(form, where, body, ctx, signal); return { content: [{ type: "text", text: placed(file) }], details: { ask: form.ask, file } }; }
      pi.appendEntry(KIND, { asked: form });
      ask(form, ctx);
      return { content: [{ type: "text", text: "The proposal is asked of the seller as a yes-or-no card. Their Yes or No will arrive as a later message." }], details: { ask: form.ask } };
    },
  });
  pi.registerTool({
    name: SUGGEST,
    label: "Suggest plugins to the seller",
    description: "`suggest_plugins` is the install card for Plugins-page plugins: one to three, by their npm names, on one card, each drawn as the Plugins page draws it, with its own install control; nothing is installed unless the seller presses. Returns at once; an Install, once its plugin is installed and loaded, the seller's close, or that none of the plugins could be shown, arrives later as a message.",
    promptSnippet: "Install card for one to three Plugins-page plugins, answered later",
    parameters: SUGGEST_PARAMETERS as never,
    async execute(_call, params, _signal, _update, ctx) {
      // The same plugins asked for again while their card waits: the seller has that one card, and no second one is made. The result
      // names no asking in its `details`: the Inbox puts the words of a turn on the card a result there names, and this card has its own.
      const names = (packages: readonly string[]): string => [...packages].sort().join(" ");
      const open = waiting(ctx.sessionManager.getBranch()).find((one) => one.answered === undefined && one.asked.form === PLUGINS_FORM && names(one.asked.packages) === names((params as SuggestParams).packages) && stands(one.asked))?.asked as Suggestion | undefined;
      if (open !== undefined) return { content: [{ type: "text", text: `The seller already has a card for the same plugins, not answered yet${open.card === undefined ? "" : `, on the board at ${open.card}`}.` }], details: {} };
      const where = (params as SuggestParams).place;
      const file = where === undefined ? undefined : resolve(ctx.cwd, where.file);
      const form = suggestionOf(randomUUID(), params as SuggestParams, file);
      if (file !== undefined) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, cardOf(form, where!.level)); saidUnder(file, (params as SuggestParams).body); }
      pi.appendEntry(KIND, { asked: form });
      ask(form, ctx);
      return { content: [{ type: "text", text: `${file === undefined ? "The plugin card was asked for." : `The plugin card is on the board at ${file}.`} An Install, once its plugin is installed and loaded, a close, or that none of the plugins could be shown, arrives as a later message.` }], details: { ask: form.ask, ...(file === undefined ? {} : { file }) } };
    },
  });
}
