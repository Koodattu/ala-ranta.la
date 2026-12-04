---
lang: en
---

Voice Guided Imaging lets you make and edit AI images by talking. Hold the button, say "a cat in a spacesuit", then "make it red" and "add the moon behind it", and the image changes step by step.

The interesting design choice is the split into two servers. A light relay handles the web page, sessions, and queue, and can run anywhere cheap. A heavy backend does the actual inference on a GPU, either in the cloud or on a local machine. The relay talks to whichever backend is available, so a demo can run on a borrowed gaming PC when the cloud budget is gone.

Users get progress updates while they wait in the queue, and finished images go into a saved gallery. Each session is capped at ten images so one enthusiastic visitor cannot hold the GPU hostage. It runs at imagen.koodattu.dev.
