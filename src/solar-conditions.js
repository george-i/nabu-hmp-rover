export const DEFAULT_SUN_POSITION = 'high_sun';

export const sunPositions = Object.freeze([
  Object.freeze({ id: 'high_sun', label: 'High Sun', elevation: 70, azimuth: 180, directLight: 1, ambientLight: 1,
    description: 'Bright daylight. No additional solar visibility hazard.' }),
  Object.freeze({ id: 'low_sun', label: 'Low Sun', elevation: 8, azimuth: 270, directLight: 0.65, ambientLight: 0.62,
    hazard: 'solar_glare', description: 'Long shadows and sustained glare can blind an optical camera.' }),
  Object.freeze({ id: 'below_horizon', label: 'Below the horizon', elevation: -18, azimuth: 90, directLight: 0, ambientLight: 0.18,
    hazard: 'low_light', description: 'No direct sunlight. An optical camera can lose the terrain in darkness.' }),
]);

export function getSunPosition(id) {
  return sunPositions.find(position => position.id === id);
}

export function describeSunPosition(position, t) {
  if (t) return t('{label} ({elevation}° elevation, {azimuth}° azimuth)', { ...position, label: t(position.label) });
  return `${position.label} (${position.elevation}° elevation, ${position.azimuth}° azimuth)`;
}

export function sunDirection({ elevation, azimuth }) {
  const altitude = elevation * Math.PI / 180;
  const bearing = azimuth * Math.PI / 180;
  const horizontal = Math.cos(altitude);
  return [Math.sin(bearing) * horizontal, Math.sin(altitude), Math.cos(bearing) * horizontal];
}
