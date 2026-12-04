---
lang: en
---

Niilo22 is one of Finland's best known YouTubers, with well over a decade of videos. Finding the one where he said a specific thing is nearly impossible with YouTube search, so I built an archive that searches what was actually said.

The pipeline downloads channel metadata and audio with yt-dlp and transcribes the Finnish speech with faster-whisper, keeping word-level timestamps. Transcripts are chunked and imported into PostgreSQL with full-text and fuzzy search, so a slightly misspelled query still lands on the right moment. A hit links straight to the timestamp in the video.

The frontend is Next.js and the API is Fastify, both deployed with Docker Compose. On the side I experimented with fine-tuning a small language model on the transcripts with Unsloth. That part stayed an experiment, but it was a good excuse to learn the tooling.
