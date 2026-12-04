---
lang: en
---

A staff restaurant published its weekly menu as a Word document in Google Drive, and staff had to open the file to see what was for lunch. I built an app around that document instead of asking anyone to change their workflow.

A Spring Boot backend watches the Drive folder, downloads the .doc when it changes, and parses the menu into PostgreSQL. The kitchen keeps writing the same document they always did. The Flutter app shows the week's menu in Finnish and English, keeps a history of past menus, and lets staff vote on dishes, which gave the kitchen some data on what people actually liked.

Parsing a hand-edited Word file reliably was the hard part. Every week brought a new formatting surprise.
