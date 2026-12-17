import { loadSimulationWorkflows, recordPlanetWorkflow, uniquePlanetWorkflows } from './simulation-workflows.js';

export const WORKSHOP_STORAGE_KEY = 'nabu-rover.workshop.v1';
export const STARTING_BUDGET_USD = 250000;
export const fuelPricesUsd = Object.freeze({ electric: 15000, gas: 25000, nuclear: 45000, gasoline: 10000 });

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatUsd = value => usd.format(value);

export function getWorkshopBudget(workflows) {
  return STARTING_BUDGET_USD - workflows.reduce((total, workflow) => total + (workflow.fuelCostUsd ?? 0), 0);
}

export function getWorkflowFuelCost(workflows, planetId, fuelId) {
  return workflows.some(workflow => workflow.planetId === planetId) ? 0 : fuelPricesUsd[fuelId];
}

export function prepareWorkshopRun(workshop, planet, sunPosition, build, locationId) {
  const cost = getWorkflowFuelCost(workshop.workflows, planet.id, build.fuel);
  if (!Number.isSafeInteger(cost) || (cost > 0 && cost > getWorkshopBudget(workshop.workflows))) return null;
  const workflows = recordPlanetWorkflow(workshop.workflows, planet, sunPosition, build, locationId, cost);
  if (workflows === workshop.workflows) return workshop;
  return { workflows };
}

export function loadWorkshop(storage) {
  try {
    storage ??= globalThis.localStorage;
    const saved = JSON.parse(storage.getItem(WORKSHOP_STORAGE_KEY));
    if (Array.isArray(saved?.workflows)) {
      return { workflows: uniquePlanetWorkflows(saved.workflows) };
    }
  } catch { /* An unavailable or malformed store must not prevent setup. */ }
  return { workflows: loadSimulationWorkflows(storage) };
}

export function saveWorkshop(storage, { workflows }) {
  storage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify({ workflows }));
}
