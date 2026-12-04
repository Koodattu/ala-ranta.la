---
lang: en
---

Song requests are a staple of Twitch streams, and most solutions are web services that need yet another account. This one is a Windows desktop app written in C# and WPF that sits next to OBS.

Viewers redeem a Channel Points reward with a song name or link. The app finds the track on Spotify, or plays it in a built-in YouTube player, and adds it to the queue. If the song cannot be found or is not allowed, the app refunds the viewer's points automatically, which removes the most common source of grumbling in chat.

The streamer gets a simple queue view to skip, reorder, or ban songs. Building it was a good reminder of how much I like WPF for small, focused desktop tools.
