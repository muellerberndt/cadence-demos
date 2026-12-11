# Pages as the demos site serves them

Supplementary Videos 1, 2 and 5 of the Cadence paper (Out of Sight, Behind the Van and
Connectome) were recorded on 10 December 2026 from the demos site,
https://cadence.floatingpragma.ai, not from a checkout of this repository. The site shows each
demo's page in a frame of its own. It serves the page with its own theme and, for two demos,
with its own edits to the drawing code.

This folder holds the files the site serves where they differ from this repository at the tag
`paper-2026-12` (commit `ed3c556`). They were fetched on 11 December 2026 at 14:44 (UTC+7).
Every other file of the three pages is byte for byte the repository's file at that commit,
including the brains, their packs, the wheels and the data.

| Video | Page in this repository | Files here |
| --- | --- | --- |
| 1, Out of Sight | `out-of-sight/site` | `play.html` (the site's `index.html`), `app.js`, `brain.js`, `scene.js` |
| 2, Behind the Van | `crossing/web` | `play.html` |
| 5, Connectome | `connectome/web` | `play.html` and its eight other pages, `aquarium.js` |

## What differs

- **Every page** links `/cadence-theme.css` and names its demo in `<body data-demo="...">`. The
  site's theme, `cadence-theme.css` here, restyles the buttons and hides the page's own title,
  introduction and footer, because the site's frame carries them. It differs from
  `shared/site/cadence-theme.css`.
- **Out of Sight.**
  - `app.js` pauses the animation while the tab is hidden.
  - `brain.js` draws the brain view in 2D on a software WebGL renderer. It switches to 2D
    sooner when frames are slow: after 3 frames, at 3 intervals over 80 ms, where the
    repository's page waits 30 frames for 5 intervals over 160 ms. It draws at a pixel ratio
    of 1 and without glow.
  - `scene.js` draws the room without shadows, at a pixel ratio of 1.
- **Connectome.** `aquarium.js` renders the 3D view at a pixel ratio of 1 and without its
  post-processing pass.

None of these edits touches a brain, a lesson or a reading of the page.

## Serving a page as the site does

1. Take the page's folder from the tag `paper-2026-12`.
2. Replace its `index.html` with `play.html` from here, and its other files with the ones listed
   for that demo here.
3. Serve `cadence-theme.css` from here at the root of the server, and the page's folder below it.

The recording scripts opened `https://cadence.floatingpragma.ai/demos/<demo>`: `out-of-sight`,
`crossing` through the site's navigation link and `connectome`. They cropped each video to the
demo's frame.

The `play.html` of Out of Sight here equals the copy saved by the recording session on
10 December at 23:17. The site keeps no public record of its deployments, and the other files
were fetched the next day.
