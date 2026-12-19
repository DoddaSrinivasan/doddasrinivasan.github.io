---
title: "Swift broke my Compose previews"
date: 2026-12-18
draft: false
kind: "War story"
description: "A Compose screen backed by native Swift can't render in an Android Studio preview. Here is why, and the split between Skip's native and transpiled modes that brought the previews back."
versions: "Skip 1.9.11, Swift 6.4, Xcode 27.1, Kotlin 2.3.0, AGP 9.2.0"
tags: ["Swift", "SwiftOnAndroid", "Skip", "JetpackCompose", "ComposePreview", "Kotlin", "Android", "CrossPlatform"]
keywords: ["Compose preview UnsatisfiedLinkError", "Skip native mode Compose preview", "Skip transpiled mode", "Swift on Android Jetpack Compose", "Skip Fuse Compose preview", "share Swift logic with Android"]
---

In the [first post]({{< relref "from-one-ios-app-to-swift-everywhere.md" >}}) I made one single most useful decision in the Swift on Android setup. This post is that decision, in detail.

The setup: ArchivePulse's Android screens are hand-written Jetpack Compose, sitting on a Swift domain that Skip compiles natively. The app ran fine on the emulator, until I opened the preview pane in Android Studio, and boom: preview pane failed with `java.lang.UnsatisfiedLinkError`.

My first thought was a setup problem. A missing dependency, a wrong Gradle wire, something I could fix in a build file. The app worked on a device, so the Swift had to be there somewhere.

It wasn't.

This is what creating the Search store outside a device gives you:

```text
java.lang.UnsatisfiedLinkError: 'long search.feature.domain.SearchFeatureStore.Swift_constructor_1()'
	at search.feature.domain.SearchFeatureStore.Swift_constructor_1(Native Method)
	at search.feature.domain.SearchFeatureStore.<init>(SearchFeatureStore.kt:41)
```

## My Android and Skip setup

Before the suspects, a quick look at how the Android side is put together. I'll use Search for the rest of this post, since it was the first feature I ported.

Search is one Swift package. At that point it had three Swift targets, and a `droid` folder beside `Sources` with two Android modules:

- **`SearchFeatureDomain`**: state, actions, reducer, repository, and the models the screen renders. This is the part Android shares with iOS.
- **`SearchFeatureUI`**: the SwiftUI views. iOS only.
- **`SearchFeature`**: the public face the iOS app imports.
- **`droid/ui`**: the Compose screens, written by hand. A normal Gradle module, `:search-ui`.
- **`droid/app`**: a tiny Android app that hosts Search on its own, for development.

{{< screens src="images/android/android-studio-modules.png" width="345" alt="The Android Studio project pane for ArchivePulse: the skip build at the top, then the hand-written modules, among them search-ui and search-demo" caption="The project in Android Studio: `skip` is the Gradle build Skip generates, and `search-ui` and `search-demo` are the two hand-written modules." >}}

The Domain target carries one small file that tells Skip what to do with it:

```yaml
# Sources/SearchFeatureDomain/Skip/skip.yml
skip:
  mode: 'native'
  bridging:
    enabled: true
    options: 'kotlincompat'
```

Native mode means the Swift is compiled for Android as it is. Bridging means Skip also generates Kotlin classes for it, so Kotlin can call the Swift types as if they were its own. Skip puts all of that into a Gradle project it generates, and my root `settings.gradle.kts` pulls that project in with `includeBuild`.

From there, the Compose module asks for the Swift like any other dependency:

```kotlin
// droid/ui/build.gradle.kts
api("android.bridge:SearchFeatureDomain")
```

That's the whole setup. Compose on top, Swift underneath, one Gradle line in between.

### What was really going on

Skip's native mode compiles your Swift into a `.so` and generates a Kotlin class beside it. I went and read one. This is the generated Kotlin for the Search store as it is today, trimmed:

