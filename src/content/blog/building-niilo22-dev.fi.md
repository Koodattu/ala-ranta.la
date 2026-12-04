---
lang: fi
translationKey: "building-niilo22-dev"
slug: "hakukone-kaikkeen-mita-niilo22-on-sanonut"
title: "Hakukone kaikkeen, mitä Niilo22 on koskaan sanonut"
description: "Miten muutin reilusti yli kymmenen vuoden suomenkieliset YouTube-videot haettavaksi arkistoksi sanatason aikaleimoilla."
pubDate: 2026-11-28
tags: ["Tekoäly", "Puheentunnistus", "PostgreSQL"]
draft: false
heroImage: "/images/niilo22-dev.png"
---

Niilo22 on tehnyt YouTube-videoita reilusti yli kymmenen vuotta, ja suomalainen internetkulttuuri on täynnä hänen lausahduksiaan. Ongelma on niiden löytäminen. YouTuben haku katsoo vain otsikoita ja kuvauksia, joten jos muistat repliikin mutta et videota, olet pulassa.

niilo22.dev korjaa sen. Haet sitä, mitä sanottiin, ja tulos vie täsmälleen oikeaan sekuntiin videossa.

## Putki

Ensimmäinen vaihe on tylsä ja tärkeä: lataa kanavan metatiedot ja ääni yt-dlp:llä ja pidä kirjaa siitä, mitä on jo käsitelty, jotta ajon voi keskeyttää ja jatkaa.

Sitten litterointi. Käytin faster-whisperiä isolla mallilla, koska suomen puheentunnistus kompastelee yhä murteisiin, mumiseviin kohtiin ja taustameluun, ja Niilo22:n videoissa on kaikkia kolmea. Tärkein asetus on sanatason aikaleimat. Lausetason aikaleimat veisivät lähelle oikeaa kohtaa. Sanatason aikaleimat osuvat siihen.

## Haku, joka antaa kirjoitusvirheet anteeksi

Litteroinnit pilkotaan limittäisiin paloihin ja tallennetaan PostgreSQL:ään. Kokotekstihaku hoitaa tavallisen tapauksen ja trigrammihaku loput: kirjoitusvirheet, litterointivirheet ja sen, että ihmiset muistavat lausahduksen vähän väärin. Käytännössä sumea haku on tärkeämpi kuin odotin, koska kukaan ei muista lausahduksia tarkalleen.

Käyttöliittymä on Next.js ja rajapinta Fastify, ja kokonaisuus pyörii Docker Composella.

## Kokeilu, joka ei päätynyt tuotantoon

Kun litterointeja oli tuhansien tuntien edestä, en voinut vastustaa kiusausta hienosäätää pientä kielimallia niillä Unslothin avulla. Tulos tuotti tekstiä, joka kuulosti etäisesti oikealta, mutta se ei ollut hyödyllinen, ja se herätti ilmeisiä kysymyksiä sanojen laittamisesta oikean ihmisen suuhun. Se jäi kokeiluksi. Hakukone on se hyödyllinen osa.

## Mitä tekisin toisin

Varaisin enemmän aikaa litterointien siivoamiseen. Puheentunnistus on tarpeeksi hyvää ollakseen hyödyllistä ja tarpeeksi huonoa, että nimet, slangi ja tunnuslauseet vaativat käsin korjausta. Pieni korjaussanakirja litteroinnin jälkeen paransi hakutuloksia enemmän kuin isompaan malliin vaihtaminen.
