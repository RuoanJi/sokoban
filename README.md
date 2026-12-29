# Sokoban 推箱子

A Sokoban puzzle game for desktop and mobile browsers. You are a cat pushing tea crates through six warehouses, from white tea to dark tea. It has 150 original levels, no dependencies and no build step. The interface is in English and Chinese.

**Play it at https://ruoanji.github.io/sokoban/**

## Controls

| | Desktop | Touch |
|---|---|---|
| Walk and push | Arrow keys or WASD | Swipe, and keep holding to keep going |
| Walk to a tile | Click it | Tap it |
| Push a crate somewhere | Click the crate, then a dot | Tap the crate, then a dot |
| Undo / redo | Z / Y | Buttons (hold undo to rewind) |
| Restart / hint | R / H | Buttons |

There is also an optional on-screen D-pad on touch devices. Every level is open from the start. Three leaves means you solved a level in the fewest pushes possible.

Hints come from a solver running in your browser. It also tells you when a position can no longer be solved. Progress is saved in the browser's local storage.

## Run it locally

You need Node.js 22 or later. The page uses JavaScript modules, so it must be served rather than opened as a file.

```sh
npm start        # http://localhost:8080
npm test         # rules, and a replay of a solution for every level
npm run verify   # proves each level's "fewest possible" count with the solver
```

## Publish on GitHub Pages

1. Push this folder to a GitHub repository with `main` as the default branch.
2. In the repository, open Settings, then Pages, and set Source to "GitHub Actions".
3. Push again, or run the "Deploy" workflow by hand. It runs the tests, then publishes.

If you fork this, update the source link: `REPO` at the top of `js/main.js`.

## How the levels were made

`tools/generate.mjs` draws random rooms and searches backwards from the solved position, so every level is solvable and its minimum push count is exact. It then picks 150 with distinct room shapes along a difficulty curve. Three openers are drawn by hand. `npm run generate` replaces the whole set, which also invalidates players' saved results.

## License

MIT, including the levels and artwork. See [LICENSE](LICENSE).
