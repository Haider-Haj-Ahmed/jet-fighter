# F-35 Strike

A browser flight-combat game for computers and phones. Everything (world, aircraft, textures, sound) is generated in code with Three.js.

- **Build:** `npm install`, then `npm run build`. This writes `dist/index.html`, a single file that also works offline in Chrome or Edge.
- **Develop:** `npm run dev` and open http://localhost:8135. Each page load rebuilds.
- **Host:** import the repository in Vercel. `vercel.json` already holds the build settings.

## Controls

- **Computer:** mouse or keyboard. The menu lists every key. A gamepad also works.
- **Phone, stick and buttons:** the left thumb steers with an on-screen stick, the right thumb fires. The jet cruises by itself: hold the up arrows for boost, the down arrows to slow down.
- **Both phone modes:** tap an enemy to target it. FIRE uses whichever weapon is selected. Gear and wheel brakes are automatic. FLARE and CAM appear only when they are useful.
- **Phone, tilt and buttons:** lean the phone left or right to turn, back to climb, forward to dive. The slider is the throttle, and the crosshair button makes the current angle level. Motion sensors need an https address, which Vercel provides.

| File | Contents |
|---|---|
| `src/gen.js` | World height field, biomes, roads, material textures, noise |
| `src/terrain.js` `src/water.js` `src/sky.js` `src/trees.js` | Landscape rendering |
| `src/post.js` | Ambient occlusion, clouds, light shafts, motion blur, bloom, colour grade |
| `src/jet.js` `src/flight.js` `src/cockpit.js` | F-35 model, flight physics, cockpit |
| `src/combat.js` `src/fx.js` | Weapons, enemies, damage, particles, tracks and craters |
| `src/places.js` `src/layout.js` | Airport, carrier, town, and where everything is |
| `src/input.js` `src/touch.js` | Keyboard, mouse and gamepad; phone stick, tilt and buttons |
| `src/main.js` | Game loop, cameras, menu |

Add `?touch` to the address to see the phone controls on a computer, `?test` for a paused loop with test helpers (`sim`, `fast`, `aim`), or `?cold` to time first-run shader compilation.
