# Hollow Creek scene

To refresh the native world after editing the browser scene, run `npm run dev` from the repository root and open `/spawn/arena/export.html` on the local Vite server. Download both files from that page. Replace `town.glb` and `layout.json` together here, then run `node --test spawn/arena/*.test.mjs` and `npm run spawn -- plan`. Generation runs locally and never publishes a build.

Supply cases and enemies are rendered separately. Changes confined to `supplySites()` or `rooftopSites()` need only the new `layout.json`. The map tests compare both sets of placements against the browser level.

Use the checked-in media for repeatable builds. Browser exports can pack images in different orders and rasterize text slightly differently. For a deliberate rebake, compare the placements, geometry and rendered signs before replacing the files.

The exporter calls `createTown` once per page load. It packs the generated signage, tree bark, debris, worn paint, lighting and spatially varying wet-road roughness into a self-contained GLB. Vegetation and architecture are batched by material. The web renderer also applies dynamic water reflections, local haze and an irradiance volume. The native build uses a separate sky shader, weather effects, lamp rendering and shadows. It transfers light fixtures to an emissive palette and stores soft shadow footprints as data because the native GLB importer can turn alpha-blended contact shadows into solid patches.

At runtime the native camera traces a reflected ray into the visible depth buffer on wet pavement. A short refinement step aligns the visible sign, parked vehicle or moving figure with the puddle. The separate lamp shader covers reflections outside the frame and glow in the sky. The browser version uses a dedicated planar mirror camera, so the two renderers can differ at the screen edge.

Coordinates are in meters, with +Y up and -Z forward. The road is at y = 0. The outer terrain extends beyond the playable rectangle.

- `modelBounds` gives the exact minimum and maximum XYZ coordinates of the mesh. This locates the bottom anchor in the native renderer.
- `bounds` holds the playable rectangle as minimum X, minimum Z, maximum X and maximum Z. Each entry in `walls` and `floors` adds a fifth height value. Unlisted ground defaults to zero.
- `obstacles` contains X, Z, radius and height. The navigation and pursuit code uses these circles and the wall rectangles.
- `spawn` gives player X, Z and yaw in radians. `spawnPoints` gives potential enemy entry positions in X and Z.
- `rooftops` records the foot of each climb (`base`), the outer wall rim (`lip`), the planted foot position on top (`edge`) and the outward XZ direction (`normal`). Each `corridor` lists extra obstructions along the flight path as minimum and maximum XYZ corners. These include overhead branches and signs that do not block pedestrians.
- `pickups` carries the location, supply type, supporting floor height and optional case heading in radians. `landmarks` identifies prominent signs.
- `contacts` contains X, Z, the two radii and rotation in radians for each shadow. The native module bakes these ellipses together with the walls and obstacles into a 1024 × 1024 texture at level initialization. Its red channel contains contact shadows, green stores height and blue contains soft occlusion from walls and vehicles. The lighting shader uses this field to shade pavement and interrupt lamp reflections in puddles.
- `lights` records each practical light's position, sRGB tint, power, range, behavior and optional beam angle. The native adapter converts sRGB to OKLCH.

The map test checks model bounds, texture containment, emissive fixtures, shadow transfer, supply clearances, hidden entry coverage and enemy pursuit from each entry to every pickup and the starting position. The rooftop tests follow the routes from each street entry and check the climb, sight lines and landing against triangles in `town.glb`. Rerun them after changing any nearby building or prop.
