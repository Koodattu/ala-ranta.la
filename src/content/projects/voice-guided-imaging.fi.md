---
lang: fi
---

Voice Guided Imaging antaa luoda ja muokata tekoälykuvia puhumalla. Pidä nappia pohjassa, sano "kissa avaruuspuvussa", sitten "tee siitä punainen" ja "lisää kuu taustalle", ja kuva muuttuu askel kerrallaan.

Kiinnostavin ratkaisu on jako kahteen palvelimeen. Kevyt välityspalvelin hoitaa verkkosivun, sessiot ja jonon, ja sen voi ajaa missä tahansa halvalla. Raskas backend tekee varsinaisen inferenssin näytönohjaimella joko pilvessä tai paikallisella koneella. Välityspalvelin puhuu sille backendille, joka on saatavilla, joten demon voi ajaa lainatulla pelikoneella, kun pilvibudjetti on käytetty.

Käyttäjä näkee etenemisen jonossa odottaessaan, ja valmiit kuvat tallentuvat galleriaan. Jokainen sessio on rajattu kymmeneen kuvaan, jotta yksi innokas kävijä ei voi varata näytönohjainta itselleen. Palvelu pyörii osoitteessa imagen.koodattu.dev.
