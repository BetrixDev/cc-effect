# @cc-effect/docs

The docs site at [cc-effect.com](https://cc-effect.com), built with [Fumadocs](https://fumadocs.dev) on Next.js.

```sh
bun run --cwd apps/docs dev    # http://localhost:3000
bun run --cwd apps/docs build
```

- Pages live in `content/docs`, one folder per sidebar tab (`cc`, `advanced-peripherals`, `create`,
  `programs`). Each folder's `meta.json` sets the page order.
- `lib/source.ts` loads the content; `app/(home)` is the landing page; `app/docs` is the docs layout.
- Images go in `public/images/<page>/`.
