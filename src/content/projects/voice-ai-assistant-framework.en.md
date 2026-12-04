---
lang: en
---

After building a few voice assistants for different demos, I kept rewriting the same plumbing. This framework, known in the repository as TimeLess SJK, pulls that plumbing into one place.

An assistant is a pipeline of swappable modules: speech-to-text, a language model, memory, and text-to-speech. Whisper handles recognition, Ollama runs models locally, and for Finnish speech it supports voices such as Piper and F5-TTS. Everything can run on one machine with no cloud calls, which matters when the people you are demoing to ask where their voice data goes.

Memory is kept separate from the platform integrations, so the same assistant can sit behind a microphone on a desk, a web page, or a chat app without rewriting its personality each time.
