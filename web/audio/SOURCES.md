# AFTERFALL • Hollow Creek audio

The two MP3s package CC0 recordings already used by Survive the Night. There is no
runtime dependency on the parent game. Each JSON entry is an array of takes with
`[offset, duration]` in seconds. Both sprites are mono at 32 kHz. Rain and wind have
equal-power loop crossfades. The shorter clips have silence between takes so a
resampler cannot blend neighbouring sounds.

The native Spawn export in `spawn/audio` uses these same recordings and
the game's synthesized cues rendered to 32 kHz mono, 96 kbit/s MP3. Its 20-second
ambient loop has a two-second equal-power crossfade. The published recording
credits and license links are also available in `public/THIRD-PARTY.txt`.

The native `reload`, `draw`, `latch` and `rack` files are the first takes of
`cloth`, `draw`, `latch` and `rack` from [foley.json](foley.json) respectively.
Both versions [align the recorded peaks](../../shared/cues.js) with the
[animation markers](../../shared/reload-motion.js) in game time.

## Field recordings

- Rain on leaves by [yaya-dc](https://freesound.org/people/yaya-dc/sounds/667775/), wind in oak leaves by [kvgarlic](https://freesound.org/people/kvgarlic/sounds/435206/) and distant thunder by [TRP](https://freesound.org/people/TRP/sounds/574391/).
- Crows by [Walking.With.Microphones](https://freesound.org/people/Walking.With.Microphones/sounds/556219/) and [marcusgar](https://freesound.org/people/marcusgar/sounds/360945/).

## Performances and Foley

- [Zombie, Skeleton, Monster Voice Effects](https://opengameart.org/content/zombie-skeleton-monster-voice-effects) by ArcadeParty, [Zombies](https://opengameart.org/content/zombies-sound-pack) by artisticdude, [Zombie Moans](https://opengameart.org/content/zombie-moans) by Darsycho and [Monster Sound Pack](https://opengameart.org/content/monster-sound-pack-volume-1) by Ogrebane.
- [Impact Sounds](https://kenney.nl/assets/impact-sounds) and [RPG Audio](https://kenney.nl/assets/rpg-audio) by Kenney, [swishes](https://opengameart.org/content/swishes-sound-pack) and [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude.
- [Footsteps](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone) by Fantozzi, [wood, stone, leaves, gravel and mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) by TinyWorlds, [100 CC0 SFX 2](https://opengameart.org/content/100-cc0-sfx-2) and [Water and splashes](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) by rubberduck.
- [Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney.
- [Wet impacts](https://opengameart.org/content/8-wet-squish-slurp-impacts) by Independent.nu, [Impact](https://opengameart.org/content/impact) by qubodup and [Fleshy Bone Break](https://opengameart.org/content/fleshy-bone-breaksnap-sfx) by Zane Little Music.

The wind drones, bells, electrical noises, wave siren, struggle breaths,
pickup chimes and street reflections are synthesized at runtime in Web Audio.
The heartbeat and enemy swipe use the original waveforms in [physical.js](physical.js).
Web Audio synthesizes them on first use. The corresponding native MP3s use the
same 32 kHz samples, and both versions use [the same timing](../../shared/trauma.js).

[gear.js](gear.js) synthesizes equipment sounds, pickups, the runner warning,
the boss calls and the leaper’s climbing, perch, dive and landing sounds.
The browser generates those cues while loading the scene.
The native MP3s render the same signals at 32 kHz mono. Both adapters use the
same [mix levels and item pitches](../../shared/cues.js).
