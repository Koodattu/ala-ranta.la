---
lang: fi
---

Kevyin mahdollinen versio Twitchin toivekappaleista. Palvelinta ei ole eikä mitään tarvitse ylläpitää: se on HTML-sivu, joka lisätään OBS:ään selainlähteenä.

Pythonia käytetään vain kerran Twitchin ja Spotifyn OAuth-kirjautumisiin ja tunnisteiden tallentamiseen tiedostoon. Sen jälkeen selainlähteen tavallinen JavaScript kuuntelee kanavapisteiden lunastuksia, etsii kappaleen Spotifysta, lisää sen jonoon ja kertoo chatissa, jos toive epäonnistuu. Spotify Premium tarvitaan, koska jonorajapinta ei ole käytettävissä ilmaistileillä.

Tein sen striimaajille, jotka halusivat toivekappaleet asentamatta mitään, ja se on hyvä esimerkki siitä, kuinka pitkälle yksi HTML-tiedosto riittää.
