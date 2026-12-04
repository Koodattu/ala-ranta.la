---
lang: en
translationKey: "building-niilo22-dev"
slug: "building-niilo22-dev"
title: "Building a search engine for everything Niilo22 has ever said"
description: "How I turned well over a decade of Finnish YouTube videos into a searchable archive with word-level timestamps."
pubDate: 2026-11-28
tags: ["AI", "Speech-to-text", "PostgreSQL"]
draft: false
heroImage: "/images/niilo22-dev.png"
---

Niilo22 has been making YouTube videos for well over a decade, and Finnish internet culture is full of his quotes. The problem is finding them. YouTube search only looks at titles and descriptions, so if you remember a line but not the video, you are out of luck.

niilo22.dev fixes that. You search for what was said, and the result takes you to the exact second in the video.

## The pipeline

The first step is boring and important: download the channel's metadata and audio with yt-dlp, and keep track of what has already been processed, so the job can be stopped and resumed.

Then comes transcription. I used faster-whisper with a large model, because Finnish speech recognition still struggles with dialect, mumbling, and background noise, and Niilo22's videos have all three. The key setting is word-level timestamps. Sentence-level timestamps would get you near the moment. Word-level ones land on it.

## Search that forgives typos

Transcripts are split into overlapping chunks and stored in PostgreSQL. Full-text search handles the normal case, and trigram matching handles the rest: misspellings, transcription errors, and people remembering a quote slightly wrong. In practice the fuzzy part matters more than I expected, because nobody remembers quotes exactly.

The frontend is Next.js and the API is Fastify, and the whole thing runs with Docker Compose.

## The experiment that did not ship

With thousands of hours of transcripts, I could not resist trying to fine-tune a small language model on them with Unsloth. The result could produce text that sounded vaguely right, but it was not useful, and it raised obvious questions about putting words in a real person's mouth. It stayed an experiment. The search engine is the useful part.

## What I would do differently

I would budget more time for cleaning transcripts. Speech recognition is good enough to be useful and bad enough that names, slang, and catchphrases need manual fixes. A small correction dictionary applied after transcription improved search results more than switching to a larger model did.
