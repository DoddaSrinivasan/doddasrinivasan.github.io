# Srinivasan Dodda

Source for my site. Built with [Astro](https://astro.build) and [MDX](https://mdxjs.com). Each series is a
folder in `src/content/`, its posts are `.mdx` files inside it, and its title and description live in
`src/data/series.json`.

## Setup

Needs the Node version in `.nvmrc`.

```bash
nvm use
npm install
```

## Write a post

Copy one of the four templates in `templates/` (`war-story`, `how-to`, `decision` or `journey`) into the
series folder. The file name becomes the URL.

```bash
cp templates/war-story.mdx src/content/swift-beyond-apple/my-post-title.mdx
```

Fill in `title`, `date`, `description` (one sentence, shown in the post list) and `versions` (for example
`Skip 1.9.21, Swift 6.4, Xcode 27`). The frontmatter is checked on every build, so a missing field or a
`kind` that isn't one of the four fails with a message saying which.

Images go next to the posts, in the series' `images/` folder, and are shown with the `Screens` component:

```mdx
import Screens from '../../components/diagrams/Screens.astro';

<Screens src={["images/my-app/home.png", "images/my-app/detail.png"]} width={300} alt="…" caption="…" />
```

Paths are relative to the series folder, and a path that doesn't match a file fails the build. The other
diagrams (`Steps`, `Funnel`, `Remap`, `Package`, `Modules`, `Layers`, `Loop`, `Lanes`) live in `src/components/diagrams/`;
the existing posts show how each is used. For a highlighted box, wrap a paragraph in `Callout` from
`src/components/Callout.astro`; its `label` is optional.

Link to another post with its path, for example `/swift-beyond-apple/my-post-title/`.

MDX reads `{` and `<` in prose as code, so escape them as `\{` and `\<`, and write comments as
`{/* … */}` rather than `<!-- … -->`.

## Preview

```bash
npm run dev
```

Drafts are included. Open the address it prints. `npm run build` builds the site without drafts into
`dist/`, and `npx astro check` type-checks it.

## Publish

Set `draft: false` in the post and push to `main`. The workflow in `.github/workflows/pages.yml` checks and
builds the site and deploys it to GitHub Pages. In the repository settings, Pages must use "GitHub Actions"
as its source.

When cross-posting, set the canonical URL on the other site to the post's address here.
