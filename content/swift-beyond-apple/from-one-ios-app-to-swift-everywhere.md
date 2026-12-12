---
title: "From one iOS app to Swift everywhere: the short version"
date: 2026-12-11
draft: true
kind: "Journey"
description: "One app, started as iOS-only, now runs its Swift on a server, on Android and in the browser. Here is how it got there."
versions: ""
---

## Meet ArchivePulse

ArchivePulse is a relatively complex app that I've been working on, on and off, since 2024. I started it with two intentions: a playground to explore Apple platforms beyond iOS, and a near-real-world app to evaluate new technologies and frameworks.

Oftentimes a todo app is just boring, and not complex enough to compare things like TCA, or Swift Observation vs ObservableObject.

Thus ArchivePulse (previously iShowCase) was born. It's a mobile client for the [Internet Archive](https://archive.org)'s audio and video content. A simple onboarding lets you choose your interests, and those shape your discover feed. You can search, like items and play them, and a local database caches the feed and keeps your favorites.

## 2024: just an iOS app

The first iteration was a very ambitious one: iOS, iPad, Mac, Watch, and at some point even Vision. I must admit, I spent a long time perfecting the UI against Spotify, Apple Music and YouTube, over-architecting every single component, with a glorious design system and performant SwiftUI from day one. (My first SwiftUI project)

{{< screens src="images/ishowcase-v1/search.png, images/ishowcase-v1/detail.png, images/ishowcase-v1/player.png" alt="iShowCase, built in 2024, on iPhone: search, item detail and the player" caption="iShowCase, built in 2024: search, item detail and the player." >}}

I settled on PointFree's TCA and learned a lot along the way: TaskLocal, UDF, AVPlayer, queue management, the iOS vs iPad layout madness. It looked okay-ish, but nowhere near production ready. The APIs and response models were clumsy, and one decoding error took the whole list down to an error page. I navigated my way around these.

### Lessons learnt

By late 2024, clearing the dust after a long gap, it was time for a retrospective.

1. TCA (1.6) complicated the project. With a single store, passing actions up and down between parent and child was painful, and lists weren't performant. TCA's answer was multiple stores, and a promise to change things in 2.0.
2. The networking was fully owned by the app, so a broken decoding meant a new release.

Around the same time I was deepening my Swift Concurrency knowledge through Antoine van der Lee's wonderful [Swift Concurrency course](https://www.avanderlee.com/swift/swift-concurrency-course-tutorial-book/).

So I decided to rewrite the whole application from scratch, replacing TCA with a small UDF library of my own, inspired by [Majid](https://swiftwithmajid.com/), and TCA, and built on what I'd learned: strict concurrency rules enforced throughout, with task abstractions. More on that in another post shortly.

And for the networking, I decided to introduce a server exposing an API.

## Then Swift went to the server

Truth be told, the server was the first piece of the new app I wrote. I had written backend APIs before, in Spring Boot, for work. So the obvious move was to do that again. Instead, I decided to give server-side Swift a try. Not because it was the natural choice, but because I was curious how it would hold up.

In December 2024 I started a [Vapor](https://vapor.codes) app in front of the Internet Archive API, mapping its query language into something the app could call, running in Docker from the first week. I must admit, I was surprised how little there was to learn. Routes, controllers, middleware, a client to call upstream: if you've done Spring Boot, the shape is familiar. And the rest was just Swift. `Codable` models, `async`/`await`, the same types I'd write in the app. Thanks to the app already being modularized, for the most part it was moving code into a different package and updating imports. The whole thing was up and answering search queries the same weekend.

From day one, the app and the server shared the same models and query logic. So the app could talk to the Internet Archive directly, or go through the server, by flipping a flag. For a long time the flag stayed on direct, and the server sat there as a fallback.

It used to run as a Docker image on Render. Recently I moved it to Vercel, which can now run Swift. But that's a story for another post.

### One package, two homes

Everything that knows how to talk to the Internet Archive lives in one Swift package with three products:

```mermaid
flowchart LR
  subgraph pkg["ArchivePulseAPI, one Swift package"]
    direction TB
    Server["ArchivePulseServer<br/><small>Vapor executable</small>"]
    Client["ArchivePulseAPIClient<br/><small>library</small>"]
    DSL["InternetArchiveDSL<br/><small>models · query clauses · request builders</small>"]
    Server --> DSL
    Client --> DSL
  end
  App["App"] --> Client
  Client -. "flag: direct" .-> IA[("archive.org")]
  Client -. "flag: proxy" .-> Server
  Server --> IA
```

```swift
// Package.swift, trimmed
products: [
    .executable(name: "ArchivePulseServer", targets: ["ArchivePulseServer"]),
    .library(name: "ArchivePulseAPIClient", targets: ["ArchivePulseAPIClient"]),
    .library(name: "InternetArchiveDSL", targets: ["InternetArchiveDSL"]),
],
targets: [
    .executableTarget(name: "ArchivePulseServer", dependencies: ["InternetArchiveDSL", /* Vapor… */]),
    .target(name: "ArchivePulseAPIClient", dependencies: ["InternetArchiveDSL"]),
    .target(name: "InternetArchiveDSL"),
]
```

The important one is `InternetArchiveDSL`. It has zero dependencies, not even Vapor. It holds the models, and a tiny query language that turns typed clauses into the Lucene-style string the Internet Archive expects:

```swift
indirect enum Clause {
    case title(String)
    case creator(String)
    case mediaTypes([Item.MediaType])
    case and([Clause])
    case or([Clause])
}
```

On top of that sit request builders. And here is the payoff: the server's route and the app's client are the same five lines.

```swift
// On the server (Vapor)
func search(req: Request) async throws -> Search.Output {
    let request = SearchRequestBuilder(metadata: try req.query.decode(Search.Input.Metadata.self))
        .with(filter: try req.query.decode(Search.Input.Filter.self))
        .with(paging: try req.query.decode(Search.Input.Paging.self))
        .build()
    return try Search.Output(rawOutput: await req.client.make(request: request))
}

// In the APIClient (ArchivePulseAPIClient)
func search(metadata: Search.Input.Metadata, filter: Search.Input.Filter, paging: Search.Input.Paging) async throws -> Search.Output {
    let request = SearchRequestBuilder(metadata: metadata)
        .with(filter: filter)
        .with(paging: paging)
        .build()
    return try Search.Output(rawOutput: decoder.decode(Search.RawOutput.self, from: await transport.send(request).body))
}
```

Same builder, same models, same decoding. Fix a quirk in the DSL once and both sides pick it up.

## Android, without leaving Swift

## And then the browser

## Where it stands today

In November 2026 I flipped the flag. By then the app ran on three platforms, and every one of them was repeating the same workarounds for the Internet Archive's quirks. So the server became a proper proxy: trusted collections only, responses cached on a CDN for a day, CORS so the browser could use it too. iOS, Android and the web now all go through it, and a broken decoding is fixed in one place without shipping anything.

## What's coming in this series

