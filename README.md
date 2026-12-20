# Connection Machine CM-2 in WebXR

A life-sized Thinking Machines CM-2 in a plausible 1987 research lab, viewable in a web browser, in VR, and in AR passthrough on Meta Quest headsets.

![The CM-2 in the research lab](assets/preview.png)

## View it

- **Meta Quest:** open the site in the Meta Quest Browser and select **Enter VR** or **View in your room (AR)**. AR requires a headset with passthrough (Quest 3, Quest 3S, or Quest Pro; Quest 2 shows black-and-white passthrough).
- **Desktop or phone:** open the site in any current browser to orbit the model.

## Controls

| Mode | Control |
|------|---------|
| Desktop | Drag to orbit, scroll to zoom, right-drag to pan. W/S or ↑/↓ to walk, A/D to sidestep, Q/E or ←/→ to turn, R to reset. |
| VR | Left thumbstick to walk, right thumbstick to snap-turn, trigger at the floor to teleport, A or X to show or hide the room. |
| AR | Trigger (or pinch) at the floor to place the machine, right thumbstick to rotate it. |

## How it works

Use the exhibit menu or a numbered marker for information and original Vision Pro narration. In VR or AR, select a marker with the controller and use the buttons on the floating card. The lab terminal cycles the original Star Lisp listing and Game of Life generations. Its exhibit also lets you step through the generations manually.

- `index.html` and `main.js` use [three.js](https://threejs.org/) 0.187 from a CDN, so the site has no build step.
- `assets/cm2_lab.glb` is exported from the same v11 scene as the Vision Pro app's USDZ. The room uses its baked lighting as unlit textures. The cabinet keeps physically based materials and is lit in real time, so it also looks right in passthrough.
- `assets/cm2_leds.bin` is the 240-frame LED animation shared with the Vision Pro app (512 bytes per frame, LSB-first). `main.js` plays it at 12 updates per second by writing a 64 x 64 state texture.

## Rebuild the model

1. Render the typography posters, then apply the room's baked lighting to them. Both scripts use Node.js with `playwright-core` and `sharp`.

   ```console
   node tools/posters/posters.js
   set GAIN_SCALE=0.45
   node tools/posters/lit_posters.js
   ```

2. Export the GLB from the v11 USDZ with Blender 5.3, replacing the poster artwork:

   ```console
   blender -b --factory-startup --python tools/export_glb.py -- CM2_Research_Lab_VisionPro.usdz cm2_lab_raw.glb posters
   ```

3. Compress it with [glTF Transform](https://gltf-transform.dev/) without flattening the `Machine` and `Environment` hierarchy that the page depends on:

   ```console
   gltf-transform dedup cm2_lab_raw.glb s1.glb
   gltf-transform prune s1.glb s2.glb --keep-leaves true
   gltf-transform webp s2.glb s3.glb --quality 86 --effort 70
   gltf-transform meshopt s3.glb assets/cm2_lab.glb --level medium
   ```

## Status

Possible next steps include KTX2 texture compression to reduce GPU memory and hit-test placement on real surfaces.
