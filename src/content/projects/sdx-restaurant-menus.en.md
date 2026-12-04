---
lang: en
---

The latest in a long line of lunch menu apps I have built. This one covers more than a hundred Sodexo restaurants across Finland, with daily and weekly menus, search, favourites, and filters for restaurant type.

The app sorts restaurants by distance from where you are, which needed coordinates the menu API does not provide. A scheduled job keeps restaurant metadata up to date, so new locations show up without anyone touching the app.

It is written in Flutter and also runs on the web at sdx.koodattu.dev. Mostly it exists because I wanted to know what is for lunch without opening three different websites, and it turns out other people did too.
