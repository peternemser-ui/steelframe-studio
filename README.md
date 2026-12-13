# Steelframe Studio

An industrial architectural design tool for composing buildings out of **shipping
containers, Quonset huts, steel buildings, and structural steel** — in the browser,
in 3D, for everyone.

Arrange four containers as one wing, butt a Quonset hut against them, punch a round
window into its end wall, clad that end in wood, drop a person and a car next to it
for scale, and read the total floor area off the top bar.

## Features

- **Parametric modules**
  - 20′ / 40′ / 40′ high-cube shipping containers (true ISO dimensions)
  - Quonset huts with adjustable width and length
  - Gable steel buildings with adjustable width, length, eave and ridge heights
  - Structural steel: I-beam columns and girders (length / mount height)
- **Real openings** — cut through the walls, not painted on:
  - Large fixed windows, round porthole windows, sliding windows,
    sliding glass doors, steel personnel doors
  - Click a wall where you want the opening; placement is validated against the
    wall outline (including gable and arch end walls)
- **Per-face cladding** — corrugated steel (any color), smooth paint (any color),
  wood slats, weathered/corten steel; applies to each wall, roof, and the Quonset
  arch shell independently
- **Composition** — drag modules on a snapped grid, rotate in 90°/15° steps,
  stack containers on containers automatically by dropping one on top of another
- **Site & scene** — grassland / desert / forest / urban lot / snowfield settings,
  time-of-day sun with shadows, ground grid toggle
- **Scale props** — people, cars, trees
- **Plan view** — one-click top-down orthographic view
- **Stats** — live module count and total floor area (ft² and m²)
- **Projects** — autosave to the browser, export/import designs as JSON,
  PNG screenshots, undo (Ctrl+Z)

## Running

```bash
npm install
npm run dev       # dev server
npm run build     # production build to dist/
npm run preview   # serve the production build
```

Requires Node 18+. The app is fully client-side (Three.js); no backend.

## Controls

| Action | Input |
|---|---|
| Orbit / zoom / pan | Left-drag / wheel / right-drag |
| Place a module | Click it in the catalog, then click the ground |
| Select | Click a module |
| Move | Drag a selected module (containers auto-stack) |
| Rotate | `R` 90°, `Q`/`E` 15° |
| Duplicate / Delete | `Ctrl+D` / `Del` |
| Undo | `Ctrl+Z` |
| Add a window/door | Select a module → pick the opening type → "Place on a wall…" → click the wall |
| Cancel / deselect | `Esc` |

## Design model

A design is a flat list of modules and props. Each module stores its type,
parametric dimensions, position/rotation, per-face cladding keys, and a list of
openings per face (each opening is a hole geometry cut through the extruded wall
shape). The whole design round-trips through a small JSON document — see
"Export JSON".
