import { captureBuild, componentGroups } from './build-compatibility.js';
import { getSunPosition } from './solar-conditions.js';
import { getPlanetLocation } from './planet-locations.js';

export const WORKFLOW_STORAGE_KEY = 'nabu-rover.simulation-workflows.v1';

export function buildParts(build) {
  return componentGroups.map(group => {
    const part = group.components.find(component => component.id === build[group.id]);
    return { id: part.id, group: group.name, name: part.name };
  });
}

export function describePlanetWorkflow(workflow, t = (source, values) => source.replace('{planet}', () => values?.planet)) {
  const values = { planet: t(workflow.planetName) };
  return {
    title: t('{planet} rover test', values),
    trigger: t('An engineer wants to qualify the current rover build on {planet}.', values),
    stopConditions: t('Stop on a reported failure, manual end, or completion. Review the log before retrying.'),
    expectedOutcome: t('The cockpit reports a pass at 1,000 m without a failure. Qualification applies only to {planet}.', values),
  };
}

function planetWorkflow({ planetId, planetName, rangeName, sunPosition, locationId, build = null, fuelCostUsd, failureCostUsd, coinsCollected }) {
  const id = `${planetId}_rover_test`;
  const { title, trigger, stopConditions, expectedOutcome } = describePlanetWorkflow({ planetName });
  return {
    id,
    title,
    version: `${id}_2026_12_16_01_00`,
    planetId,
    planetName,
    rangeName,
    locationId: getPlanetLocation(planetId, locationId)?.id ?? null,
    sunPosition: getSunPosition(sunPosition)?.id ?? null,
    build,
    fuelCostUsd: Number.isSafeInteger(fuelCostUsd) && fuelCostUsd >= 0 ? fuelCostUsd : null,
    ...(Number.isSafeInteger(failureCostUsd) && failureCostUsd > 0 ? { failureCostUsd } : {}),
    ...(Number.isSafeInteger(coinsCollected) && coinsCollected > 0 ? { coinsCollected } : {}),
    trigger,
    inputs: ['Planet location', 'Sun position relative to the local horizon', 'Rover component selection'],
    steps: [
      'select_planet',
      'select_location',
      'set_sun_position',
      'review_rover_components',
      'confirm_start',
      'run_simulation',
      'verify_result',
    ],
    stopConditions,
    expectedOutcome,
  };
}

export function recordPlanetWorkflow(workflows, planet, sunPosition, build, locationId, fuelCostUsd) {
  const existing = workflows.find(workflow => workflow.planetId === planet.id);
  // Ordinary runs may fill a missing legacy snapshot, but must not overwrite saved components.
  const selection = existing?.build ?? (build ? captureBuild(build) : null);
  const next = planetWorkflow({ planetId: planet.id, planetName: planet.name, rangeName: planet.environment.name,
    sunPosition, locationId: locationId ?? existing?.locationId, build: selection, fuelCostUsd: existing ? existing.fuelCostUsd : fuelCostUsd, failureCostUsd: existing?.failureCostUsd, coinsCollected: existing?.coinsCollected });
  if (existing && existing.sunPosition === next.sunPosition && existing.locationId === next.locationId && existing.build === selection) return workflows;
  return existing ? workflows.map(workflow => workflow === existing ? next : workflow) : [next, ...workflows];
}

export function uniquePlanetWorkflows(records) {
  const byPlanet = new Map();
  for (const record of records) {
    if (typeof record?.planetId !== 'string' || !/^[a-z]+(?:_[a-z]+)*$/.test(record.planetId) ||
      typeof record.planetName !== 'string' || typeof record.rangeName !== 'string' || byPlanet.has(record.planetId)) continue;
    let build = null;
    if (record.build) {
      try { build = captureBuild(record.build); } catch { /* Keep the workflow if its saved build no longer validates. */ }
    }
    byPlanet.set(record.planetId, planetWorkflow({ ...record, build }));
  }
  return [...byPlanet.values()];
}

export function loadSimulationWorkflows(storage) {
  try {
    storage ??= globalThis.localStorage;
    const raw = storage.getItem(WORKFLOW_STORAGE_KEY);
    const records = JSON.parse(raw);
    if (!Array.isArray(records)) return [];
    const workflows = uniquePlanetWorkflows(records);
    const normalized = JSON.stringify(workflows);
    if (normalized !== raw) {
      try { storage.setItem(WORKFLOW_STORAGE_KEY, normalized); } catch { /* Keep the migrated view if storage is read-only. */ }
    }
    return workflows;
  } catch {
    return [];
  }
}

export function saveSimulationWorkflows(storage, workflows) {
  storage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(uniquePlanetWorkflows(workflows)));
}
