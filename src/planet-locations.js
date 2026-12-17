// Illustrative reference temperatures in °C, not forecasts or engineering ratings.
// Columns: location ID, label, high Sun, low Sun, below the horizon.
const profiles = {
  mercury: [
    ['caloris', 'Caloris Basin', 400, 140, -170],
    ['rembrandt', 'Rembrandt Basin', 375, 120, -165],
    ['beethoven', 'Beethoven Basin', 350, 105, -160],
    ['tolstoj', 'Tolstoj Basin', 390, 125, -170],
    ['northern_plains', 'Northern Volcanic Plains', 270, 75, -175],
    ['south_polar_rim', 'South Polar Rim', 105, -40, -180],
  ],
  venus: [
    ['aphrodite', 'Aphrodite Terra', 455, 454, 453],
    ['ishtar', 'Ishtar Terra', 439, 438, 437],
    ['beta', 'Beta Regio', 451, 450, 449],
    ['eistla', 'Eistla Regio', 459, 458, 457],
    ['atlanta', 'Atlanta Planitia', 471, 470, 469],
    ['guinevere', 'Guinevere Planitia', 468, 467, 466],
  ],
  earth: [
    ['lisbon', 'Lisbon, Portugal (Europe)', 24, 19, 15],
    ['cairo', 'Cairo, Egypt (Africa)', 35, 29, 22],
    ['quebec_city', 'Québec City, Canada (North America)', 18, 12, 7],
    ['quito', 'Quito, Ecuador (South America)', 21, 16, 10],
    ['tokyo', 'Tokyo, Japan (Asia)', 26, 22, 18],
    ['hobart', 'Hobart, Australia (Oceania)', 19, 13, 9],
  ],
  mars: [
    ['gale', 'Gale Crater', -5, -42, -77],
    ['jezero', 'Jezero Crater', -12, -48, -83],
    ['elysium', 'Elysium Planitia', 0, -38, -75],
    ['hellas', 'Hellas Planitia', -17, -48, -79],
    ['olympus', 'Olympus Mons Flank', -35, -64, -100],
    ['planum_boreum', 'Planum Boreum', -51, -82, -112],
  ],
  jupiter: [
    ['equatorial_zone', 'Equatorial Zone', -142, -143, -144],
    ['north_equatorial_belt', 'North Equatorial Belt', -137, -138, -139],
    ['south_equatorial_belt', 'South Equatorial Belt', -138, -139, -140],
    ['great_red_spot', 'Great Red Spot Perimeter', -149, -150, -151],
    ['north_temperate_zone', 'North Temperate Zone', -145, -146, -147],
    ['south_polar_region', 'South Polar Region', -151, -152, -153],
  ],
  saturn: [
    ['equatorial_zone', 'Equatorial Zone', -174, -175, -176],
    ['north_equatorial_belt', 'North Equatorial Belt', -172, -173, -174],
    ['south_equatorial_belt', 'South Equatorial Belt', -173, -174, -175],
    ['north_hexagon', 'North Polar Hexagon', -182, -183, -184],
    ['south_polar_vortex', 'South Polar Vortex', -176, -177, -178],
    ['south_temperate_zone', 'South Temperate Zone', -179, -180, -181],
  ],
  uranus: [
    ['equatorial_zone', 'Equatorial Cloud Deck', -195, -196, -197],
    ['north_polar_cap', 'North Polar Cap', -191, -192, -193],
    ['south_polar_cap', 'South Polar Cap', -198, -199, -200],
    ['northern_midlatitudes', 'Northern Midlatitude Clouds', -193, -194, -195],
    ['southern_midlatitudes', 'Southern Midlatitude Clouds', -196, -197, -198],
    ['south_collar', 'Southern Bright Collar', -194, -195, -196],
  ],
  neptune: [
    ['equatorial_zone', 'Equatorial Cloud Deck', -201, -202, -203],
    ['north_storm_belt', 'Northern Storm Belt', -198, -199, -200],
    ['south_storm_belt', 'Southern Storm Belt', -197, -198, -199],
    ['north_polar_region', 'North Polar Region', -203, -204, -205],
    ['south_polar_vortex', 'South Polar Vortex', -193, -194, -195],
    ['south_temperate_zone', 'South Temperate Clouds', -200, -201, -202],
  ],
};

const locations = new Map(Object.entries(profiles).map(([planetId, entries]) => [planetId,
  Object.freeze(entries.map(([id, name, high_sun, low_sun, below_horizon]) => Object.freeze({
    id, name, temperatures: Object.freeze({ high_sun, low_sun, below_horizon }),
  }))),
]));

export function getPlanetLocations(planetId) {
  return locations.get(planetId) ?? [];
}

export function getPlanetLocation(planetId, locationId) {
  return getPlanetLocations(planetId).find(location => location.id === locationId);
}
