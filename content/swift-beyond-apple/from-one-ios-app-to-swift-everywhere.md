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

July 2026. At work, we started exploring Kotlin Multiplatform for sharing code with iOS. I couldn't hold my curiosity and started researching both KMP and Swift on Android. I must say this opened up a ton of learning: a deeper understanding of Swift, Kotlin and the JVM.

Fun fact: generics on the JVM exist only at compile time and are erased, while Swift keeps them at runtime and looks conformances up through witness tables. (KMP vs Swift on Android goes beyond this post.)

Coming back to ArchivePulse, the tool that makes it possible is [Skip](https://skip.tools). It compiles your Swift natively for Android and generates a Kotlin bridge, so Kotlin code can call your Swift types as if they were its own. It can also transpile Swift to Kotlin.

The API package was the easy part. It already built for iOS and Linux, so Android was literally a few lines: a handful of `#if canImport(FoundationNetworking)` guards, and it compiled. Next comes the feature logic.

It went feature by feature. Search first: ten days from the first commit to a Swift store answering a tap on an Android phone. Then the design system. Then Interests. By the second week of August the whole app was running on Android, with the flows and navigation. Item detail and the player followed in the autumn, as they were built.

One decision I made early: the screens are pure Jetpack Compose, written by hand. Not generated from SwiftUI. The logic is Swift, shared with iOS; the UI is written twice, once per platform. It helped that by then I was leaning on agentic coding for the Compose side. The Swift had been mostly hand-built and personally reviewed up to that point, and Compose was where I let the agent do most of the typing.

It was not all smooth. Two things worth mentioning:

1. **Compose previews were broken.** Compose Previews were backed by SwiftCode and there is no way to start a Swift runtime inside a preview. Just like SwiftUI, Previews in Android Studio were a black box to me, and to many. My first solution was to duplicate the UI models in Kotlin, which isn't the worst, but not something I could settle for. After a day or two, the final solution I could settle for, was another level of modularization: the models in Skip's `transpiled` mode, so a preview can build them as plain Kotlin, and the rest of the business logic in `native` mode.
2. **The Gradle setup.** Real work Android projects are structurred into small gradle modules, similar to modern SPM pacakges. However, Skip generates a Gradle project per Swift package or whole Application, but a build can only include one of them. So I needed an aggregator package, and the hand-written Compose modules sit beside it. Getting that right took a few evenings.

Neither was a deal breaker for ArchivePulse. But the point was never another todo app; it was making Android development feel as close to native as possible.

To close the Android part, this is what a feature package looks like today:

{{< screens src="images/android/feature-package-layout.png" width="594" alt="The InterestsFeature package in Xcode: a droid folder and four source targets: InterestsFeature, InterestsFeatureDomain, InterestsFeatureUI and InterestsFeatureViewDataModels" caption="One feature package: four Swift targets, plus a droid folder for the hand-written Compose side." >}}

Every feature follows the same shape. In pseudo `Package.swift`:

```swift
targets: [
    // The feature's public face, what the app imports.
    .target(name: "InterestsFeature", dependencies: ["InterestsFeatureUI"]),

    // SwiftUI views, driving the Domain store. iOS only, never sees Android.
    .target(name: "InterestsFeatureUI", dependencies: ["InterestsFeatureDomain"]),

    // State, actions, reducer, repositories. Skip mode: native.
    // Compiled Swift on Android, bridged so Kotlin can drive the store.
    .target(name: "InterestsFeatureDomain", dependencies: ["InterestsFeatureViewDataModels", "ArchivePulseAPIClient"]),

    // The plain data the views render. Skip mode: transpiled.
    // Becomes real Kotlin, so a Compose preview can construct it without a Swift runtime.
    .target(name: "InterestsFeatureViewDataModels"),
]
```

The Skip mode isn't set in `Package.swift`. Each Skip target carries a `Skip/skip.yml`, and these two are the whole trick:

```yaml
# Sources/InterestsFeatureDomain/Skip/skip.yml
skip:
  mode: 'native'
  bridging:
    enabled: true
    options: 'kotlincompat'
```

```yaml
# Sources/InterestsFeatureViewDataModels/Skip/skip.yml
skip:
  mode: 'transpiled'
  package: 'interests.feature.viewdata'
  bridging:
    enabled: true
```

And beside `Sources`, the `droid` folder holds the Android half: a `ui` module with the Compose screens, which talk to the bridged Domain store, and an `app` module that hosts the feature on its own for development. iOS gets `InterestsFeatureUI`, Android gets `droid/ui`, and both sit on the same Domain.

## And then the browser

## Where it stands today

In November 2026 I flipped the flag. By then the app ran on three platforms, and every one of them was repeating the same workarounds for the Internet Archive's quirks. So the server became a proper proxy: trusted collections only, responses cached on a CDN for a day, CORS so the browser could use it too. iOS, Android and the web now all go through it, and a broken decoding is fixed in one place without shipping anything.

## What's coming in this series

