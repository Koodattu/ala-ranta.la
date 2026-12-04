---
lang: fi
---

Henkilöstöravintola julkaisi viikon ruokalistansa Word-tiedostona Google Drivessa, ja henkilökunnan piti avata tiedosto nähdäkseen, mitä lounaaksi on. Rakensin sovelluksen sen dokumentin ympärille sen sijaan, että olisin pyytänyt ketään muuttamaan työtapojaan.

Spring Boot -backend seuraa Drive-kansiota, lataa .doc-tiedoston, kun se muuttuu, ja jäsentää listan PostgreSQL:ään. Keittiö kirjoittaa samaa dokumenttia kuin aina ennenkin. Flutter-sovellus näyttää viikon listan suomeksi ja englanniksi, säilyttää vanhojen listojen historian ja antaa henkilökunnan äänestää ruokia, mikä antoi keittiölle dataa siitä, mistä ihmiset oikeasti pitivät.

Käsin muokatun Word-tiedoston luotettava jäsentäminen oli vaikein osa. Joka viikko toi uuden muotoiluyllätyksen.
