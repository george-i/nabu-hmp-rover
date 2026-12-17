import assert from 'node:assert/strict';
import test from 'node:test';
import { componentGroups, defaultBuild } from '../src/build-compatibility.js';
import { recordPlanetWorkflow, saveSimulationWorkflows } from '../src/simulation-workflows.js';
import { fuelPricesUsd, getWorkshopBudget, loadWorkshop, prepareWorkshopRun, saveWorkshop,
  STARTING_BUDGET_USD, WORKSHOP_STORAGE_KEY } from '../src/workshop-budget.js';

const earth = { id: 'earth', name: 'Earth', environment: { name: 'Cedar Lake' } };
const mars = { id: 'mars', name: 'Mars', environment: { name: 'Dunes' } };
const emptyWorkshop = { workflows: [] };
const nuclearBuild = { ...defaultBuild, engine: 'sealed_drive', fuel: 'nuclear' };

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('the first run charges its selected fuel once, while repeat runs keep the originally paid charge', () => {
  const first = prepareWorkshopRun(emptyWorkshop, earth, 'high_sun', defaultBuild, 'lisbon');
  assert.equal(getWorkshopBudget(first.workflows), STARTING_BUDGET_USD - fuelPricesUsd.electric);
  assert.equal(first.workflows[0].fuelCostUsd, fuelPricesUsd.electric);
  const repeat = prepareWorkshopRun(first, earth, 'low_sun', nuclearBuild, 'cairo');
  assert.equal(getWorkshopBudget(repeat.workflows), getWorkshopBudget(first.workflows));
  assert.equal(repeat.workflows.length, 1);
  assert.equal(repeat.workflows[0].locationId, 'cairo');
  assert.equal(repeat.workflows[0].fuelCostUsd, fuelPricesUsd.electric);
  assert.equal(repeat.workflows[0].build.fuel, 'electric');
});

test('insufficient funds block a new workflow but a paid workflow can be reused with no balance', () => {
  const charge = STARTING_BUDGET_USD - fuelPricesUsd.electric;
  const withoutFunds = { workflows: recordPlanetWorkflow([], earth, 'high_sun', defaultBuild, 'lisbon', charge + 1) };
  assert.equal(prepareWorkshopRun(withoutFunds, mars, 'high_sun', defaultBuild, 'jezero'), null);
  assert.equal(withoutFunds.workflows.length, 1);
  const withExactFunds = { workflows: recordPlanetWorkflow([], earth, 'high_sun', defaultBuild, 'lisbon', charge) };
  const exact = prepareWorkshopRun(withExactFunds, mars, 'high_sun', defaultBuild, 'jezero');
  assert.equal(getWorkshopBudget(exact.workflows), 0);
  assert.equal(prepareWorkshopRun(exact, mars, 'high_sun', defaultBuild, 'jezero'), exact);
});

test('legacy workflows remain free to reuse and the budget and paid workflows survive reload together', () => {
  const storage = memoryStorage();
  saveSimulationWorkflows(storage, recordPlanetWorkflow([], earth, 'high_sun', defaultBuild, 'lisbon'));
  const existing = loadWorkshop(storage);
  assert.equal(getWorkshopBudget(existing.workflows), STARTING_BUDGET_USD);
  assert.equal(existing.workflows[0].fuelCostUsd, null);
  assert.equal(prepareWorkshopRun(existing, earth, 'high_sun', defaultBuild, 'lisbon'), existing);
  const paid = prepareWorkshopRun(existing, mars, 'high_sun', defaultBuild, 'jezero');
  saveWorkshop(storage, paid);
  assert.deepEqual(loadWorkshop(storage), paid);
});

test('deletion restores the original charge immediately and after reload, ignoring stale stored balances', () => {
  const storage = memoryStorage();
  const first = prepareWorkshopRun(emptyWorkshop, earth, 'high_sun', defaultBuild, 'lisbon');
  const paid = prepareWorkshopRun(first, mars, 'high_sun', nuclearBuild, 'jezero');
  storage.setItem(WORKSHOP_STORAGE_KEY, JSON.stringify({ ...paid, budgetUsd: 1 }));
  const restored = loadWorkshop(storage);
  assert.equal(getWorkshopBudget(restored.workflows), STARTING_BUDGET_USD - fuelPricesUsd.electric - fuelPricesUsd.nuclear);

  const deleted = { workflows: restored.workflows.filter(workflow => workflow.planetId !== mars.id) };
  assert.equal(getWorkshopBudget(deleted.workflows), STARTING_BUDGET_USD - fuelPricesUsd.electric);
  saveWorkshop(storage, deleted);
  assert.deepEqual(JSON.parse(storage.getItem(WORKSHOP_STORAGE_KEY)), deleted);
  assert.equal(getWorkshopBudget(loadWorkshop(storage).workflows), STARTING_BUDGET_USD - fuelPricesUsd.electric);
  saveWorkshop(storage, emptyWorkshop);
  assert.equal(getWorkshopBudget(loadWorkshop(storage).workflows), STARTING_BUDGET_USD);
});

test('every catalog fuel has a price and the starting budget covers one planned workflow per planet', () => {
  const fuelIds = componentGroups.find(group => group.id === 'fuel').components.map(({ id }) => id);
  assert.deepEqual(Object.keys(fuelPricesUsd).sort(), fuelIds.sort());
  // Electric for Earth, Mercury and Mars; compressed gas for Venus; nuclear for the four giants.
  assert.equal(3 * fuelPricesUsd.electric + fuelPricesUsd.gas + 4 * fuelPricesUsd.nuclear, STARTING_BUDGET_USD);
});

test('mismatched builds are saved as selected and follow the usual initial fuel charge rules', () => {
  const mismatchedBuild = { ...defaultBuild, fuel: 'nuclear' };
  const prepared = prepareWorkshopRun(emptyWorkshop, earth, 'high_sun', mismatchedBuild, 'lisbon');
  const storage = memoryStorage();
  saveWorkshop(storage, prepared);
  const saved = loadWorkshop(storage);
  assert.deepEqual(saved.workflows[0].build, mismatchedBuild);
  const repeat = prepareWorkshopRun(saved, earth, 'low_sun', nuclearBuild, 'cairo');
  assert.deepEqual(repeat.workflows[0].build, mismatchedBuild);
  assert.equal(repeat.workflows[0].fuelCostUsd, fuelPricesUsd.nuclear);
  assert.equal(repeat.workflows[0].locationId, 'cairo');
});
