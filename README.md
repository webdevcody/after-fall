# Afterfall · Hollow Creek

Survive the night around a rain-soaked rural gas station. Cut through the market, circle behind the pharmacy and cross the forecourt to keep the infected at a distance. Play solo in a desktop browser, or join a squad of up to four in the native Spawn edition.

## Choose a target

- **Standalone web** runs in a desktop browser and can be served from your own domain. Use the instructions below. No Spawn account or editor token is required.
- **Spawn** uses a separate native player, renderer and build. [Read the authoring guide](spawn/README.md) for the shared source, offline package checks, developer sync and platform differences. A GitHub push never publishes a Spawn world.

## Run the game

Use Node.js 22 or newer and a WebGL 2 browser. From the repository root, run:

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. Click **Start run** to enable game audio and mouse look. If an embedded browser blocks pointer lock, drag to look or use the arrow keys. In this mode, tap to attack or hold the mouse still briefly for sustained attacks.

| Action | Control |
| --- | --- |
| Walk, sprint, crouch | WASD, hold Shift, hold C or Ctrl |
| Jump or shove | Space |
| Attack, aim, reload | Left click, hold right click or Option/Alt or Z, R |
| Equipment | 1 or 2 for either gun, 3 for melee |
| Switch to the previous equipped item | Q |
| Collect supplies | E |
| Flashlight, sound, HUD | F, M, H |
| Check status | Hold Tab |
| Pause or resume | Escape |

The flashlight starts on. The default immersive display leaves most of the view clear. Select **Classic** in settings for continuous readouts. **Reduced motion** follows your system preference until changed and disables camera sway, directional smear, lightning and the falling camera. It also softens the mist and reduces the number of fragments on infected hits. The standalone version shows graphic damage to infected, including dismemberment. The Spawn edition uses stylized debris and fading silhouettes.

Watch the shoulders. A sideways swing or overhead strike can be dodged during the windup. If the screen turns red and your heartbeat speeds up, break away. After five seconds without damage, health recovers gradually while you are free.

When grabbed or pinned, press **Space once** to push the infected away. The same press cannot also jump. Move after the shove to avoid a second attacker. A grab interrupts a reload. Losing an arm changes how an infected reaches. Losing a leg makes it crawl, and it can still grab you at ankle height. The camera dips toward the crawler and returns after the shove. Moving the mouse vertically lets you take over immediately.

From wave 5, watch the roofline for leapers. They climb up from the street and pause at the edge. Move sideways as one commits to its dive. A miss leaves the leaper exposed while it gets back up. If it pins you, press **Space** once to break free.

## Stay alive

- You start with an empty first slot, a Glock in slot 2 and a knife in slot 3. Either of the first two slots can hold any gun, including the Shotgun, M4A1, AK-47 and Desert Eagle. Find a sword or sledgehammer to replace the knife.
- Press **E** at a case to interact. The HUD leaves equipment and ammunition off-screen in both modes. **Q** toggles the last two equipped items, including melee. Empty slot selections do not change this history. A valid quick switch cancels a reload without transferring any ammunition. Your first gun pickup fills the empty slot. With both slots full, press **1** or **2** to choose what to replace. While holding melee, the last selected gun slot is used. Your old item stays on the case until someone takes it or the original pickup returns.
- An ammo case supplies both guns. Ammo, medical kits and equipment return after 22, 36 and 42 seconds respectively.
- Every wave lasts 45 seconds. The arrival rate climbs during each wave and each new wave starts at a higher rate than the previous one started. Infected carry over. The next wave begins on the clock even when the street is crowded.
- Up to 22 infected can be active. At capacity the game can recycle distant, unseen pursuers into new approaches. If none can be moved safely, it keeps only one pending arrival.
- Runners appear from wave 2. Expect a boss every fourth wave. Walkers score 100 points, runners 125, mutants 175, leapers 185 and bosses 750. Critical hits that finish an enemy add 50 and melee eliminations add 75. Surviving a wave adds 250 times the completed wave number.
- When a run ends, your best score and highest wave are stored in this browser. If browser storage is blocked, they last for the current tab. **Try again** starts fresh.

## Repository layout

| Location | Responsibility |
| --- | --- |
| [web/](web/) | Standalone Three.js runtime, controls, UI, sound and GLSL effects. The root `index.html` starts this target. |
| [shared/](shared/) | Wave, scoring and movement rules, camera response, pose curves, light and lens settings. Procedural source assets under `arena/`, `models/` and `actors/` also drive the native exporters. |
| [public/](public/) | Original textured character rigs, surfaces, typography and notices. The web build serves these directly. |
| [spawn/](spawn/) | Native room logic, WGSL rendering, platform bindings, editor tooling and the platform-ready models and sounds. See the [native authoring guide](spawn/README.md). |
| [tools/](tools/) | Offline packaging for a static host. |

