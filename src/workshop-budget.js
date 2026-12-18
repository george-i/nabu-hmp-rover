import { loadSimulationWorkflows, recordPlanetWorkflow, uniquePlanetWorkflows } from './simulation-workflows.js';
import { componentPricesUsd } from './build-compatibility.js';

export const WORKSHOP_STORAGE_KEY = 'nabu-rover.workshop.v1';
export const STARTING_BUDGET_USD = 250000;
export const fuelPricesUsd = Object.freeze({ electric: 15000, gas: 25000, nuclear: 45000, gasoline: 10000 });

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatUsd = value => usd.format(value);

export const COIN_VALUE_USD = 5000;

export function getWorkshopBudget(workflows, purchases = []) {
  return STARTING_BUDGET_USD - purchases.reduce((total, id) => total + (componentPricesUsd.get(id) ?? 0), 0) +
    workflows.reduce((total, workflow) =>
      total - (workflow.fuelCostUsd ?? 0) - (workflow.failureCostUsd ?? 0) + (workflow.coinsCollected ?? 0) * COIN_VALUE_USD, 0);
}

export const workshopBudget = workshop => getWorkshopBudget(workshop.workflows, workshop.purchases);

// Free components are always owned; anything else must have been bought once, after which it can be reused in any build.
export const ownsComponent = (workshop, componentId) =>
  componentPricesUsd.has(componentId) && (componentPricesUsd.get(componentId) === 0 || (workshop.purchases ?? []).includes(componentId));

export function purchaseComponent(workshop, componentId) {
  const price = componentPricesUsd.get(componentId);
  if (!Number.isSafeInteger(price) || ownsComponent(workshop, componentId)) return null;
  if (price > workshopBudget(workshop)) return null;
  return { ...workshop, purchases: [...(workshop.purchases ?? []), componentId] };
}

// Coins respawn every simulation, so each pickup pays again; only the running count is stored.
export function collectCoin(workshop, { planetName }) {
  const target = workshop.workflows.find(workflow => workflow.planetName === planetName);
  if (!target) return workshop;
  return { ...workshop, workflows: workshop.workflows.map(workflow => workflow === target ? { ...workflow, coinsCollected: (workflow.coinsCollected ?? 0) + 1 } : workflow) };
}

// A failed run burns its fuel: charge the fuel price to that planet's workflow, never beyond the remaining budget.
export function chargeFailedRun(workshop, { planetName, fuelId }) {
  const price = fuelPricesUsd[fuelId];
  const target = workshop.workflows.find(workflow => workflow.planetName === planetName);
  if (!target || !Number.isSafeInteger(price)) return workshop;
  const charge = Math.min(price, Math.max(0, workshopBudget(workshop)));
  if (!charge) return workshop;
  return { ...workshop, workflows: workshop.workflows.map(workflow => workflow === target ? { ...workflow, failureCostUsd: (workflow.failureCostUsd ?? 0) + charge } : workflow) };
}

export function getWorkflowFuelCost(workflows, planetId, fuelId) {
  return workflows.some(workflow => workflow.planetId === planetId) ? 0 : fuelPricesUsd[fuelId];
}

export function prepareWorkshopRun(workshop, planet, sunPosition, build, locationId) {
  const cost = getWorkflowFuelCost(workshop.workflows, planet.id, build.fuel);
  const budget = workshopBudget(workshop);
  if (!Number.isSafeInteger(cost) || (cost > 0 && (budget <= 0 || cost > budget))) return null;
  const workflows = recordPlanetWorkflow(workshop.workflows, planet, sunPosition, build, locationId, cost);
  if (workflows === workshop.workflows) return workshop;
  return { ...workshop, workflows };
}

export function loadWorkshop(storage) {
  try {
    storage ??= globalThis.localStorage;
    const saved = JSON.parse(storage.getItem(WORKSHOP_STORAGE_KEY));
    if (Array.isArray(saved?.workflows)) {
      const purchases = Array.isArray(saved.purchases)
        ? [...new Set(saved.purchases.filter(id => componentPricesUsd.get(id) > 0))] : [];
      return { workflows: uniquePlanetWorkflows(saved.workflows), purchases };
    }
  } catch { /* An unavailable or malformed store must not prevent setup. */ }
  return { workflows: loadSimulationWorkflows(storage), purchases: [] };
}

export function saveWorkshop(storage, { workflows, purchases = [] }) {
  storage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify({ workflows, purchases }));
}
