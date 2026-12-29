# F-35 Strike

A browser flight-combat game. Everything (world, aircraft, textures, sound) is generated in code with Three.js.

- **Build:** `npm install`, then `npm run build`. This writes `dist/index.html`, a single file that also works offline in Chrome or Edge.
- **Develop:** `npm run dev` and open http://localhost:8135. Each page load rebuilds.
- **Host:** import the repository in Vercel. `vercel.json` already holds the build settings.

| File | Contents |
|---|---|
| `src/gen.js` | World height field, biomes, roads, material textures, noise |
| `src/terrain.js` `src/water.js` `src/sky.js` `src/trees.js` | Landscape rendering |
| `src/post.js` | Ambient occlusion, clouds, light shafts, motion blur, bloom, colour grade |
| `src/jet.js` `src/flight.js` `src/cockpit.js` | F-35 model, flight physics, cockpit |
| `src/combat.js` `src/fx.js` | Weapons, enemies, damage, particles, tracks and craters |
| `src/places.js` `src/layout.js` | Airport, carrier, town, and where everything is |
| `src/main.js` | Game loop, cameras, menu |

Add `?test` to the address for a paused loop with test helpers (`sim`, `fast`, `aim`), or `?cold` to time first-run shader compilation.
