import { education, experience, profile } from "./profile";

export type Locale = "en" | "fi";

export const homeCopy = {
  hero: {
    statement: {
      en: `Software engineer and CTO at Clevoy, based in ${profile.location}.`,
      fi: "Ohjelmistokehittäjä ja Clevoyn teknologiajohtaja Seinäjoelta.",
    },
    intro: [
      {
        en: "I turn what a business needs into software people use every day. I design the architecture, write much of the code myself, and stay until it works.",
        fi: "Muutan liiketoiminnan tarpeet ohjelmistoiksi, joita käytetään joka päivä. Suunnittelen arkkitehtuurin, kirjoitan ison osan koodista itse ja pysyn mukana, kunnes kaikki toimii.",
      },
      {
        en: "In my own time I build whatever idea won't leave me alone: Twitch bots, game tools, and a search engine for everything Niilo22 has ever said.",
        fi: "Omalla ajallani rakennan ideoita, jotka eivät jätä rauhaan: Twitch-botteja, pelityökaluja ja hakukoneen kaikkeen, mitä Niilo22 on koskaan sanonut.",
      },
    ],
    lede: [
      {
        en: "I build AI-first software end to end: I sit down with the people who will use it, ship a first version fast, and stay until it works in their day.",
        fi: "Rakennan tekoälyä hyödyntäviä ohjelmistoja alusta loppuun: istun alas niiden ihmisten kanssa, jotka sitä käyttävät, julkaisen ensimmäisen version nopeasti ja pysyn mukana, kunnes se toimii heidän arjessaan.",
      },
      {
        en: "Before Clevoy I did applied AI research at Tampere University and built industrial desktop software at Prima Power.",
        fi: "Ennen Clevoyta tein soveltavan tekoälyn tutkimusta Tampereen yliopistolla ja teollisuuden työpöytäohjelmistoja Prima Powerilla.",
      },
    ],
    actions: {
      email: { en: "Email me", fi: "Lähetä sähköpostia" },
      cv: { en: "CV", fi: "CV" },
    },
    proof: {
      current: { en: "Now", fi: "Nyt" },
      previous: { en: "Before", fi: "Aiemmin" },
    },
  },
  about: {
    title: { en: "About", fi: "Minusta" },
  },
  focus: {
    title: { en: "Where my time goes", fi: "Mihin aikani menee" },
    items: [
      {
        title: { en: "Product and engineering at Clevoy", fi: "Tuote ja teknologia Clevoylla" },
        text: {
          en: "Setting technical direction while staying close to the build: product architecture, apps, backend services, infrastructure, and admin tooling.",
          fi: "Vien teknistä suuntaa eteenpäin pysyen lähellä toteutusta: tuotearkkitehtuuri, sovellukset, backend-palvelut, infrastruktuuri ja hallintatyökalut.",
        },
        href: "/work/clevoy/",
      },
      {
        title: { en: "A long trail of side projects", fi: "Pitkä jono sivuprojekteja" },
        text: {
          en: "AI tools, Twitch bots, game utilities, food apps, trackers, and workshop demos, built because the idea would not leave me alone.",
          fi: "Tekoälytyökaluja, Twitch-botteja, pelityökaluja, ruoka-appeja, dataseurantaa ja työpajademoja, koska idea ei jättänyt rauhaan.",
        },
        href: "/projects/",
      },
      {
        title: { en: "Life outside the build", fi: "Elämä projektien ulkopuolella" },
        text: {
          en: "Games, gym sessions, streams, and good food. Simple ways to switch off when I am not working or chasing the next side project.",
          fi: "Pelejä, salitreenejä, striimejä ja hyvää ruokaa. Yksinkertaisia tapoja nollata, kun en ole töissä tai viemässä seuraavaa sivuprojektia eteenpäin.",
        },
      },
    ],
  },
  projects: {
    title: { en: "Projects", fi: "Projektit" },
    intro: {
      en: "Things I have built over the years: AI tools, game and stream utilities, mobile apps, dashboards, and small websites. Most have source code on GitHub, and some still have a live demo.",
      fi: "Vuosien varrella rakentamiani asioita: tekoälytyökaluja, peli- ja striimityökaluja, mobiilisovelluksia, dashboardeja ja pieniä verkkosivustoja. Useimpien lähdekoodi on GitHubissa, ja osalla on yhä toimiva demo.",
    },
  },
  work: {
    title: { en: "Work", fi: "Työura" },
  },
  studies: {
    title: { en: "Studies", fi: "Opinnot" },
  },
  thread: {
    title: { en: "The through-line is ownership", fi: "Punainen lanka on omistajuus" },
    steps: [
      {
        year: { en: "2018", fi: "2018" },
        title: { en: "Industrial software", fi: "Teollisuusohjelmistot" },
        text: {
          en: "Desktop applications, machine interfaces, diagnostics, and internal tools at Prima Power.",
          fi: "Työpöytäsovelluksia, koneliittymiä, diagnostiikkaa ja sisäisiä työkaluja Prima Powerilla.",
        },
      },
      {
        year: { en: "2024", fi: "2024" },
        title: { en: "Applied AI research", fi: "Soveltavan tekoälyn tutkimus" },
        text: {
          en: "Language models, machine vision, prototypes, and workshops for local companies at Tampere University.",
          fi: "Kielimalleja, konenäköä, prototyyppejä ja työpajoja paikallisille yrityksille Tampereen yliopistolla.",
        },
      },
      {
        year: { en: "2026", fi: "2026" },
        title: { en: "Technology leadership", fi: "Teknologiajohtaminen" },
        text: {
          en: "CTO responsibility for product, architecture, infrastructure, and delivery at Clevoy.",
          fi: "Teknologiajohtajan vastuu tuotteesta, arkkitehtuurista, infrastruktuurista ja toimituksesta Clevoylla.",
        },
      },
      {
        year: { en: "Now", fi: "Nyt" },
        title: { en: "AI-first product engineering", fi: "Tekoälylähtöinen tuotekehitys" },
        text: {
          en: "Software and AI systems that are useful before they are impressive.",
          fi: "Ohjelmistoja ja tekoälyjärjestelmiä, jotka ovat hyödyllisiä ennen kuin ne ovat vaikuttavia.",
        },
      },
    ],
  },
  approach: {
    title: { en: "How I work", fi: "Miten teen töitä" },
    items: [
      {
        title: { en: "Next to the people who use it", fi: "Lähellä niitä, jotka sitä käyttävät" },
        text: {
          en: "I work beside the people the software is for, not behind a ticket queue. The best requirements come from watching someone do their job.",
          fi: "Teen töitä niiden ihmisten vierellä, joille ohjelmisto tehdään, en tikettijonon takana. Parhaat vaatimukset syntyvät, kun näkee jonkun tekevän työtään.",
        },
      },
      {
        title: { en: "A first version in days", fi: "Ensimmäinen versio päivissä" },
        text: {
          en: "A working prototype answers questions a meeting cannot. I ship something small early and let real use decide what comes next.",
          fi: "Toimiva prototyyppi vastaa kysymyksiin, joihin palaveri ei pysty. Julkaisen jotain pientä aikaisin ja annan oikean käytön ratkaista, mitä tehdään seuraavaksi.",
        },
      },
      {
        title: { en: "AI where it earns its place", fi: "Tekoälyä siellä, missä siitä on hyötyä" },
        text: {
          en: "Language models, speech, and vision are part of most things I build, and AI tools are part of how I build them. They go where they make the product better, and stay out where they don't.",
          fi: "Kielimallit, puhe ja konenäkö ovat osa useimpia rakentamiani asioita, ja tekoälytyökalut ovat osa sitä, miten rakennan. Niitä käytetään siellä, missä ne parantavat tuotetta, eikä siellä, missä eivät.",
        },
      },
      {
        title: { en: "I stay until it works", fi: "Pysyn mukana, kunnes se toimii" },
        text: {
          en: "Deployment is the middle, not the end. I stay through the rollout, the bug reports, and the second round of changes.",
          fi: "Julkaisu on puoliväli, ei loppu. Pysyn mukana käyttöönotossa, vikailmoituksissa ja toisella muutoskierroksella.",
        },
      },
    ],
  },
  writing: {
    title: { en: "Blog", fi: "Blogi" },
    intro: {
      en: "Longer write-ups about the things I build and what I learn along the way.",
      fi: "Pidempiä kirjoituksia rakentamistani asioista ja siitä, mitä matkalla opin.",
    },
    empty: { en: "No published posts yet.", fi: "Ei julkaistuja kirjoituksia vielä." },
  },
  contact: {
    title: { en: "Contact", fi: "Yhteystiedot" },
    text: {
      en: "Email is the best way to reach me, LinkedIn works too. If you are in Seinäjoki, coffee or a burger also works.",
      fi: "Sähköposti on paras tapa tavoittaa minut, LinkedIn käy myös. Jos olet Seinäjoella, kahvi tai burgeri käy aina.",
    },
  },
};

