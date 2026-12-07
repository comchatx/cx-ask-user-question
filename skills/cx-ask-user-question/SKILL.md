---
name: cx-ask-user-question
description: "The question card in the seller's chat, by `ask_user_question`, `propose` and `suggest_plugins`: the seller presses an answer on it. Options written in your words have nothing to press."
---

- `ask_user_question` puts one to four questions on one card in the seller's chat. Each question has one to four options; an option has a name of up to 30 characters and an optional line of up to 60. A question is up to 100 characters. `multiSelect: true` lets the seller choose more than one option.
- Every question also takes the seller's own words, and the seller may skip any question or close the card.
- The tool returns at once. It does not hold the turn: the seller may answer now, later, or never.
- The answers arrive as a new message that starts with "The seller answered your questions:", one line a question. A skipped question reads "(skipped)". A closed card reads "The seller closed your questions without answering them."
- A message the seller sends while the card waits is a message; the card stays.
- `propose` puts one thing on a card for a yes or a no: a `title` of up to 100 characters, the question the seller reads, and an optional `message` of up to 300, what will happen. The card's two answers are No and Yes; it has no skip.
- `propose` returns at once too, and does not hold the turn. The seller's answer arrives as a new message: "The seller answered Yes to your proposal: <title>" or "The seller answered No to your proposal: <title>".
- `suggest_plugins` puts one to three plugins, by their npm names, on one card in the seller's chat, each drawn as the Plugins page draws it, with its own install control; nothing is installed unless the seller presses. It returns at once. The seller's close, or that none of the plugins could be shown, arrives as a later message. Pressing Install does not send you a message or start a turn. If the plugin is installed and loaded, it is available for subsequent messages.
- The three cards stay on the seller's screen past the end of the turn, a message and a stop, until they are answered. When the computer is switched off and on, the package puts each unanswered card back.
- `place: { file }`, on `ask_user_question` and `propose` only, writes the card to that file on the seller's board instead of the chat, with `level` 1 to 3 for how urgent it is, as the `cx-board` skill says.
