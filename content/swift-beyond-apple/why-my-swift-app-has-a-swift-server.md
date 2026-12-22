---
title: "Why my Swift app has a Swift server"
date: 2026-12-20
draft: true
kind: "Decision"
description: "Why ArchivePulse talks to archive.org through a Vapor server of its own, and how one Swift package serves both the server and the apps without Vapor ever entering an app build."
versions: "Swift 6.4, Vapor 4.121, swift-vercel-runtime 0.6.1"
tags: ["Swift", "ServerSideSwift", "Vapor", "SwiftPM", "CodeSharing", "iOS", "Android", "CrossPlatform"]
keywords: ["server-side Swift Vapor", "share Swift code between server and app", "Swift package server and iOS app", "SwiftPM per-product build graph", "Vapor proxy for a third-party API", "Swift backend for iOS app"]
---

ArchivePulse is a pet project of mine: an app for the Internet Archive's audio and video. You pick your interests, get a Discover feed, and can search, like and play things. It started on iOS in 2024 and now also runs on Android and in the browser, from one Swift codebase.

In the beginning the app talked to archive.org directly. Every request was built in the app, and every response decoded in the app. The Internet Archive's search API isn't documented in much detail, so I mostly learned its shape by getting it wrong. One response the decoder didn't expect, and a whole list fell over into an error page. A fix meant building and shipping a new version of the app. Once the app is on the stores, that also means a review, and waiting for everyone to update.

By the end of 2024 I wanted something between the app and archive.org that I could fix without shipping a new app.

## The choice

I knew I needed my own server, one that hides the Internet Archive behind an API I design. The question was what to build it with: Spring Boot or Swift on the server.

Spring Boot was the safe option. However, what made me consider ServerSideSwift were the claims I kept reading about it: a fraction of the memory and CPU of a JVM service, fast startup, no garbage collector pausing requests, and Swift concurrency's async/await and actors for handling many requests at once. A few months later Apple wrote about [moving its Password Monitoring service from Java to Swift](https://swift.org/blog/swift-at-apple-migrating-the-password-monitoring-service-from-java/), and said the efficiency gains freed up about 50% of its capacity. Ofcourse there are not so promising stories like [IBM pulling out from SwiftServer Development](https://forums.swift.org/t/december-12th-2019/31735)

Neverthless, I decided to try ServerSide Swift, purely for exploration and learning. I wanted to see what Swift on the server could actually do, beyond the claims, and how it compares with Spring when I apply the same API design skills to both. Sharing code with the app was a bonus at the time. It ended up mattering more than I expected, but that came later.

## What the server does

In short, three things: The first one is why I started. The other two came later, when I needed them.

- It talks to archive.org for the apps, and gives them a clean domain model I designed instead of archive.org's raw responses.
- It caches those responses, and the cache is shared between all users.
- It decides which content the apps are allowed to show.

### A clean domain model on top of archive.org

The Internet Archive's search API is old, flexible and full of surprises. `Output` is the clean domain model I designed, and the only thing the apps ever see:

{{< remap label="archive.org's search response is decoded on the server into Output, with items and paging"
    from="archive.org's response" from-sub="decoded by `RawOutput`"
    to="`Output`" to-sub="what the apps get"
    flag="decoded on the server"
    foot="There is no next page in archive.org's response. `nextPage` is worked out from `start`, `rows` and `numFound`." >}}
responseHeader
  params
    start *
    rows *
response
  numFound *
  docs[]
=>
items
paging
  nextPage *
  totalItemsCount
{{< /remap >}}

`RawOutput` does that work:

```swift
self.items = try response.decode([Item].self, forKey: .docs)
let total = try response.decode(Int.self, forKey: .numFound)
let start = try params.decode(Int.self, forKey: .start)
let rows = try params.decode(Int.self, forKey: .rows)

if (start + rows) <= total, rows > 0 {
    self.paging = .init(nextPage: (start / rows) + 2, totalItemsCount: total)
} else {
    self.paging = nil
}
```

With the apps going through the server, only the server decodes `RawOutput`.

This is where having my own model helps. Every time archive.org surprises me, the fix stays behind `RawOutput`, and `Output` doesn't change. A few of the surprises so far:

| Field | What archive.org sends | What the app gets |
|---|---|---|
| `title`, `creator`, `description` | a string, or an array of strings | one title, a list of creators, one description |
| File fields | usually a string, sometimes a bare number or a boolean | always a string |
| A track's `length` | seconds (`"39.8"`) or clock time (`"1:02:03"`) | seconds, as a number |
| All-digit collection identifiers | a JSON number, not a string | a string |

