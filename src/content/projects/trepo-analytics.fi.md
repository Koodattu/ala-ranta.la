---
lang: fi
---

TREPO on Tampereen yliopiston avoin julkaisuarkisto, johon päätyvät kaikki opinnäytteet ja iso osa tutkimuksesta. Halusin tietää, mitä siellä oikeasti luetaan, joten kirjoitin kaapijan, joka käy uudet julkaisut läpi ja tallentaa ne SQLiteen. Se osaa jatkaa siitä, mihin jäi, mikä on tärkeää, kun ensimmäinen haku kestää tunteja.

Jokaiseen julkaisuun haetaan hyväksymispäivä ja latausmäärät. Halutessaan kielimalli voi myös arvioida, kuinka kiinnostavalta otsikko kuulostaa. Siitä tuli yllättävän hyvä suodatin harvinaisten helmien löytämiseen tuhansien opinnäytteiden joukosta.

Tulokset näkyvät kahdella tavalla: nopeina raportteina komentorivillä ja pienenä Flask-dashboardina, jossa on kaavioita, rankingeja ja suodattimia vuoden, tiedekunnan ja tyypin mukaan. Dashboard pyörii myös osoitteessa trepo.koodattu.dev.
