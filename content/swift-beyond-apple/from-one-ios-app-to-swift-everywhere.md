---
title: "Swift beyond Apple: The journey so far"
date: 2026-12-12
draft: false
kind: "Journey"
description: "One app, started as iOS-only, now runs its Swift on a server, on Android and in the browser. Here is how it got there."
versions: ""
images: ["/swift-beyond-apple/images/archivepulse/hero-three-platforms.png"]
tags: ["Swift", "SwiftOnAndroid", "Skip", "SwiftWasm", "WebAssembly", "ServerSideSwift", "Vapor", "SwiftUI", "JetpackCompose", "CrossPlatform", "iOS", "Android"]
keywords: ["Swift on Android", "Swift WebAssembly", "Skip Swift Android", "server-side Swift Vapor", "cross-platform Swift", "Swift beyond Apple", "share Swift code iOS Android web", "SwiftWasm", "Jetpack Compose Swift"]
---

What started as an iOS side project in 2024 ended up somewhere I hadn't planned: one Swift codebase behind an iOS app, a native Android app, a web app, and the server all three talk to.

I didn't set out to prove that Swift runs everywhere. I was curious how far I could take a language I'd spent most of my career using for Apple platforms, and the project kept answering. This post is the whole journey in one piece. The details, the decisions and the war stories come in the posts that follow.

## Meet ArchivePulse

ArchivePulse is the app in question, a relatively complex one that I've been working on, on and off, since 2024. I started it with two intentions: a playground to explore Apple platforms beyond iOS, and a near-real-world app to evaluate new technologies and frameworks.

Oftentimes a todo app is just boring, and not complex enough to compare things like TCA, or Swift Observation vs ObservableObject.

Thus ArchivePulse (previously iShowCase) was born. It's a mobile client for the [Internet Archive](https://archive.org)'s audio and video content. A simple onboarding lets you choose your interests, and those shape your discover feed. You can search, like items and play them, and a local database caches the feed and keeps your favorites.

{{< screens src="images/archivepulse/hero-three-platforms.png" width="1600" alt="ArchivePulse's Discover feed on an iPhone, in a desktop browser and on an Android phone, side by side" caption="ArchivePulse today: the same Discover feed on iPhone, in the browser and on Android." >}}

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

