---
lang: fi
---

Kun olin rakentanut muutaman puheavustajan eri demoihin, huomasin kirjoittavani samaa putkistoa yhä uudelleen. Tämä kehys, jonka repositorion nimi on TimeLess SJK, kokoaa sen yhteen paikkaan.

Avustaja on putki vaihdettavia moduuleja: puheentunnistus, kielimalli, muisti ja puhesynteesi. Whisper hoitaa tunnistuksen, Ollama ajaa mallit paikallisesti, ja suomenkieliseen puheeseen se tukee esimerkiksi Piper- ja F5-TTS-ääniä. Kaikki voi toimia yhdellä koneella ilman pilvikutsuja, millä on merkitystä, kun demon yleisö kysyy, minne heidän äänidatansa menee.

Muisti on erotettu alustaintegraatioista, joten sama avustaja voi olla pöydällä mikrofonin takana, verkkosivulla tai chat-sovelluksessa ilman, että sen persoonallisuutta tarvitsee kirjoittaa joka kerta uudelleen.
