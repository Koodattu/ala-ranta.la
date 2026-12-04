---
lang: en
---

Fyr'alath was the legendary axe of a World of Warcraft expansion, and crafting it took a long list of materials bought from the auction house. Prices moved every day and differed wildly between regions, so I started tracking them.

A Flask backend pulls auction house data every hour and stores it in MongoDB. The site breaks down what each material costs, how the total cost to craft has moved over time, and how regions compare. Blizzard achievement data and Raider.IO show how many players have actually obtained the axe, day by day and by class.

It ran on a small DigitalOcean droplet at fyralath.koodattu.dev. A niche tool, but players used it to time their purchases, and I learned a lot about handling time series data that never stops arriving.
