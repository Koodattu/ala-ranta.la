---
lang: en
translationKey: "lunch-menu-apps"
slug: "lunch-menu-apps-through-the-years"
title: "Eight years of lunch menu apps"
description: "I have built the same app four times since 2016. What changed, and what did not."
pubDate: 2026-11-12
tags: ["Flutter", "Android", "Side projects"]
draft: false
heroImage: "/images/sdx-restaurant-menus.png"
---

Every developer has a project they keep coming back to. Mine is the lunch menu app. I have built one four times since 2016, and each version says something about where I was at the time.

## 2016: SeAMK Ruoka

My first Android app. The student restaurant's weekly menu lived on a website that was miserable on a phone, and Sodexo had a JSON API. I called the API, parsed the response, and put the result in a list. That was the entire app.

It was rough, but friends used it every day, and that feeling of seeing your own app on someone else's phone is what got me hooked on building things.

## 2018: Räccis Food Royale

A friend could never decide between the two lunch places near campus, so I made an app that showed both menus side by side. One restaurant had an API. The other had a web page, so I scraped it. The scraper broke every time the page changed, which taught me more about fragile integrations than any course did.

## 2021: The staff restaurant app

This was the first version with a backend. A staff restaurant published its menu as a Word document in Google Drive, and I did not want to ask the kitchen to change how they worked. So a Spring Boot service watched the Drive folder, parsed the document into PostgreSQL, and a Flutter app showed the menu in two languages, with history and dish voting.

The lesson: fit the software to the people, not the other way round. The kitchen never had to learn anything new, and that is why it worked.

## 2024: SDX Restaurant Menus

The latest version covers more than a hundred Sodexo restaurants across Finland, sorts them by distance, and runs on phones and the web. A scheduled job keeps the restaurant data fresh, so it mostly maintains itself.

## What stayed the same

The technology changed completely between versions: Java on Android, then Spring Boot, then Flutter. The problem did not. People want to know what is for lunch, quickly, without opening three websites.

That is probably why I keep rebuilding it. It is a small problem I understand completely, which makes it the perfect place to try a new stack without also having to learn a new domain. If you want to learn a framework, build the thing you already know by heart.
