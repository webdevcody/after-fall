# Native creatures

The native game reads `walker.glb` and `mutant.glb` from this folder. The web game keeps its original models in `public/creatures`. Regenerate these native files from the repository root after changing the source rig, poses, contact solver or cut boundaries.

```sh
node spawn/creatures/generate.mjs
node --test spawn/creatures/models.test.mjs spawn/infected-pose.test.mjs
```

Generation runs entirely on the local machine with the project's installed dependencies. It preserves the original Tripo attribution, AI label, artwork, skeleton and motion curves. It appends twenty takes for reaching, struggling, recovering, falling and crawling. Each take starts from the same rig controller as the web game. Gameplay still controls the timing and direction of impacts in the native room.

The index buffers use the same partitions as `shared/actors/infected-segments.js`. Material 0 is the torso. Materials 1 through 4 are the left arm, right arm, left leg and right leg. Materials 5 through 8 cover the corresponding cut edges. The mutant also uses 9 for the shoulder growths and 10 for the growths on the forearm. Keep this order in sync with `spawn/native/walker.js`. The side bits are 1, 2, 4 and 8 in that same order.

The original triangle indices remain embedded for provenance. The new primitives reference the partitioned indices, so a glTF validator can report informational unused accessors for the original indices.
