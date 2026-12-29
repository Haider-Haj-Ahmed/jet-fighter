// Fixed places in the world. Metres; +x east, +z south, y up.
export const WORLD = 48000;
export const AIRFIELD = { x: 5200, z: 8600, len: 3000, wid: 50 };
export const CARRIER = { x: 17600, z: 14600 };
export const BASES = [
  { name: 'FALCON RIDGE', x: -6200, z: 5200, rot: 0.3 },
  { name: 'DRY LAKE', x: -11000, z: -1500, rot: -0.2 },
  { name: 'NORTH DEPOT', x: 1500, z: -3600, rot: 0.15 },
  { name: 'EAST HARBOR', x: 11000, z: -1200, rot: 0.5 },
];
export const TOWN = { x: -700, z: 6200 };
// Areas that get flattened: x, z, half-x, half-z, rotation
export const PADS = [
  [AIRFIELD.x, AIRFIELD.z, 620, 1850, 0],
  ...BASES.map(b => [b.x, b.z, 330, 330, b.rot]),
  [TOWN.x, TOWN.z, 420, 420, 0],
];
export const ROADS = [
  [[-6200, 5200], [-4700, 5900], [-2600, 5700], [-700, 6200], [1500, 6900], [3300, 7600], [4650, 7900]],
  [[-6200, 5200], [-7700, 3700], [-8900, 1700], [-9800, 100], [-11000, -1500]],
  [[-700, 6200], [-900, 4100], [-100, 1900], [500, -600], [1500, -3600]],
  [[1500, -3600], [4200, -3100], [6500, -1700], [8800, -1900], [11000, -1200]],
];
