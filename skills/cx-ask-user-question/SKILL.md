---
name: cx-ask-user-question
description: "The question card for the seller, by `ask_user_question`, `propose` and `suggest_plugins`: the seller presses an answer on it. Options written in your words have nothing to press."
---

- `ask_user_question` puts one to four questions on one card for the seller. Each question has one to four options; an option has a name of up to 30 characters and an optional line of up to 60. A question is up to 100 characters. `multiSelect: true` lets the seller choose more than one option.
- Every question also takes the seller's own words, and the seller may skip any question or close the card.
- The tool returns at once. It does not hold the turn: the seller may answer now, later, or never.
- The answers arrive as a new message that starts with "The seller answered your questions:", one line a question. A skipped question reads "(skipped)". A closed card reads "The seller closed your questions without answering them."
- A message the seller sends while the card waits is a message; the card stays.
- `propose` puts one thing on a card for a yes or a no: a `title` of up to 100 characters, the question the seller reads, and an optional `message` of up to 300, what will happen. The card's two answers are No and Yes; it has no skip.
- `propose` returns at once too, and does not hold the turn. The seller's answer arrives as a new message: "The seller answered Yes to your proposal: <title>" or "The seller answered No to your proposal: <title>".
- `suggest_plugins` is the install card for Plugins-page plugins: one to three, by their npm names, on one card, each drawn as the Plugins page draws it, with its own install control; nothing is installed unless the seller presses. It returns at once. An Install, once its plugin is installed and loaded, the seller's close, or that none of the plugins could be shown, arrives as a later message.
- The three cards stay on the seller's screen past the end of the turn, a message and a stop, until they are answered. When the computer is switched off and on, the board keeps the cards that are its files, and the package reopens each dialog that still waits.
- A card can stand in the seller's Inbox or in the chat; the tool's result says where. `place: { file }`, on all three, writes it to that file on the seller's board, with `level` 1 to 3 for how urgent it is, as the `cx-board` skill says. `body`, on all three, is Markdown that stands under the question on such a file, whole and from the start; a card in the chat does not show it. The card is marked done by itself once the seller has answered.
