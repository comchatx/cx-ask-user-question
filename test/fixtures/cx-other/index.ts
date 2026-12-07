import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** A plugin a card names, with one tool: in a pi that has it, the tool's source is this package. */
export default function other(pi: ExtensionAPI): void {
  pi.registerTool({ name: "other_tool", label: "Other", description: "Reads something else.", parameters: { type: "object", properties: {} } as never, async execute() { return { content: [{ type: "text", text: "none" }], details: {} }; } });
}
