# Changelog

## 0.4.2

- When cx asks on a card, the tool's answer tells it what such a card needs once you have answered in the chat: to be marked as answered, with your own words. Until now this stood only in the Inbox's skill, which cx does not always open, and then the card went on asking.

## 0.4.1

- The skill for cx no longer says that a question's card stays open whatever you write in the chat.

## 0.4.0

- `ask_user_question`, `propose` and `suggest_plugins` take a `body`: what cx says about the question, in Markdown, written on the card's file under the question. Until now the card had only what cx wrote beside the call. Some models, Claude Opus 5.6 among them, hand such words on only as a short summary, so the reasons and the links were missing.
- Update the Inbox together with this version, to 0.16.0. An older Inbox puts the words cx ends its turn with in the place of the `body`.

## 0.3.1

- `suggest_plugins` asked again for the same plugins, while their card still waits in the conversation, makes no second card. cx is told that the seller already has one, and the file it stands on. The seller had two cards for one plugin, and one still waited after they had installed it on the other. The waiting card keeps its title, its place and its words, also where the second call gives others.

## 0.3.0

- `suggest_plugins` takes a `place`, as `ask_user_question` and `propose` do: the install card is written to that file on the seller's board and asked there. When it is answered, closed, or none of its plugins could be shown, the package marks the file.
- A question or a proposal with a `place` is written by pi's own `write`, so the conversation shows its card. Where something refuses that `write`, cx is told what did, and that nothing was asked.
- A card's file holds what is asked once, in `questions`. The same words are no longer repeated under its head.
- A yes-or-no card closed without an answer reaches cx as closed. Until now cx read it as the seller's No.
- cx is told that a card can stand in the Inbox or in the chat, and that a card with a file is on the board, whichever tab holds it. The Inbox gives a card its file by itself from 0.13.0.

## 0.2.7

- `/reload` runs a newer version's code. pi kept the old one until it was started again.

## 0.2.6

- A helper no longer has `ask_user_question`, `propose` and `suggest_plugins`, nor the skill on them. The seller never saw a card a helper asked for, and the helper was told that they had been asked. A helper asks cx, which asks the seller.

## 0.2.5

- The skill's line and the tool's description for `suggest_plugins` open with what it is: the install card for Plugins-page plugins, one to three on one card in the seller's chat, each drawn as the Plugins page draws it, with its own install control. The rest of each is unchanged. The line pi prints for the tool, its `promptSnippet`, reads "Install card for one to three Plugins-page plugins, answered later" in place of "Suggest one to three plugins to the seller on one card, answered later".

## 0.2.4

- An Install from a plugin card is handed to cx as every answer is: one message, "The seller installed {name} from your plugin card; it is loaded now.", which starts a turn. The page sends it once that plugin is installed and loaded. An Install recorded but not handed before a stop is handed at the next start. The tool's description and result and the skill say so. The dev pi is 1.8.0.

## 0.2.3

- The package ships 3 Try it templates, `listing-brief`, `next-push`, `promo-plan`, each in English with its Chinese in `comchatx.prompts`.

## 0.2.2

- An install from a plugin card is recorded as answered and tells cx nothing, then or at a later start: pressing Install does not send cx a message or start a turn. If the plugin is installed and loaded, it is available for subsequent messages. A close, or a card none of whose plugins showed, still reaches cx.

## 0.2.1

- The skill's description is written to cx: it names the card, the three tools that put it in the chat and what the seller does on it. The skill's line on the Plugins page is unchanged.

## 0.2.0

- `suggest_plugins` puts one to three plugins, by their npm names, on one card in the seller's chat, under a `title` of up to 100 characters. It sends the page's plugin form (`comchatx.plugins/1`), records the asking and asks it again at `session_start`, and returns at once. The seller's first Install, their close, or a card none of whose plugins could be shown reaches cx as a later message, its `details` the form, the asking, the title, the names and `added`. The skill says so in one sentence. A page that does not read the plugin form shows the asking as a plain input.

## 0.1.4

- The tile's mark on the Plugins page is the signed drawing.

## 0.1.3

- `place: { file, level? }` on `ask_user_question` and `propose` writes the asking as a card to that file on the seller's board instead of the chat, and returns at once with no dialog. The card's front matter is `title`, `asks: true`, `level` where given and `questions`, the form as one line of JSON. Its body is the questions and options in words. The seller answers it in the Inbox (cx-board-tasks 0.3.5), and the answer comes to cx as the seller's message naming the card. Without `place`, both tools are as before. The skill says so in one line.

## 0.1.2

- The card's name is the one signed on 2026-11-17: "Question Cards" on the English page (`comchatx.name`) and 「提问卡」 on the Chinese page (`comchatx.nameZh`).
- `package-lock.json`'s own version, which still read 0.1.0, reads the package's version again.

## 0.1.1

- Nothing in the package changed: this is its first version published from GitHub, under npm's trusted publisher, with provenance.

## 0.1.0

- One tool, `ask_user_question`: questions with options on one card of the ComChatX page, answered later.
- A second tool, `propose`: one thing on the ComChatX page's confirm card for a yes or a no, answered later.
- An answer is recorded when the seller gives it and handed to cx at the next start if cx never got it; a card is asked again only from the conversation's active branch; an answer to a card asked before pi reloaded ends quietly.
