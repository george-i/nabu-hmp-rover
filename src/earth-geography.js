// Terrain, wildlife and look of each Earth test site, loosely modelled on the real place.
// Terrain distances are in 180-unit range coordinates (scaled to the range size at build time).
// Every site has a river, at least one lake and a mountain; the start pad and forward trail stay clear of them.
export const defaultGeography = {
  base: 4, hills: 3, dunes: 0,
  ridge: { amp: 15, z: -57, width: 20 },
  lake: { x: 11, z: -11, rx: 34, rz: 27, depth: 13 },
  river: null, rivers: [], lakes: [], peaks: [], coast: null, walls: null,
};

const noLake = { x: 0, z: 0, rx: 1, rz: 1, depth: 0 };
const meteors = { type: 'meteors', count: 2, color: '#fff1d6', interval: [10, 25] };
const rain = (count, velocity, opacity = 0.35) => ({ type: 'precipitation', count, color: '#b9d0e8', length: 1.6, width: 0.015, velocity, opacity });

const sites = {
  // Tagus estuary, a Tagus tributary, a coastal lagoon and the Sintra hills.
  lisbon: {
    geography: {
      hills: 4.5, ridge: { amp: 8, z: -60, width: 28 }, lake: { x: 42, z: 5, rx: 38, rz: 105, depth: 14 },
      rivers: [{ x: -75, width: 4, depth: 9, wiggle: 5 }],
      lakes: [{ x: 68, z: -62, rx: 13, rz: 11, depth: 12 }],
      peaks: [{ x: -58, z: -72, amp: 18, radius: 12 }],
    },
    palette: { sky: '#b5d8ea', water: '#2f78a0', grass: '#8a9a55', shore: '#d8c690', rock: '#8b8574', trees: '#55702f' },
    forest: { density: 0.35, coniferShare: 0.5 },
    weather: [meteors],
    animals: { ground: { kind: 'deer', count: 12, color: '#a98258' }, birds: { count: 14, color: '#f2f2ee' }, extra: { kind: 'sheep', count: 10, color: '#e8e2d2' } },
  },
  // Nile valley with Fayum-style oasis lake, a canal, dunes and the Mokattam heights.
  cairo: {
    geography: {
      hills: 1.2, dunes: 2.4, ridge: { amp: 10, z: -58, width: 16 }, lake: noLake,
      river: { x: 40, width: 9, depth: 9, wiggle: 6 },
      rivers: [{ x: 72, width: 3, depth: 8, wiggle: 3, phase: 2 }],
      lakes: [{ x: -62, z: -42, rx: 17, rz: 12, depth: 10 }],
      peaks: [{ x: -66, z: -66, amp: 22, radius: 13 }],
    },
    palette: { sky: '#d9cdb0', water: '#4f8c8a', grass: '#c9a96a', shore: '#dcc189', rock: '#a58c68', trees: '#6d7d3a' },
    forest: { density: 0.04, coniferShare: 0 },
    weather: [{ type: 'precipitation', count: 320, color: '#d8b98a', length: 1.2, width: 0.02, velocity: [6, -0.4, 1.5], opacity: 0.25 }, meteors],
    animals: { ground: { kind: 'camel', count: 12, color: '#c2a06c' }, birds: { count: 14, color: '#2b2b2b' }, extra: { kind: 'goat', count: 8, color: '#8d7358' } },
  },
  // St Lawrence river, a Laurentian lake, the Cap Diamant bluff and distant mountains.
  quebec_city: {
    geography: {
      hills: 4, ridge: { amp: 22, z: -42, width: 14 }, lake: noLake,
      river: { x: 42, width: 17, depth: 10, wiggle: 7 },
      rivers: [{ x: -72, width: 3.5, depth: 9, wiggle: 4, phase: 1 }],
      lakes: [{ x: -60, z: -48, rx: 16, rz: 11, depth: 11 }],
      peaks: [{ x: 28, z: -76, amp: 28, radius: 15 }, { x: -20, z: -82, amp: 24, radius: 13 }],
    },
    palette: { sky: '#9fb8c8', water: '#31586f', grass: '#4f6a40', shore: '#8d8a74', rock: '#6d7178', trees: '#1f4030' },
    forest: { density: 1, coniferShare: 0.9 },
    weather: [{ type: 'precipitation', count: 650, color: '#ffffff', length: 0.14, width: 0.06, velocity: [0.8, -2.4, 0.5], opacity: 0.75 }, meteors],
    animals: { ground: { kind: 'moose', count: 12, color: '#4a3a2e' }, birds: { count: 12, color: '#3a3f46' }, extra: { kind: 'deer', count: 8, color: '#8a6a48' } },
  },
  // Andean basin with a crater lake, a mountain stream and the Pichincha volcano.
  quito: {
    geography: {
      base: 6, hills: 3.4, ridge: { amp: 30, z: -55, width: 24 }, lake: noLake, walls: { amp: 26, start: 52 },
      rivers: [{ x: 32, width: 4.5, depth: 13, wiggle: 4 }],
      lakes: [{ x: 8, z: 62, rx: 12, rz: 10, depth: 14 }],
      peaks: [{ x: -12, z: -76, amp: 42, radius: 14 }],
    },
    palette: { sky: '#8fc3e6', water: '#2d6f8e', grass: '#6f9448', shore: '#b9a272', rock: '#7a6f63', trees: '#3f6636' },
    forest: { density: 0.45, coniferShare: 0.3 },
    weather: [rain(180, [1, -12, 0.5], 0.3), meteors],
    animals: { ground: { kind: 'llama', count: 14, color: '#d8c7a6' }, birds: { count: 10, color: '#1f1f23' }, extra: { kind: 'deer', count: 6, color: '#8f6b4a' } },
  },
  // Tokyo Bay, the Sumida river, an inland lake and Mount Fuji.
  tokyo: {
    geography: {
      hills: 2, ridge: { amp: 9, z: -60, width: 26 }, lake: noLake, coast: { x: 42, depth: 12 },
      rivers: [{ x: -72, width: 4.5, depth: 9, wiggle: 4 }],
      lakes: [{ x: 18, z: -58, rx: 15, rz: 10, depth: 12 }],
      peaks: [{ x: -16, z: -78, amp: 36, radius: 16 }],
    },
    palette: { sky: '#b4c4cc', water: '#3a6f8c', grass: '#5f8a45', shore: '#b8aa86', rock: '#767a72', trees: '#2e5a36' },
    forest: { density: 0.9, coniferShare: 0.5 },
    weather: [rain(700, [1.5, -16, 0.8], 0.4), meteors],
    animals: { ground: { kind: 'deer', count: 12, color: '#9a6f4a' }, birds: { count: 16, color: '#f4f4f0' }, extra: { kind: 'tanuki', count: 8, color: '#6f5b48' } },
  },
  // Derwent estuary, the Huon river, a highland tarn and the Mount Wellington massif.
  hobart: {
    geography: {
      hills: 3.6, ridge: { amp: 36, z: -58, width: 26 }, lake: { x: 48, z: 8, rx: 40, rz: 95, depth: 14 },
      rivers: [{ x: -73, width: 4, depth: 9, wiggle: 5, phase: 3 }],
      lakes: [{ x: -52, z: -50, rx: 13, rz: 10, depth: 12 }],
      peaks: [{ x: 14, z: -80, amp: 26, radius: 12 }],
    },
    palette: { sky: '#a3c3d4', water: '#2b6783', grass: '#5b7a47', shore: '#c2b58a', rock: '#70756c', trees: '#274c38' },
    forest: { density: 0.8, coniferShare: 0.6 },
    weather: [rain(350, [1, -13, 0.6], 0.32), meteors],
    animals: { ground: { kind: 'wallaby', count: 14, color: '#8a7058' }, birds: { count: 12, color: '#e9e9e4' }, extra: { kind: 'wombat', count: 6, color: '#4e4238' } },
  },
};

export function earthSiteIds() {
  return Object.keys(sites);
}

export function applyEarthGeography(config, locationId) {
  const site = sites[locationId];
  if (!site) return config;
  const { weather, palette, forest, geography, waterLevel, animals } = site;
  return {
    ...config, ...palette, ...forest, weather, animals,
    waterLevel: waterLevel ?? config.waterLevel,
    geography: { ...defaultGeography, ...geography },
  };
}
