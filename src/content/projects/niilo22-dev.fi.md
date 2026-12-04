---
lang: fi
---

Niilo22 on yksi Suomen tunnetuimmista tubettajista, ja videoita on kertynyt reilusti yli kymmenen vuoden ajalta. Sen yhden videon löytäminen, jossa hän sanoi jotain tiettyä, on YouTuben haulla lähes mahdotonta, joten rakensin arkiston, josta voi hakea sitä, mitä videoissa oikeasti sanotaan.

Putki lataa kanavan metatiedot ja äänen yt-dlp:llä ja litteroi suomenkielisen puheen faster-whisperillä sanatason aikaleimoineen. Litteroinnit pilkotaan ja tuodaan PostgreSQL:ään, jossa on kokotekstihaku ja sumea haku, joten vähän väärin kirjoitettukin haku osuu oikeaan kohtaan. Hakutulos vie suoraan oikeaan kohtaan videossa.

Käyttöliittymä on Next.js ja rajapinta Fastify, ja molemmat julkaistaan Docker Composella. Sivussa kokeilin pienen kielimallin hienosäätöä litterointien pohjalta Unslothilla. Se jäi kokeiluksi, mutta oli hyvä syy opetella työkalut.