```kotlin
class SearchFeatureStore: SearchFeatureStoreProtocol, skip.bridge.SwiftPeerBridged {
    override val state: SearchModels.State
        get() = Swift_state(Swift_peer)
    private external fun Swift_state(Swift_peer: skip.bridge.SwiftObjectPointer): SearchModels.State

    constructor() {
        Swift_peer = Swift_constructor_1()
    }
    private external fun Swift_constructor_1(): skip.bridge.SwiftObjectPointer
}
```

Every member is an `external fun`. The Kotlin class is only a doorway: the constructor, every property read, every call goes through JNI into the Swift library.

And it was not only the store. The models the screen renders lived in the same native target, so they were doorways too. A search result group's title looked like this:

```kotlin
val title: String get() = Swift_title(Swift_peer)
private external fun Swift_title(Swift_peer: skip.bridge.SwiftObjectPointer): String
```

Now the preview. Android Studio renders previews in a JVM on your Mac, not on a device. The Swift library is built for Android, so it is simply not there. Creating the store fails. Reading one title fails. Thus the `UnsatisfiedLinkError`.

Fun fact: the same goes for sample data. In Swift I had a `loading` list, the placeholder rows you see while a search is running. It would have been perfect to show in a preview. But it lives in Swift, so the preview can't read it either.

## The first quick fix

I wrote the models again, in Kotlin. Plain Kotlin classes that a preview can create, and a small function that copies the Swift-backed values into them:

```kotlin
data class SearchResultGroup(
    val id: String,
    val title: String,
    val carousel: ArchiveItemCarouselViewData,
)

sealed interface SearchViewState {
    data object Recent : SearchViewState
    data object Empty : SearchViewState
    data object Error : SearchViewState
    data class Results(
        val groups: List<SearchResultGroup>,
        val isLoading: Boolean,
    ) : SearchViewState
}

// Crosses into Swift: three reads per group.
internal fun SearchResultGroupViewData.asGroup(): SearchResultGroup =
    SearchResultGroup(id = id, title = title, carousel = itemsGroupViewData)
```

Only the top-level screen touched the Swift types. Everything below it took `SearchViewState`, and the previews came back.

But now every model existed twice, once in Swift and once in Kotlin, with a copy step in between that the iOS build never sees. Change a field in Swift, forget the Kotlin one, and nothing complains. I had picked Swift on Android precisely to stop maintaining a second copy of things.

## A better solution

After a bit of digging, I realized Skip offers a second mode: transpiled. Instead of compiling your Swift, Skip translates it into Kotlin source, which then builds like any other Kotlin. A quick minimal setup proved the theory and previews worked.

So I split the Domain target in two:

- **`SearchFeatureDomain`** stays `native`. Reducer, repository, the store: the real shared logic, compiled Swift.
- **`SearchFeatureViewDataModels`** is new, and `transpiled`. The state, the actions, and the plain structs the screen renders.

```yaml
# Sources/SearchFeatureViewDataModels/Skip/skip.yml
skip:
  mode: 'transpiled'
  package: 'search.feature.viewdata'
  bridging:
    enabled: true
```

Here is the search result group in Swift, trimmed:

```swift
public struct SearchResultGroupViewData: Identifiable, Equatable, Hashable, Sendable {
    public let id: String
    public let title: String
    ...
}
```

And this is what Skip makes of it, trimmed:

```kotlin
class SearchResultGroupViewData: Identifiable<String>, skip.lib.SwiftProjecting {
    override val id: String
    val title: String
    ...

    constructor(id: String, title: String, ...) {
        this.id = id
        this.title = title
        ...
    }
}
```

Plain Kotlin. A real constructor, plain `val`s, no JNI on any of them. Compare `title` here with the one above. A preview can build this like any other class, and it can read the Swift `loading` list too, because that is now Kotlin as well. The Kotlin copy of `SearchViewState` and `SearchResultGroup` are no longer needed. 

That left the store, the real business logic, purely swift native. Which is abstracted behind a small protocol, declared in Swift. It lives in the native `SearchFeatureDomain` target, right next to the store that conforms to it, but its members only mention transpiled types.

```swift
@MainActor
public protocol SearchFeatureStoreProtocol: Sendable {
    var state: SearchModels.State { get }
    func send(_ action: SearchModels.Action)
}
```