The last one broke the whole collection search:

```swift
// The facet backend emits all-digit collection identifiers as JSON numbers.
let id = try (try? bucket.decode(String.self, forKey: .key))
    ?? String(bucket.decode(Int.self, forKey: .key))
```

Each of these were a few lines in the decoding. Now a fix like that is a server deploy, and app has it as soon as the deploy is done: no new app build, and once the apps are on the stores, no review and no waiting for everyone to update.

### Caching, from each device to everyone

The cache moved twice before it ended up on the server.

{{< steps label="Caching in three steps: the Discover feed on one device, the app's own HTTP cache per device, then a shared CDN cache for every user" >}}
Discover feed saved locally | in the app's local database | one device
The app's own HTTP cache | memory in front of a file on disk; searches 1 h, item details 24 h; capped at 20 MB | one cache per device
Shared cache at the CDN | in front of the server, kept for a day | every user shares it
{{< /steps >}}

For the last step, a small middleware marks every successful `GET` as cacheable for a day at the CDN in front of the server. The first person to search waits for archive.org, and everyone after them gets the CDN's copy.

```swift
struct CDNCacheMiddleware: AsyncMiddleware {
    func respond(
        to request: Request,
        chainingTo next: any AsyncResponder
    ) async throws -> Response {
        let response = try await next.respond(to: request)
        guard request.method == .GET, response.status == .ok else { return response }
        let maxAge = 24 * 60 * 60
        response.headers.replaceOrAdd(
            name: .cacheControl,
            value: "public, s-maxage=\(maxAge), stale-while-revalidate=\(maxAge)"
        )
        return response
    }
}
```

To get more hits out of it, the search text is normalized before it becomes a query, so "Grateful Dead" and " grateful  dead" share one cache entry. The device cache is still there, and now keeps things for a day too.

Fewer calls also matter for another reason: archive.org is a non-profit, and I'd rather not hammer it.

### Content rules

The Internet Archive is huge, and much of it is uploaded by users. Not all of it is something I can put in an app. Some of it is copyrighted, some is only available through archive.org's lending library, and some of it would not get past App Store or Play Store review. Both stores also expect apps that show user-generated content to filter it and let people report it.

The rules changed twice. After a bit more brainstorming, I stopped hiding content after fetching it. Now I ask only for content I know is fine to share.

{{< steps label="Content rules in three steps: the search filters out access-restricted items, then filtering in the app, then only trusted collections, applied on the server" >}}
Skip access-restricted items | archive.org's lending library stays out of search | in the search
Filtering in the app | static blocklist, hide, Report, rights on every item | on the device
Trusted collections only | in every query; reporting goes to archive.org | on the server
{{< /steps >}}

```swift
enum ContentRules {
    static let trustedCollections = ["librivoxaudio", "etree", "prelinger", "netlabels"]
}
```

And most importantly, with the apps going through the server, these rules are applied on the server. If I need to add a collection or block an item, I change it there and every app follows, without a new app build.

## Vapor, coming from Spring

