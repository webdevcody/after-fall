# Afterfall on Spawn

[Play the developer build](https://www.spawn.co/@webdevcody/afterfall@dev). This is a native Spawn 7 core 2 implementation of the Hollow Creek arena. For independent self-hosting, follow the [web build instructions](../README.md). The web app runs without Spawn access or editor credentials.

## Play together

Each room supports one to four players. Press Enter to start a run or join the wave already in progress. To bring friends to the same room, use **Invite** or press **I** on the title screen or in the pause menu. Choose friends in the Spawn panel. They join your room and can press Enter when ready. A full room has no free seat.

The room owns enemies, attacks, the wave clock, score and supply cooldowns. Each survivor has their own movement, view, equipment, health and kill count. A teammate who goes down returns after ten seconds if the squad holds out. After a wipe, press Enter for a new run. Pause stops a solo run. With teammates, the options screen leaves the action running.

Move with WASD, sprint with Shift, crouch with C or Ctrl and jump with Space. Press Space once to escape a grab. Attack with the primary mouse button. Hold either Option/Alt key, Z or the secondary mouse button to aim. E collects, F toggles the light, R reloads, P pauses and H shows status. Damage reddens the screen and speeds up the heartbeat. Find cover to recover.

Use 1 and 2 for ranged equipment and 3 for melee. Press **Q** or D-pad left to return to the last item you actually held. Tap again to switch back. Selecting an empty slot reserves it for a pickup without changing your current item or your history. Approach a case and press E to interact. Replaced items stay in the world briefly for another survivor. The original pickup returns on its own timer.

Tap to attack once or hold to repeat. The status view shows wave progress and squad information. Equipment names, slots and ammunition are hidden in every display mode. On touchscreens, use Swap to cycle through items and Attack to repeat the current action.

Runners first appear in wave two. Every fourth wave can bring a boss. From wave five, watch the rooftops for leapers. Move clear when one commits to a jump. If pinned, press Space once to shove it away. If you were already holding Space, release it first. All players in the room face the same threats, even when joining mid-wave.

## Development workflow

Start from the repository root with Git, Node 22 or later and `npm ci`. GitHub holds both targets. Spawn maintains a separate project history. A GitHub merge leaves the saved developer world unchanged until an editor runs a sync.

| Command | Result |
| --- | --- |
| `npm test` | Runs offline tests for both targets, including the staged native entry point. |
| `npm run spawn -- plan` | Validates scripts, media, imports and content hashes offline. |
| `npm run spawn -- status` | Checks editor access, prints the full Spawn main revision and lists proposed changes. |
| `npm run spawn -- sync <reviewed-main-revision>` | Uploads changed media and fast-forwards the dedicated developer world. Use the complete revision from status after reviewing the changes. People in the build room see this update. |
| `npm run spawn -- verify` | Runs the saved developer build in an isolated Spawn session and checks room admission, wave onset, held aim bindings, slot selection, attack, reload, pause and the first enemy contact. |

Remote commands require [project editor access](https://www.spawn.co/@webdevcody/afterfall/code) linked to the creator. Follow the invitation using the [official Spawn client](https://www.spawn.co/llms.txt). Keep its owner-only credential in `~/.spawn/token` (mode 0600), a private file named by `SPAWN_TOKEN_FILE`, or a secure `SPAWN_TOKEN` environment variable. Keep invitation codes and tokens out of commands, logs, source, screenshots and chat.

The CLI checks identity, world, engine, revision and generated files. Reconcile any creator edits before another sync. The initial import is tied to starter revision `4f540f20192d5fc4cd39148839bcd910838a1c73`. It preserves the title, engine pin, guide and prior commits. To roll back, revert the reviewed development commit in a clean project clone, review the diff and push normally.

Spawn stores media by SHA-256. Large files use short-lived signed storage URLs. Confirm the origin issued by Spawn before setting `SPAWN_STORAGE_ORIGIN` for a new storage provider. Retry interrupted uploads with the same reviewed revision if it remains current. Set `SPAWN_RECHECK_ASSETS=1` to resend existing media during an update.

## Shared code and platform differences

Run `npm run test:spawn` from the repository root to check the adapter and exports offline. To rebuild the first-person models, run `npm run dev`, open `/spawn/arms/export.html` on the local server and update the GLBs and pose data together before running the tests.

| Input | Native use |
| --- | --- |
| [Shared lighting](../shared/lighting.js) | Common lamp behavior, flashlight parameters and lens coefficients for the native WGSL and browser GLSL. |
| `shared/director.js`, `campaign.js`, `navigation.js`, `pursuit.js` | Shared wave timing, score, equipment, collision and routing. `run.js` connects them to native input. |
| `shared/motion.js`, `hand-motion.js`, `knife-motion.js` | Shared camera response, breathing, arm lag and swing curves. `native/afterfall.js` applies the lens transform in radians. |
| [Arena export](arena/README.md), [first-person models](arms/README.md), [creature rigs](creatures/README.md), `audio/` | Local GLBs, placement data, poses and clips. The packer resolves content-addressed references from the exact bytes. See [asset credits](../public/THIRD-PARTY.txt). |
| `native/`, `ui.js`, `contact.js` | Native room, camera, WGSL lighting and lens, HUD, positional audio and contact zones fitted to animated poses. |

The web renderer uses Three.js and live skeletal constraints. Spawn draws the exported rig clips and handles detachments with material slots, motion-driven poses and separate fragments. Its WebGPU post-processing and shadows run independently. Embedded textures can finish streaming after geometry appears. The Spawn editor rail belongs to the platform.

The native room uses one server-owned [matchState](native/matchState.js) and one [arena input panel](native/arena.js) per player. [run.js](run.js) advances a single match with a [seat](seat.js) for each connected player. [wire.js](native/wire.js) packs bounded snapshots of all three slots, item drops and enemy attacks alongside button counters so short taps survive between updates. [afterfall.js](native/afterfall.js) renders one camera, the local effects and [teammates](native/teammates.js) per device. The web build uses its own single-player simulation and requires no connection to a Spawn game room.

## Developer review and later release

All repository commands stop at development. The creator can run the checks, review the [developer world](https://www.spawn.co/@webdevcody/afterfall@dev), then open **This game → Publish**. For a first release, the creator must choose a cover from Savi’s proposals. An agent key cannot choose the cover.

Spawn publishes the current Spawn main revision. Confirm that it matches the tested version and review the public description, title and update notes before publishing. A newer development sync changes what the next publish would contain. There is no publish or listing command in this repository.
