---
lang: en
---

Many small businesses in South Ostrobothnia run their customer contact through WhatsApp, so at GPT Lab Seinäjoki we wanted to show what a language model could do inside it. This proof of concept connects to WhatsApp through Neonize, a Python wrapper around the Whatsmeow library.

We built it around concrete scenarios: a hairdresser taking booking questions, and a car parts retailer answering whether a part fits a given model. Beyond text, the assistant reads links, PDFs, and Word files, analyses photos, transcribes voice messages, and can generate images. Conversation history is kept in a local database, so it remembers what the customer asked last week.

The demos made the opportunity concrete for business owners in a way slides never did. It also made the limits concrete, which was just as useful.
