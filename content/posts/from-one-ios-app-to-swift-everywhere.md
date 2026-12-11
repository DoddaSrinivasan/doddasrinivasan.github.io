---
title: "From one iOS app to Swift everywhere: the short version"
date: 2026-12-11
draft: true
kind: "Journey"
description: "One app, started as iOS-only, now runs its Swift on a server, on Android and in the browser. Here is how it got there."
versions: ""
series_index: true
---

<!--
STRUCTURE DRAFT. Each section has: what it is for, a word budget, and prompts to answer.
Write under each heading in your own words, then delete the comments.
Total target: 1,000-1,200 words. Dates and facts are in notes/outlines/01-opener.md.

Other title options:
- "I took my Swift app beyond Apple. Here's the short version."
- "One Swift app, four places it runs"
- "Swift beyond Apple: how one iOS app ended up on Android, the web and a server"
-->

<!--
OPENING (no heading, about 80 words)
Purpose: show before telling.
- IMAGE: iPhone, Android and browser side by side, same screen on each.
- One sentence: "This is the same app on three platforms, and most of what you can't see is the same Swift code."
- One sentence: what this post is (the short version of a three-year story) and what the series will be.
-->

## Meet ArchivePulse

<!--
About 100 words. Purpose: the reader knows what the app does before hearing how it is built.
- What is it, in one sentence a non-developer would understand?
- Why the Internet Archive? What do you personally like finding there?
- IMAGE or short clip: searching, opening an item, playing it.
-->

## 2024: just an iOS app

<!--
About 150 words. Purpose: the starting point, and the first honest admission.
- Feb 2024: it began as a showcase project. Why did you start it?
- It was built on The Composable Architecture. What did you like at first?
- Oct 2025: you rewrote it from scratch on a small architecture of your own. One or two sentences on
  why, then: "That rewrite gets its own post."
- IMAGE (optional): the 2024 version next to today's.
-->

## Then Swift went to the server

<!--
About 150 words. Purpose: the first step off Apple platforms.
- Dec 2024: what made you want a server at all?
- Why Swift, when you could have used anything? (Same language, same models, curiosity?)
- What surprised you: was it easier or harder than you expected?
- Do not name the host or where it is deployed.
-->

## One package, two homes

<!--
About 150 words. Purpose: the moment "Swift everywhere" became practical, not just possible.
- The code that describes an archive.org query lives in one Swift package. The server uses it, and so
  does the app.
- What does that buy you day to day? (Change it once; server and app can never disagree.)
- SNIPPET (optional, 5-8 lines): something tiny that shows the shared code. The block below is a
  placeholder, swap or remove it.
-->

```swift
#if canImport(FoundationEssentials)
import FoundationEssentials
#else
import Foundation
#endif
```

## Android, without leaving Swift

<!--
About 180 words. Purpose: the biggest leap, told honestly.
- Jul 2026: Skip compiles the Swift logic for Android. Search was the first feature to run there.
- Be clear about the split: the logic is shared; the screens are written again in Jetpack Compose.
  Why did you choose that over generating the UI?
- One feeling: what was it like seeing your Swift code answer a tap on an Android phone?
- One tease: it was not smooth. Name one war story by its symptom, without the answer.
- IMAGE: the Android app.
-->

## And then the browser

<!--
About 150 words. Purpose: the step nobody expects.
- Sep 2026: the same logic compiled to WebAssembly, with a web app built around it.
- What runs as Swift in the tab, and what is ordinary web code?
- One number or fact that makes it concrete, only if you have checked it.
- IMAGE: the web app in a desktop browser.
-->

## Where it stands today

<!--
About 100 words plus one visual. Purpose: the whole picture in one glance.
- VISUAL: a small table or diagram. Rows: iOS, Android, web, server. Columns: "shared Swift" and
  "written for this platform".
- Since Nov 2026 all three apps talk to the Swift server.
- One sentence of honest verdict: is it worth it so far?
-->

## What's coming in this series

<!--
About 100 words. Purpose: give the reader a reason to come back.
- Three or four teasers, one line each, as a list. Candidates:
  - Why I put a Swift server in front of someone else's API
  - One Swift package shared by the server and the app
  - My Swift state never updated Jetpack Compose, and the log said nothing
  - How one Xcode setting made my app 18 GB
- The kinds of post to expect: decisions, how-tos and war stories, each a four-minute read.
- How to follow: RSS link, and wherever else you will share.
- Later posts get linked here as they publish, so this page doubles as the series index.
-->
