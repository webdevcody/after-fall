# Native rescue crew

One original responder skin is shared by all remote teammates. The local renderer selects a reflective trim color, a numbered chest patch and a pack panel for each roster seat. The viewer has first-person hands and never receives their own remote actor.

Run these commands from the repository root with the locked dependencies installed.

```sh
node spawn/allies/generate.mjs
node --test spawn/allies/responder.test.mjs
npm run spawn -- plan
```

`outfit.mjs` builds the layered clothing, breathing mask, headlamp and pack from geometry and the same procedural fabric and rubber textures as the first-person gloves. `motion.mjs` solves the feet and elbows on a 17-joint skeleton. The generated GLB embeds all 16 takes and both PNGs. No external model, service or texture download is required.

Keep material slots in the generator synchronized with the shader in `../native/teammate.js`. Animation durations there are shared by the generator and the native playback controller. Review a second seat in the native room after changing the model or motion curves.
