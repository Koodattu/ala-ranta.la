---
lang: en
---

Twitch's own analytics tell a streamer very little about individual viewers, so I built my own for my channel. Vaarattu.TV records chat, watch time, channel point redemptions, and emote use, including BTTV, FFZ, and 7TV emotes, and turns it into stream history and leaderboards.

Moderators get a search across chat history, which is handy when someone claims they never said that. The feature people actually talk about, though, is the viewer biographies: auto-generated, satirical Finnish Wikipedia-style articles about regulars, written from what they do in chat. They are affectionate, a bit unfair, and very popular.

It runs self-hosted as a set of containers: a collector that listens to Twitch, a database, an API, and the web frontend at vaarattu.tv.