In December 2024 I started a [Vapor](https://vapor.codes) app in front of the Internet Archive API, mapping its query language into something the app could call, running in Docker from the first week. Honestly, I was surprised how little there was to learn. Routes, controllers, middleware, a client to call upstream: if you've done Spring Boot, the shape is familiar. And the rest was just Swift. `Codable` models, `async`/`await`, the same types I'd write in the app. Thanks to the app already being modularized, for the most part it was moving code into a different package and updating imports. The whole thing was up and answering search queries the same weekend.

From day one, the app and the server shared the same models and query logic. So the app could talk to the Internet Archive directly, or go through the server, by flipping a flag. For a long time the flag stayed on direct, and the server sat there as a fallback.

It used to run as a Docker image on Render. Recently I moved it to Vercel, which can now run Swift. But that's a story for another post.

### One package, two homes

Everything that knows how to talk to the Internet Archive lives in one Swift package with three products:

{{< package label="The app uses ArchivePulseAPIClient, which reaches archive.org directly or through ArchivePulseServer depending on a flag; the client and the server both build on InternetArchiveDSL, all in one Swift package" name="ArchivePulseAPI, one Swift package" app="App" client="ArchivePulseAPIClient" client-sub="library" server="ArchivePulseServer" server-sub="Vapor executable" dsl="InternetArchiveDSL" dsl-sub="models · query clauses · request builders" remote="archive.org" direct="flag: direct" proxy="flag: proxy" >}}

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

On top of that sit request builders. And here is the payoff: the server's route and the app's client use the same builder, and the request-building lines are identical. Only the input decoding and the transport differ.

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

July 2026. At work, we started exploring Kotlin Multiplatform for sharing code with iOS. I couldn't hold my curiosity and started researching both KMP and Swift on Android. I must say this opened up a lot of learning: a deeper understanding of Swift, Kotlin and the JVM.

Fun fact: on the JVM, generic type parameters are erased at compile time, so a `List<String>` is just a `List` at runtime. Swift keeps generic metadata at runtime and resolves protocol conformances through witness tables. Different answers to the same problem, with real consequences for how the two sides can talk. (KMP vs Swift on Android goes beyond this post.)

Coming back to ArchivePulse, the tool that makes it possible is [Skip](https://skip.tools). It has two modes, and the difference matters for the rest of this section:

- **Native:** your Swift is compiled for Android as it is, and Skip generates a Kotlin bridge, so Kotlin code can call your Swift types as if they were its own.
- **Transpiled:** your Swift is translated into Kotlin source, which then builds like any other Kotlin.

The API package was the easy part. It already built for iOS and Linux, so Android was literally a few lines: a handful of `#if canImport(FoundationNetworking)` guards, and it compiled. Next comes the feature logic.

{{< screens src="images/archivepulse/android-discover.png, images/archivepulse/android-detail.png, images/archivepulse/android-player.png" alt="ArchivePulse on Android: the Discover feed, an item's detail page and the player, in Jetpack Compose" caption="ArchivePulse on Android: Discover, item detail and the player. Compose on the outside, Swift underneath." >}}

It went feature by feature. Search first: ten days from the first commit to a Swift store answering a tap on an Android phone. Then the design system. Then Interests. By the second week of August the whole app was running on Android, with the flows and navigation. Item detail and the player followed in the autumn, as they were built.

One decision I made early: the screens are pure Jetpack Compose, written by hand. Not generated from SwiftUI. The logic is Swift, shared with iOS; the UI is written twice, once per platform. So this is not a write-once-run-anywhere UI story. The whole point was to run the actual shared logic on Android, and keep the Android screens honest. It helped that by then I was leaning on agentic coding for the Compose side. The Swift had been mostly hand-built and personally reviewed up to that point, and Compose was where I let the agent do most of the typing.

It was not all smooth. Two things worth mentioning:

1. **Compose previews were broken.** The Compose screens were backed by Swift code, and there is no way to start a Swift runtime inside a preview. Just like SwiftUI previews, Android Studio previews were a black box to me, and to many. My first solution was to duplicate the UI models in Kotlin, which isn't the worst, but not something I could settle for. After a day or two, the solution I could settle for was another level of modularization. The view data models, the plain structs the screens render, go in Skip's `transpiled` mode, so a preview can build them as ordinary Kotlin. The domain stays in `native` mode, because I wanted Android to run the real shared logic, not a Kotlin copy of it that I'd have to keep in sync. That split is the single most useful decision in the Android port, and the rest of the package layout follows from it.
2. **The Gradle setup.** Real-world Android projects are structured into small Gradle modules, much like modern SPM packages. Skip, however, generates one Gradle project per Swift package, or for the whole application, and a build can only include one of them. So I needed an aggregator package, with the hand-written Compose modules sitting beside it. Getting that right took a few evenings.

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

September 2026. iOS and Android were sharing one Swift domain, so I asked myself: why not the browser? Swift compiles to WebAssembly, so in theory the same stores could run in a tab. I had to find out.

The port went surprisingly fast. Search first, then Interests, then the flows. Three days in, I had a single `App.wasm` with the whole domain inside. For the UI I kept the same rule as Android: hand-written for the platform, this time in React, with a thin bridge that exposes the Swift stores to JavaScript. So the screens are web code, and everything underneath is the same Swift that runs on the phone.

{{< screens src="images/archivepulse/web-discover.png, images/archivepulse/web-detail.png" width="700" alt="ArchivePulse in a desktop browser: the Discover feed and an item's detail page" caption="The web app: Discover and item detail, rendered by React on top of the same Swift stores." >}}

It felt too good to be true, and it was. Web via Wasm felt like the boss stage.

**No `URLSession`.** For almost two years the request builder had returned a `URLRequest`. The Swift wasm SDK I used ships `FoundationEssentials` but not `FoundationNetworking`, so in that build there is no `URLRequest` and no `URLSession`. That's a property of the toolchain and the WASI target, not of WebAssembly itself, but it was my reality.

The fix: the API package's builder now returns a plain `ArchiveHTTPRequest` struct with a URL, method, headers and body, and a small `HTTPTransport` protocol sends it: `URLSession` on Apple and Android, the browser's `fetch` on the web.

```swift
public protocol HTTPTransport: Sendable {
    func send(_ request: ArchiveHTTPRequest) async throws -> HTTPResponse
}
```

**The binary was 60 MB.** This is the one I learned the most from, so let me walk through it the way it happened.

The first `App.wasm` weighed 60 MB. For a domain layer with no UI in it, that made no sense. After days of digging, the culprit turned out to be ICU, the Unicode library Foundation relies on for anything locale-aware: calendars, date and number formatting, text comparison. On the web it ships as a 40 MB data archive, baked into the binary.

That puzzled me: nothing in the domain does locale work. The real lesson came next. In the wasm SDK I used, Foundation is split in two. `FoundationEssentials` is the lean core (`URL`, `Date`, `Data`, `JSONDecoder`) and needs no ICU. Anything that reaches past it into the full `Foundation` drags ICU along, and some of those reaches look completely harmless. These are the ones I found in my build, with that SDK:

- `CGFloat` in the design tokens. It isn't part of `FoundationEssentials` there, so a module of spacing values pulled in the whole of Foundation.
- `CharacterSet`, used to trim whitespace in the search store. Replaced with the stdlib.
- `.formatted()` for relative dates in the feed. Now injected: Foundation on Apple and Android, `Intl.RelativeTimeFormat` on the web.
- The `Bundle.module` accessor that SwiftPM generates for a target with resources. The generated code imports Foundation's `Bundle`, and in this SDK that brings CoreFoundation and ICU with it. In my build it came from a resources-carrying design tokens target, and from a build plugin that was still running on the wasm build. This one was the biggest, and the hardest to see.

{{< funnel label="CGFloat, CharacterSet, .formatted() and Bundle.module each pull in the full Foundation module, which brings 40 MB of ICU data; FoundationEssentials stands apart and does not" into="Foundation" into-sub="the full module" cost="ICU data" cost-sub="40 MB" apart="FoundationEssentials" apart-sub="URL · Date · Data · JSONDecoder" >}}
CGFloat | design tokens
CharacterSet | trimming whitespace
.formatted() | relative dates
Bundle.module | any target with resources
{{< /funnel >}}

Each fix on its own was small: swap a type, inject a formatter, keep resource-carrying targets out of the wasm build. Together they brought `App.wasm` from 60 MB down to 19 MB. And to make sure it stays that way, CI now greps the binary for `icudt` and fails if it finds it.

**Then I wondered: what about Android?** I checked the release APK. 434 MB. That was a universal build, all three ABIs, with debug symbols still in every `.so`. With the Wasm hunt still fresh, I went looking for ICU there too, and found it: 44 MB of it. But here the same trick doesn't work. WebAssembly links statically, so whatever isn't used drops out. Android loads shared libraries whole, and Skip's own runtime needs Foundation, so ICU is an unavoidable fixed cost there. What I did take over from the Wasm work was the approach: measure what's actually in the binary instead of guessing. That turned up the real wins: R8, shipping one ABI instead of three, and stripping debug symbols from every `.so`. The APK went from 434 MB to 98.6 MB: still a release build, now arm64 only, minified and stripped.

## Where it stands today

Two years in, this is the picture. One app, four places it runs, and one Swift domain underneath all of them:

| | Shared Swift | Written for the platform |
|---|---|---|
| **iOS** | Domain, API client, playback orchestration | SwiftUI, AVPlayer |
| **Android** | Domain, API client, playback orchestration, compiled natively through Skip | Jetpack Compose, ExoPlayer |
| **Web** | Domain, API client, playback orchestration, as `App.wasm` | React, an `<audio>` element |
| **Server** | The same API package | Vapor routes and middleware |

To be precise about where the line sits, because it's easy to read this as another write-once-run-everywhere UI story, and it isn't.

Shared, in Swift:

- The domain models and business logic.
- The stores, reducers and state.
- The repositories and caching.
- The networking abstractions and query builders.
- Playback state, the queue and its orchestration. Not the player itself.

Written for each platform:

- The UI: SwiftUI, Jetpack Compose, React.
- The HTTP transport underneath the shared client: `URLSession` on Apple and Android, `fetch` on the web.
- The media players (AVPlayer, ExoPlayer, an `<audio>` element) and the platform hooks around them: lock screen, notifications, the browser's media session.
- Navigation, lifecycle and presentation.

Since November, all three apps also talk to the Swift server, so a quirk in the Internet Archive's API is fixed in one place.

I must say, when I started the showcase app in 2024, I had no intention of taking Swift to Android or the browser. The project took its own course, shaped by what I was learning day to day, sometimes for work, sometimes out of curiosity.

Looking back, the interesting part wasn't getting Swift to compile for another platform. Skip and the wasm toolchain did that for me. It was finding out how much of an app can stay genuinely platform-independent without the native experience paying for it. The UI is still native on each platform. The engineering underneath doesn't have to be.

{{< screens src="images/archivepulse/duo-discovery.png" width="1200" alt="ArchivePulse's Discover feed on a foldable Android phone opened flat, with the mini player docked at the bottom" caption="A bonus I didn't plan for: the same Android build, unfolded." >}}

## What's coming in this series

This post is the high-level journey. The next ones are the deep dives, one topic at a time, each a few minutes' read:

- Why I put a Swift server in front of someone else's API
- One Swift package shared by the server, the app, Android and the browser
- [Skip, in depth: native mode, transpiled mode, and how the two fix Compose previews]({{< relref "compose-previews-with-a-swift-domain.md" >}})
- Hunting ICU: how `App.wasm` went from 60 MB to 19 MB, and what did and didn't carry over to the APK

Each one gets linked here as it goes out, so this page doubles as the series index. The feed is [RSS](/index.xml), and I'll post each one wherever I happen to be sharing.