I went with [Vapor](https://vapor.codes), the best-known Swift server framework. What surprised me was how little there is to it. This is the whole search endpoint:

```swift
struct ItemsSearchController: RouteCollection {
    func boot(routes: any RoutesBuilder) throws {
        routes.grouped("search").get(use: search)
    }

    func search(req: Request) async throws -> Search.Output {
        let metadata = try req.query.decode(Search.Input.Metadata.self)
        let filter = try req.query.decode(Search.Input.Filter.self)
        let paging = try req.query.decode(Search.Input.Paging.self)
        let searchRequest = SearchRequestBuilder(metadata: metadata)
            .with(filter: filter)
            .with(paging: paging)
            .build()

        let rawOutput = try await req.client.make(request: searchRequest)
        return try Search.Output(rawOutput: rawOutput)
    }
}

extension Search.Output: Content {}
```

The query decodes into the same input types the app uses, and conforming `Search.Output` to `Content` is all Vapor needs to send it back as JSON.

[Hummingbird](https://hummingbird.codes) is the other option: a smaller core built on structured concurrency, with extras in separate packages. Vapor has more in the box, which felt closer to Spring.

I'm excited about [Vapor 5](https://blog.vapor.codes/posts/whats-new-in-vapor-5-beta/), now in beta. Its macros, like `@GET("users", UUID.self)` on a function, will feel familiar to anyone who has written `@GetMapping` in Spring.

Swift on the server is still behind Spring in community and functionality, but the gap is closing. There is a [Kafka client](https://github.com/swift-server/swift-kafka-client), OpenTelemetry through [swift-otel](https://github.com/swift-otel/swift-otel), and [swift-serialization](https://github.com/swiftlang/swift-serialization), a new alternative to `Codable`.

## One package, two homes

This part I didn't plan. In December 2024 the models and the query logic lived inside the server. In May 2025 I wanted the iOS app to use the same models, so I pulled them out into their own target. In October 2025 the client the apps use got its own target too. So today one package has three products:

- **`InternetArchiveDSL`**: the models, query clauses, request builders and content rules. No dependencies at all.
- **`ArchivePulseServer`**: the Vapor server, with its routes and middleware.
- **`ArchivePulseAPIClient`**: what the apps use. It builds requests with the DSL and sends them.

{{< package label="The app uses ArchivePulseAPIClient, which reaches archive.org directly or through ArchivePulseServer depending on a flag; the client and the server both build on InternetArchiveDSL, all in one Swift package" name="ArchivePulseAPI, one Swift package" app="App" client="ArchivePulseAPIClient" client-sub="library" server="ArchivePulseServer" server-sub="Vapor executable" dsl="InternetArchiveDSL" dsl-sub="models · query clauses · request builders" remote="archive.org" direct="flag: direct" proxy="flag: proxy" >}}

The nice part is that the server and the apps don't just share code, they share types. The server returns `Search.Output`, and the app decodes the very same `Search.Output`. The server and the latest apps can't drift apart by accident, because both build against the same definition.

That doesn't make the API contract go away, though. Once the apps are on the stores, people will be on older versions, each decoding the `Output` from the day it was built. So `Output` can only change in ways older apps still decode. Adding a field is fine, since an old app ignores keys it doesn't know. Renaming a field, removing one or changing its type would break them.

And that's true in any language. Sharing models between a server and its clients is an engineering discipline of its own, with contract tests, versioning, and backward and forward compatibility. Sharing a Swift type makes the code easier to keep in sync. It doesn't take any of that work away, and that work is out of scope for this post.

### Vapor never reaches the app

One thing I wasn't sure about: if the app depends on a package with a Vapor server in it, does the app end up building Vapor?

It doesn't. SwiftPM only builds the products you ask for and what they depend on. The app asks for one product:

```swift
.product(name: "ArchivePulseAPIClient", package: "ArchivePulseAPI")
```

The server is a sibling of that product, so Vapor, NIO and the OpenTelemetry packages never come near the app. I checked by building only the client target. From the package, only `InternetArchiveDSL` and `ArchivePulseAPIClient` compiled, and not a single Vapor or NIO module.

| Who builds | What gets compiled from the package |
|---|---|
| iOS and Android apps | `InternetArchiveDSL`, `ArchivePulseAPIClient` |
| Server deploy | `InternetArchiveDSL`, `ArchivePulseServer`, plus Vapor, NIO and OTel |

So one `Package.swift` doesn't mean one build, and that's why keeping everything in one package is so easy.

### Direct or proxy: an experiment

Going through the proxy started as an experiment. For most of the server's life, the apps didn't use it at all. They used the same package to talk to archive.org directly: the same request builders, the same `RawOutput` to `Output` decoding, the same content rules. The server did exactly the same work, just on the other side of an HTTP call.

That made trying the proxy cheap. The client got two implementations behind one protocol, one that talks to archive.org and one that talks to my server, and a flag picks between them. That's the `direct` and `proxy` split in the package diagram above.

Both return the same `Output`, so nothing in the app above the client knows or cares which one answered. I added the switch in November 2026, as an emergency fallback that stayed on direct. Within a day I flipped it for iOS, Android and the web, and all three have stayed on the proxy since.

If the experiment ever stops making sense, going back is one flag. The apps would still build the same queries, apply the same content rules and decode the same models.

## Takeaway

I started this server to learn Swift on the server, and I got more out of it than I expected. The server and the apps share one package and the same types. A fix in how archive.org is decoded is a server deploy. And switching the apps between archive.org and my server is one flag.

It isn't all there yet. Compared with Spring, there are fewer libraries and fewer answers when you get stuck. Most backend engineers don't know Swift, so a team would find it harder to hire for. The tooling on Linux still isn't as smooth as on a Mac. And even running the client's tests builds the whole Vapor server. For a side project like mine that was fine, and the gap keeps closing.
