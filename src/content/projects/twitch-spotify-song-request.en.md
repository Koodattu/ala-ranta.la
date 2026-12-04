---
lang: en
---

The lightest possible version of Twitch song requests. There is no server and nothing to host: it is an HTML page you add to OBS as a browser source.

Python is only used once, to run the OAuth flows for Twitch and Spotify and write the tokens to a file. After that, plain JavaScript in the browser source listens for Channel Point redemptions, searches Spotify, adds the track to the queue, and reports in chat when a request fails. It does need Spotify Premium, since the queue API is not available on free accounts.

I wrote it for streamers who wanted song requests without installing anything, and it is a nice example of how far a single HTML file can go.
