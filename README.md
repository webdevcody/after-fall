# Afterfall · Hollow Creek

Survive the night around a rain-soaked rural gas station. Cut through the market, circle behind the pharmacy and cross the forecourt to keep the infected at a distance. This is a single-player desktop browser game.

## Choose a target

- **Standalone web** runs in a desktop browser and can be served from your own domain. Use the instructions below. No Spawn account or editor token is required.
- **Spawn** uses a separate native player, renderer and build. [Read the authoring guide](spawn/README.md) for the shared source, offline package checks, developer sync and platform differences. A GitHub push never publishes a Spawn world.

## Run the game

Use Node.js 22 or newer and a WebGL 2 browser. From the repository root, run:

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. Click **Start run** to enable game audio and mouse look. If an embedded browser blocks pointer lock, drag to look, click to attack or use the arrow keys.

| Action | Control |
| --- | --- |
| Walk, sprint, crouch | WASD, hold Shift, hold C or Ctrl |
| Jump or shove | Space |
| Attack, aim, reload | Left mouse button, right mouse button, R |
| Pistol, knife, scattergun, carbine | 1, 2, 3, 4 |
| Cycle acquired items | Q |
| Collect supplies | E |
| Flashlight, sound, HUD | F, M, H |
| Check status | Hold Tab |
| Pause or resume | Escape |

The flashlight starts on. The default immersive display leaves most of the view clear. Select **Classic** in settings for continuous readouts. **Reduced motion** follows your system preference until changed and disables camera sway, directional smear, lightning and the falling camera.

When grabbed, press **Space once** to push the infected away. The same press cannot also jump. Move after the shove to avoid a second attacker. A grab interrupts a reload. Losing an arm changes how an infected reaches. Losing a leg makes it crawl, and it can still grab you at ankle height. The camera dips toward the crawler and returns after the shove. Moving the mouse vertically lets you take over immediately.

## Stay alive

- Find the scattergun under the gas station canopy and the carbine near the northern checkpoint. Collect either again to replenish it. Ammo resupplies all acquired ranged items. Supply cases, medical kits and equipment reappear after 22, 36 and 42 seconds respectively.
- Every wave lasts 45 seconds. The arrival rate climbs during each wave and each new wave starts at a higher rate than the previous one started. Infected carry over. The next wave begins on the clock even when the street is crowded.
- Up to 22 infected can be active. At capacity the game can recycle distant, unseen pursuers into new approaches. If none can be moved safely, it keeps only one pending arrival.
- A walker scores 100 points and a mutant scores 175. Critical hits that finish an enemy add 50 and knife eliminations add 75. Surviving a wave adds 250 times the completed wave number.
- When a run ends, your best score and highest wave are stored in this browser. If browser storage is blocked, they last for the current tab. **Try again** starts fresh.

## Test and deploy

```sh
npm test
npm run build
npm run preview
```

The tests cover wave timing and capacity, pickups, collisions, grabs, interrupted animations, physical impacts and the projected position of first-person models. The build produces a self-contained static site in `dist/`. Serve that directory over HTTP or HTTPS with its assets in place. Relative asset paths support subdirectories with a trailing slash.

The game runs locally without account credentials or a backend. Development builds expose `window.afterfall.ctx` for browser inspection, `afterfall.load()` to restart and `afterfall.place(x,z,yaw,pitch)` to scout the map. These helpers are excluded from production.

## Rendering and assets

The arena is assembled procedurally with Three.js. A coarse light volume estimates two diffuse bounces at startup. The renderer combines cached moonlight, separately damped flashlight shadows, wet-road reflections and depth-aware haze. A GPU exposure meter samples log luminance before HDR tone mapping and adapts faster when facing a bright light. A final optical pass combines both the street and hands under the same wide lens, with peripheral color separation, sensor grain and directional blur. Camera roll follows turns, footsteps and impacts.

The infected worker base model was generated with [Tripo Studio](https://www.tripo3d.ai/). The rig, animations and mutant adaptation were created locally in Blender. The GLBs retain the original AI content metadata. Walk cycles follow distance traveled, with terrain-aware feet, per-actor variations and physical reactions to impacts.

See the [asset and third-party notices](public/THIRD-PARTY.txt), [audio sources](audio/SOURCES.md) and [font license](public/interface/OFL.txt) for individual credits and terms.
