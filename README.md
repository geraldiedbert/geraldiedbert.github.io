# geraldiedbert.github.io

Personal site. The front page is an **album**: a circular gallery of cards you browse sideways. Open a card and it becomes a **record**, then the page turns into a linear blog post.

Built with **Bun + Astro + plain CSS + GSAP** and deployed to GitHub Pages by GitHub Actions.

```sh
bun install
bun run dev       # http://localhost:4321
bun run build     # → dist/
```

Write a post: add `src/content/posts/<slug>.md` (see [docs/todo.md](docs/todo.md#content-model-per-card--post) for frontmatter).

## Docs

- [docs/todo.md](docs/todo.md): product plan and progress
- [docs/architecture.md](docs/architecture.md): stack and decisions
- [docs/directory.md](docs/directory.md): what lives where
- [docs/dependencies.md](docs/dependencies.md): toolchain, packages, how to recreate

## License

MIT
