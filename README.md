# Ballistica

A playful 2D physics sandbox. Fire balls, drop gravity bowls, hills, and holes, and toggle fission, fusion, magnetism, and orbit mode.

Made by [Monkeyminds](https://monkeyminds.org).

## Requirements

- Node.js 18+

## Develop

```bash
npm install
npm run dev
```

Open the local URL Vite prints (do not open the root `index.html` as a file — that is the Vite source entry).

## Build for the web

```bash
npm run build
```

Output lands in `v1/`. Upload that whole folder (including `assets/`) to your host. The build uses relative paths and a classic script so it also works when you open `v1/index.html` locally.

```bash
npm run preview
```

Serves the production build for a quick check.

## Controls (quick)

| Action | How |
| --- | --- |
| Drop / fire | Click or drag on the field |
| Gravity fields | Drag bowl / hill / hole tokens onto the field |
| Cycle field face | Double-click a field |
| Remove field | Right-click it |
| How to play | `?` in the HUD |

## License

MIT © 2026 Monkeyminds