export const localizedExperience = {
  en: experience,
  fi: [
    {
      ...experience[0],
      role: "Teknologiajohtaja",
      period: "Tammikuusta 2026",
      summary: "Johdan teknologiastrategiaa ja rakennan full-stack-alustaa, joka kattaa mobiilin, backendin, infrastruktuurin ja hallintatyökalut.",
      details: [
        "Vastaan arkkitehtuurista ja toteutuksesta SaaS-, B2B- ja B2C-tuotepinnoilla.",
        "Työskentelen vaatimuksista ja sidosryhmäsuunnittelusta käyttöönottoon, kustannusoptimointiin, ylläpitoon ja iterointiin.",
      ],
    },
    {
      ...experience[1],
      role: "Tutkimusassistentti",
      period: "Kesäkuu 2024 – joulukuu 2025",
      summary: "Työskentelin GPT Lab Seinäjoki -projektissa ja tutkin suurten kielimallien sekä soveltavan tekoälyn käyttötapoja paikallisille yrityksille.",
      details: [
        "Rakensin prototyyppejä, joissa hyödynnettiin kielimalleja, konenäköä, optimointia ja ohjelmistokehityksen työnkulkuja.",
        "Osallistuin tutkimukseen, raportointiin, viestintään ja tapahtumien järjestämiseen.",
      ],
    },
    {
      ...experience[2],
      role: "Ohjelmistosuunnittelija",
      period: "Huhtikuu 2018 – marraskuu 2022",
      summary: "Kehitin Windows-työpöytäsovelluksia, sisäisiä työkaluja, käyttöliittymiä ja parametrointityönkulkuja.",
      details: [
        "Rakensin C#-, .NET Framework-, WinForms- ja WPF-sovelluksia teollisiin ohjelmistoympäristöihin.",
        "Paransin testausta, diagnostiikkaa, asennusta ja sisäisiä tuottavuustyökaluja.",
      ],
    },
  ],
};

export const localizedEducation = {
  en: education,
  fi: [
    {
      ...education[0],
      role: "Tekniikan maisteri, tietotekniikka",
      period: "Elokuu 2023 – joulukuu 2025",
      summary: "Painotus laajamittaisessa ohjelmistokehityksessä, ohjelmistotuotannon prosesseissa, projektinhallinnassa ja tietopohjaisissa web-järjestelmissä.",
      details: [
        "Tein diplomityön parhaalla arvosanalla.",
        "Opiskelin ohjelmistoprosesseja, projektinhallintaa ja web-järjestelmien suunnittelua teollisuuslähtöisestä näkökulmasta.",
      ],
    },
    {
      ...education[1],
      role: "Insinööri (AMK), tietotekniikka",
      period: "Syyskuu 2015 – toukokuu 2019",
      summary: "Erikoistuin ohjelmointiin ja ohjelmistokehitykseen rakentamalla käytännön mobiili- ja työpöytäsovelluksia.",
      details: [
        "Valmistuin painotetulla keskiarvolla 4,24 asteikolla 0-5.",
        "Sain opinnäytetyöstä parhaan arvosanan.",
      ],
    },
  ],
};
