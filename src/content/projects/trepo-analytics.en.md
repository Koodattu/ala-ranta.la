---
lang: en
---

TREPO is Tampere University's open repository, where every thesis and a lot of research ends up. I wanted to know what actually gets read there, so I wrote a scraper that walks new submissions and stores them in SQLite. It can stop and continue where it left off, which matters when the first crawl takes hours.

Each work is enriched with its accepted date and download counts. Optionally, a language model rates how interesting a title sounds, which turned out to be a surprisingly useful filter for finding the odd gems among thousands of theses.

The results come out two ways: quick reports on the command line, and a small Flask dashboard with charts, rankings, and filters by year, faculty, and type. The dashboard also runs at trepo.koodattu.dev.
