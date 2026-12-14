# First-person assets

The checked-in GLBs and `poses.json` are a matched set. The Spawn packer reads those files directly. A normal build needs no model export. Each of the eight items has one first-person pose and one lightweight world copy. Six more assets supply shared hand, sleeve and shove poses. Each of the five reloading items also has two independently animated inserts with embedded paint palettes. A completed exchange alternates the visible finish.

To review an art change, run `npm run dev` from the repository root and open `/spawn/arms/export.html` on that server. Download the 32 GLBs and `poses.json` to a scratch directory. Check that all 33 files arrived, since browsers can limit multiple downloads. Compare the changed meshes and their matching pose entries together. After copying the intended changes, run `npm run test:spawn` and `npm run spawn -- plan`.

## Comparing exports

- Three.js encodes texture PNGs asynchronously. Completion order can change the order of embedded image buffers and their offsets. Compare each image through its glTF image reference. The same vertices and texture pixels can produce a different file hash.
- Browser and OS versions can affect canvas lettering, PNG compression and the last decimals of rotations. Record the browser and OS when reviewing a new export.
- The checked-in `shove.glb` retains the earlier two-palm pose, its 58° metadata and the original materials without normal maps. A fresh export samples the current 66.5° pose with normal maps. Keep the existing model and its pose entry together unless intentionally updating that animation.

Spawn stores assets by content hash. Review the plan before syncing so that incidental binary differences do not replace approved assets.