Use `npm test` for both targets, `npm run test:web` for the browser and shared code, or `npm run test:spawn` for the native implementation. Gameplay timing lives in one place. The renderers use the same lens profile and lamp timing, with separate GPU code for WebGL and WebGPU. Changing a procedural model requires refreshing its native export. A web build never runs the editor or uploads files.

## Deploy on your own domain

Run `npm ci` and `npm run build`. For a Git-connected static host, select the repository root, use Node.js 22 or later and publish **dist/**. For manual deployment, run `npm run package:web`. It builds the same static site, then writes a content-addressed ZIP beside the checkout. To choose a new filename, run `npm run package:web -- ../hollow-creek.zip`. Extract the ZIP so `index.html` sits directly inside the hosted folder.

Both `https://example.com/` and `https://example.com/games/afterfall/` work. Keep the trailing slash on directory URLs. Configure a normal directory redirect from `/games/afterfall` to `/games/afterfall/` if the host omits one. Asset requests use relative paths. No special SPA fallback or rewrite to the domain root is needed.

Serve over HTTPS and return correct media types for JavaScript, CSS, WOFF2, MP3 and GLB. If you enforce a strict content security policy, permit same-origin requests, inline styles used by the HUD and loading screen, and `blob:` and `data:` image sources for embedded model textures and the favicon. Cache hashed files in `assets/` long-term and revalidate `index.html` and unversioned models and textures on releases.

Only upload the contents of `dist/`. Keep source, editor tools and private credentials off the host. Scores and preferences use browser storage per origin, so two paths on the same hostname, scheme and port share them.

### Railway static hosting

Extract the verified ZIP into a fresh directory with `index.html` at its root. From that directory, use the [Railway website CLI](https://docs.railway.com/websites) with your existing service and environment. The following command deploys to production.

```sh
railway up . --website --project <project-id> --environment production --service <service-name> --path-as-root
```

Replace both placeholders first. Check the deployment and HTTPS address with `railway service status` and `railway domain list` for the same target. Only upload the static files. This manual workflow is independent of Spawn and does not enable GitHub auto-deployment.

## Local preview

```sh
npm test
npm run build
npm run preview
```

The tests cover wave timing and capacity, pickups, collisions, grabs, interrupted animations, physical impacts and the projected position of first-person models. The build produces a self-contained static site in `dist/`. Serve that directory over HTTP or HTTPS with its assets in place. Relative asset paths support subdirectories with a trailing slash.

The game runs locally without account credentials or a backend. Development builds expose `window.afterfall.ctx` for browser inspection, `afterfall.load()` to restart and `afterfall.place(x,z,yaw,pitch)` to scout the map. These helpers are excluded from production.

## Rendering and assets

The arena is assembled procedurally with Three.js. A coarse light volume estimates two diffuse bounces at startup. The renderer combines cached moonlight, separately damped flashlight shadows, wet-road reflections and depth-aware haze. A GPU exposure meter samples log luminance before HDR tone mapping and adapts faster when facing a bright light. A final optical pass combines both the street and hands under the same wide lens, with peripheral color separation, sensor grain and directional blur. Camera roll follows turns, footsteps and impacts.

The gloved hands, equipment and supply cases share procedural source models between the standalone renderer and [native exports](spawn/arms/README.md). Each [ranged prop](shared/models/props/) has its own foreground shape and simplified pickup. Some surfaces use small, precomputed [Blender meshes](tools/props/). Normal game builds require only Node.js. The sword uses a shared animation clock to keep its three swing arcs aligned with the same gameplay timing on both renderers.

The infected worker base model was generated with [Tripo Studio](https://www.tripo3d.ai/). The rig, animations and mutant adaptation were created locally in Blender. The GLBs retain the original AI content metadata. Walk cycles follow distance traveled, with terrain-aware feet, per-actor variations and physical reactions to impacts. [Shared rooftop paths](shared/arena/town/rooftops.js) define where a leaper can climb and [the simulation](shared/leaper.js) checks clearance before a dive.

See the [asset and third-party notices](public/THIRD-PARTY.txt), [audio sources](web/audio/SOURCES.md) and [font license](public/interface/OFL.txt) for individual credits and terms.
