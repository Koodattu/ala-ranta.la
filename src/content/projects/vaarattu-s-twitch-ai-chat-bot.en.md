---
lang: en
---

A chat bot for my own Twitch channel, built on Gemini. It stays quiet until someone mentions it, then answers in a personality written for the channel, and remembers what each viewer has talked to it about before.

The interesting part is that it can see the stream. Streamlink and FFmpeg grab a frame on request, OCR reads the text on screen, and the model comments on what is actually happening. The same frame grabbing is used to detect when ads are running, so the bot does not talk over them. It can also search the web when a question needs fresh information.

Most of the work went into making it feel like a regular in chat rather than a help desk: short answers, some attitude, and knowing when not to reply.
