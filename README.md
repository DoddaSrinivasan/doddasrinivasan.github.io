# Srinivasan Dodda

Source for my site. Built with [Hugo](https://gohugo.io). Each series is a folder in `content/`, and its posts are Markdown files inside it.

## Write a post

Start from one of the four templates: `war-story`, `how-to`, `decision` or `journey`.

```bash
hugo new content swift-beyond-apple/my-post-title.md --kind war-story
```

Fill in `description` (one sentence, shown in the post list) and `versions` (for example
`Skip 1.9.21, Swift 6.4, Xcode 27`). Images go in `static/images/` and are referenced as
`/images/name.png`.

## Preview

```bash
hugo server -D
```

`-D` includes drafts. Open the address it prints.

## Publish

Set `draft: false` in the post and push to `main`. The workflow in `.github/workflows/pages.yml` builds
the site and deploys it to GitHub Pages. In the repository settings, Pages must use "GitHub Actions" as
its source.

When cross-posting, set the canonical URL on the other site to the post's address here.
