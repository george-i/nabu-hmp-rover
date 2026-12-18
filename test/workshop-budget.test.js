import assert from 'node:assert/strict';
import test from 'node:test';
import { componentGroups, defaultBuild } from '../src/build-compatibility.js';
import { recordPlanetWorkflow, saveSimulationWorkflows } from '../src/simulation-workflows.js';
import { chargeFailedRun, collectCoin, COIN_VALUE_USD, fuelPricesUsd, getWorkshopBudget, loadWorkshop, ownsComponent, prepareWorkshopRun, purchaseComponent, saveWorkshop,
  STARTING_BUDGET_USD, workshopBudget, WORKSHOP_STORAGE_KEY } from '../src/workshop-budget.js';
import { coinReached, coinSlots } from '../src/coins.js';
import { raceLines } from '../src/finish-lines.js';

const earth = { id: 'earth', name: 'Earth', environment: { name: 'Cedar Lake' } };
const mars = { id: 'mars', name: 'Mars', environment: { name: 'Dunes' } };
const emptyWorkshop = { workflows: [] };
const nuclearBuild = { ...defaultBuild, engine: 'sealed_drive', fuel: 'nuclear' };

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('a failed run deducts the fuel cost from the budget, capped at the remaining balance', () => {
  const first = prepareWorkshopRun(emptyWorkshop, earth, 'high_sun', defaultBuild, 'lisbon');
  const failed = chargeFailedRun(first, { planetName: 'Earth', fuelId: 'electric' });
  assert.equal(getWorkshopBudget(failed.workflows), STARTING_BUDGET_USD - 2 * fuelPricesUsd.electric);
  assert.equal(chargeFailedRun(first, { planetName: 'Pluto', fuelId: 'electric' }), first);
  const nearlyBroke = { workflows: [{ ...first.workflows[0], failureCostUsd: STARTING_BUDGET_USD - fuelPricesUsd.electric - 5000 }] };
  assert.equal(getWorkshopBudget(chargeFailedRun(nearlyBroke, { planetName: 'Earth', fuelId: 'nuclear' }).workflows), 0);
});

test('premium components are bought from the budget once and persist', () => {
  assert.ok(componentGroups.every(group => group.components.every(part => Number.isSafeInteger(part.priceUsd))));
  assert.ok(ownsComponent(emptyWorkshop, 'polymer_hull') && !ownsComponent(emptyWorkshop, 'titanium_hull'));
  const bought = purchaseComponent(emptyWorkshop, 'titanium_hull');
  assert.equal(workshopBudget(bought), STARTING_BUDGET_USD - 35000);
  assert.equal(purchaseComponent(bought, 'titanium_hull'), null);
  const broke = { workflows: [{ failureCostUsd: STARTING_BUDGET_USD - 1000 }], purchases: [] };
  assert.equal(purchaseComponent(broke, 'lidar'), null);
  const storage = memoryStorage();
  saveWorkshop(storage, bought);
  assert.deepEqual(loadWorkshop(storage).purchases, ['titanium_hull']);
  const run = prepareWorkshopRun(bought, earth, 'high_sun', defaultBuild, 'lisbon');
  assert.deepEqual(collectCoin(run, { planetName: 'Earth' }).purchases, ['titanium_hull']);
});

test('every collected coin adds to the budget again, including on repeat runs', () => {
  const first = prepareWorkshopRun(emptyWorkshop, earth, 'high_sun', defaultBuild, 'lisbon');
  const one = collectCoin(first, { planetName: 'Earth' });
  const two = collectCoin(one, { planetName: 'Earth' });
  assert.equal(getWorkshopBudget(two.workflows), getWorkshopBudget(first.workflows) + 2 * COIN_VALUE_USD);
  assert.equal(collectCoin(one, { planetName: 'Pluto' }), one);
});

test('coins sit every 100 m along the run and are picked up by proximity', () => {
  const slots = coinSlots({ config: { size: 2800 }, pad: { x: 0, z: -588 }, groundHeight: () => 0 });
  assert.deepEqual(slots.map(slot => slot.distance), [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  assert.equal(coinReached(slots[0], { x: 1, z: slots[0].z, altitude: 1.5 }), true);
  assert.equal(coinReached(slots[0], { x: 20, z: slots[0].z, altitude: 1.5 }), false);
});

test('start line sits on the pad and the finish line 1,000 m ahead when it fits the range', () => {
  const lines = raceLines({ config: { size: 2800 }, pad: { x: 0, z: -588 }, groundHeight: () => 0 });
  assert.deepEqual(lines.map(line => [line.kind, line.z]), [['start', -588], ['finish', 412]]);
  assert.equal(raceLines({ config: { size: 1000 }, pad: { x: 0, z: -200 }, groundHeight: () => 0 }).length, 1);
});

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
  assert.deepEqual(JSON.parse(storage.getItem(WORKSHOP_STORAGE_KEY)), { ...deleted, purchases: [] });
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
