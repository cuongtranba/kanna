---
title: Voice input
description: Dictate a prompt with the microphone button in the chat box. A small speech model runs in your browser, so the audio never leaves your device.
---

Press the microphone button beside **Send** and speak. Kanna writes what you say
into the chat box, one finished sentence at a time, and shows the words it is
still hearing on a status line. Nothing is sent until you press **Send**. Press
the button again to stop.

## One language per model

Each speech model understands one language. Speech in another language comes out
as wrong words, so Kanna never picks a language for you: the first time you
press the microphone it asks **Which language will you speak?**

| Language | Download | Notes |
| --- | --- | --- |
| Tiếng Việt | about 35 MB | Also understands English words inside a Vietnamese sentence. |
| English | about 32 MB | |

Kanna downloads the model you pick once and keeps it in the browser. Later
presses start listening at once. The status line names the language in use, and
**Change language** on that line asks again.

## Privacy

Recognition runs entirely in your browser. The audio is not sent to the Kanna
server or to any other service. The only network request is the one-time
download of the model from Hugging Face.

## Requirements

- The page is open on `localhost` or over HTTPS. Browsers give no microphone to
  a plain HTTP page, and Kanna hides the button there.
- A current Chrome, Edge, Firefox or Safari.
- About 120 MB of memory in the tab while a model is loaded.

The models are [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) by
Telegram, under the Apache 2.0 licence.
