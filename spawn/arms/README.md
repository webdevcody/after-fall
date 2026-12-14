# First-person assets

The checked-in GLBs and `poses.json` are a matched set. The Spawn packer reads those files directly. A normal build needs no model export. Each of the eight items has one first-person pose and one lightweight world copy. Six more assets supply shared hand, sleeve and shove poses. Each of the five reloading items also has two independently animated inserts with embedded paint palettes. A completed exchange alternates the visible finish.

To review an art change, run `npm run dev` from the repository root and open `/spawn/arms/export.html` on that server. Download the 32 GLBs and `poses.json` to a scratch directory. Check that all 33 files arrived, since browsers can limit multiple downloads. Compare the changed meshes and their matching pose entries together. After copying the intended changes, run `npm run test:spawn` and `npm run spawn -- plan`.

## Rebuilding the original artwork

Each [prop module](../../shared/models/props/) draws the high-detail foreground and the miniature used in the arena. The standalone renderer builds them directly. The native exporter uses those same functions and bakes the miniatures’ painted colors to embedded PNG palettes.

Some authored details are baked ahead of time. Each matching script in [tools/props](../../tools/props/) writes a compact `<id>.mesh.js` file. These are generated from local code with Blender 4.2.3 LTS. No source scene or external model download is needed.

To rebuild a changed surface, run the corresponding script from the repository root, for example

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/props/ak.py
```

Use your Blender executable path if it is not on PATH. Review that module before opening the exporter. Copy the affected `<id>.glb` and `<id>-world.glb` with just their two matching entries from `poses.json`. Retain all unchanged pose entries and attachments. The foreground pivot and orientation keep the animated hands and separate inserts registered across the two renderers. Run `npm test` to check the projections, exchange timing, geometry and pickup palettes.

## Comparing exports

- Three.js encodes texture PNGs asynchronously. Completion order can change the order of embedded image buffers and their offsets. Compare each image through its glTF image reference. The same vertices and texture pixels can produce a different file hash.
- Browser and OS versions can affect canvas lettering, PNG compression and the last decimals of rotations. Record the browser and OS when reviewing a new export.
- The checked-in `shove.glb` retains the earlier two-palm pose, its 58° metadata and the original materials without normal maps. A fresh export samples the current 66.5° pose with normal maps. Keep the existing model and its pose entry together unless intentionally updating that animation.

Spawn stores assets by content hash. Review the plan before syncing so that incidental binary differences do not replace approved assets.
