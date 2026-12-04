---
lang: fi
translationKey: "lunch-menu-apps"
slug: "kahdeksan-vuotta-lounaslistasovelluksia"
title: "Kahdeksan vuotta lounaslistasovelluksia"
description: "Olen rakentanut saman sovelluksen neljä kertaa vuodesta 2016. Mikä muuttui ja mikä ei."
pubDate: 2026-11-12
tags: ["Flutter", "Android", "Sivuprojektit"]
draft: false
heroImage: "/images/sdx-restaurant-menus.png"
---

Jokaisella kehittäjällä on projekti, johon hän palaa yhä uudelleen. Minulla se on lounaslistasovellus. Olen rakentanut sen neljä kertaa vuodesta 2016, ja jokainen versio kertoo jotain siitä, missä olin silloin.

## 2016: SeAMK Ruoka

Ensimmäinen Android-sovellukseni. Opiskelijaravintolan viikkolista oli verkkosivulla, jota oli kurja käyttää puhelimella, ja Sodexolla oli JSON-rajapinta. Kutsuin rajapintaa, jäsensin vastauksen ja laitoin tuloksen listaan. Siinä oli koko sovellus.

Se oli karkea, mutta kaverit käyttivät sitä joka päivä, ja se tunne, kun näkee oman sovelluksensa jonkun toisen puhelimessa, sai minut koukkuun rakentamiseen.

## 2018: Räccis Food Royale

Kaverini ei koskaan osannut valita kampuksen lähellä olevan kahden lounaspaikan välillä, joten tein sovelluksen, joka näytti molemmat listat rinnakkain. Toisella ravintolalla oli rajapinta. Toisella oli verkkosivu, joten kaavin sen. Kaapija hajosi aina, kun sivu muuttui, mikä opetti hauraista integraatioista enemmän kuin yksikään kurssi.

## 2021: Henkilöstöravintolan sovellus

Tämä oli ensimmäinen versio, jossa oli backend. Henkilöstöravintola julkaisi listansa Word-tiedostona Google Drivessa, enkä halunnut pyytää keittiötä muuttamaan työtapojaan. Spring Boot -palvelu seurasi Drive-kansiota ja jäsensi dokumentin PostgreSQL:ään, ja Flutter-sovellus näytti listan kahdella kielellä historian ja ruokien äänestyksen kera.

Opetus: sovita ohjelmisto ihmisiin, ei toisin päin. Keittiön ei tarvinnut opetella mitään uutta, ja juuri siksi se toimi.

## 2024: SDX Restaurant Menus

Uusin versio kattaa yli sata Sodexon ravintolaa ympäri Suomen, järjestää ne etäisyyden mukaan ja toimii puhelimella ja verkossa. Ajastettu tehtävä pitää ravintoloiden tiedot tuoreina, joten se enimmäkseen ylläpitää itseään.

## Mikä pysyi samana

Teknologia vaihtui täysin versioiden välillä: Javaa Androidilla, sitten Spring Boot, sitten Flutter. Ongelma ei vaihtunut. Ihmiset haluavat tietää, mitä lounaaksi on, nopeasti ja avaamatta kolmea verkkosivua.

Luultavasti siksi rakennan sitä yhä uudelleen. Se on pieni ongelma, jonka ymmärrän täysin, joten se on täydellinen paikka kokeilla uutta teknologiaa ilman, että samalla pitää opetella uusi toimiala. Jos haluat oppia uuden kehyksen, rakenna se asia, jonka osaat jo ulkoa.
