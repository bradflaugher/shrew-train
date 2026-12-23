# Shrew Train

**[shrewtrain.win](https://shrewtrain.win/)**

<p align="center">
  <img src="docs/gameplay.gif" width="100%" alt="Shrew Train gameplay: a cozy caravan of shrews holding onto each other's tails through a painterly moonlit forest, recruiting strays perched in saplings and climbing toward a hearth-lit hollow oak burrow.">
</p>

A cozy nocturnal forest caravan puzzle at [shrewtrain.win](https://shrewtrain.win).

In nature, baby shrews travel in a **caravan**, each holding onto the tail of the one in front of it. In **Shrew Train**, you guide a moonlit caravan across floating mossy ledges, recruit curled-up stray shrews to grow longer, nudge mossy stones into gaps, dodge thorny brambles, and slip into the glowing hollow tree burrow.

## Features

- **Cantilever gravity & stone physics** — your entire caravan stays aloft as long as even one shrew rests on mossy ground, a stray shrew perched in a sapling, or a grounded stone.
- **A shrew cirque** — nobody floats: every shrew's weight is traced back to solid footing, and paws visibly stand on shoulders, clasp ankles, and brace the friend they are holding up in towers, handstands, trapeze hangs, and bridges.
- **Ten-shrew cast** — distinct coats, markings, and little forest costumes, dealt afresh for each trail. Strays keep their look when they somersault aboard.
- **Exact BFS solver & live hints** — every procedural trail is verified solvable with optimal Par, and the Hint button (`H`) computes the exact optimal next step from your current state.
- **4 Forest Tiers + Custom Clearing** — *Sprout*, *Canopy*, *Deepwood*, and *Moonhollow*, plus a Daily Forest (`?daily=YYYY-MM-DD`) and shareable `?seed=` URLs.
- **3 Nocturnal Forest Themes** — *Moonlit Moss*, *Mushroom Glade*, and *Autumn Hollow* on a crisp HiDPI 2D Canvas with bioluminescent fireflies and procedural WebAudio foley.
- **Zero build step, zero external dependencies** — pure HTML, CSS, ES Modules, and strict CSP.

## Controls

| Action | Keyboard | Touch / Pointer | Gamepad |
| --- | --- | --- | --- |
| Move | Arrow keys / `WASD` (hold to repeat) | Swipe (one tile per swipe), or tap a glowing tile beside the leader | D-Pad / Left Stick |
| Undo | `Z` / `U` / `Backspace` (hold to rewind) | Undo button (hold to rewind) | `B` / `LB` (hold to rewind) |
| Reset | `R` | Reset button | `Y` / `RB` |
| Exact Hint | `H` | Hint button | `X` |
| Next Trail | `N` | Next button | `A` (on Victory) |
| Forest Trails | `L` | Forest button | `Start` |
| How to Play | `?` | Help button | `Back` / `Select` |
| Dialogs | `Tab` / arrows to move, `Enter` to choose, `Esc` to close | Tap, or tap outside to close | D-Pad to move, `A` to choose, `B` to close |
| Switch Theme | `T` | Palette button | — |
| Mute Sound | `M` | Sound button | — |

A held direction stops by itself after a fall, a recruit, a win, or a bump, so nobody auto-walks off the next ledge.

## Running Locally & Tests

Serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080
```

Run the unit tests (pure Node, no `npm install` needed):

```bash
node --test tests/*.test.mjs
```

## License

MIT © 2026 Brad Flaugher