Skip bridges it as a Kotlin `interface`. The real store conforms to it in Swift, and the screen only asks for the protocol:

```kotlin
@Composable
internal fun SearchView(store: SearchFeatureStoreProtocol, query: String, modifier: Modifier = Modifier)
```

On a device, a one-line wrapper hands it the real store:

```kotlin
@Composable
fun SearchFeatureView(query: String, modifier: Modifier = Modifier) = SearchView(
    store = rememberStore { SearchFeatureStore() },
    query = query,
    modifier = modifier,
)
```

A preview brings its own:

```kotlin
internal class SearchStorePreview(data: SearchModels.Data) : SearchFeatureStoreProtocol {
    override val state: SearchModels.State = SearchModels.State(data = data)
    override fun send(action: SearchModels.Action) = Unit
}

@Preview(showBackground = true, name = "Loading (Light)", widthDp = 400, heightDp = 900)
@Composable
private fun SearchViewLoadingPreview() = PreviewHost {
    SearchView(SearchStorePreview(SearchModels.Data.loading("query")), query = "query")
}
```

One view, the real store on a device, a fake in the preview. If you write SwiftUI, this will look familiar: it is `init(store:)` inside a `#Preview`.

{{< screens src="images/android/search-preview-loading.png, images/android/search-preview-results.png" width="300" alt="Two rendered Compose previews of the Search screen: the loading placeholders, and results grouped into Videos, Collections and Audios" caption="The Search previews, loading and results, rendered on my Mac with no device and no Swift runtime." >}}

And it's not only Search. The UI components underneath preview the same way, because the design tokens and the data they render are transpiled too.

{{< screens src="images/android/uikit-preview-buttonbar.png, images/android/uikit-preview-audio-item.png, images/android/uikit-preview-color-tokens.png" width="260" alt="Three rendered Compose previews from the UI component kit: a button bar in four arrangements, audio list items with a loading placeholder, and the colour tokens as swatches" caption="A few previews from the UI component kit: the button bar, audio items and the colour tokens." >}}

## What it cost

It was not free. A few things worth mentioning:

1. **One more target per feature.** And every file in it sits inside `#if !SKIP_BRIDGE`, or the Android build sees the type twice.
2. **Swift arrays arrive as `skip.lib.Array`, not `List`.** So preview data uses `skip.lib.arrayOf`, and views call `toList()`.
3. **No `Codable` on a bridged struct.** Enums are fine. Structs break the Android build, while iOS stays green. That could change with [swift-serialization](https://github.com/swiftlang/swift-serialization), a new alternative to `Codable`. It is still early, so one to watch.
4. **The compiler doesn't guard the line.** Pass a native type one level too deep and it still builds. It only fails when someone opens the preview pane.

## Takeaway

A native Skip type is a portal into Swift. A transpiled one is translated Kotlin. Everything a screen renders goes in the transpiled target, business logic goes in the native one, and the store is named through a protocol that only speaks transpiled.

The models are still written once, in Swift. And the previews work.

### Why not transpiled everywhere?

If transpiled Kotlin previews so well, why keep anything native? A few reasons:

- **We would lose the best parts of Swift.** Structured concurrency is the obvious one: the reducers lean on tasks, cancellation and actor isolation, and I want those to behave on Android exactly as they do on iOS. Macros are another. `@Observable` is a macro, and it did not make it across when I moved the state into the transpiled target. I had to relax a constraint in my UDF library to get the Android build green again.
- **Translated code is a second implementation.** The whole point was that Android runs the same compiled Swift as iOS. Once the logic is translated, what runs on Android is Kotlin that nothing on the iOS side ever exercises.
- **Some of it goes missing without a word.** My design tokens are transpiled, and everything I had behind `#if canImport(SwiftUI)` arrived on Android as empty files. No warning, no error. For a list of colours, I can live with that. For business logic, I can't.
- **Personally, it feels like a bad idea to translate complex business logic.** Small, logic-free models are easy to read in both languages, and easy to work around when the translation surprises you.