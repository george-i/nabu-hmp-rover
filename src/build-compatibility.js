import catalog from '../data/rover-components.json' with { type: 'json' };
import hazards from '../data/hazards.json' with { type: 'json' };
import rules from '../data/compatibility.json' with { type: 'json' };

export const componentGroups = catalog;
export const defaultBuild = Object.freeze(Object.fromEntries(catalog.map(group => [group.id, group.default])));
const engines = catalog.find(group => group.id === 'engine').components;
const motionComponents = catalog.find(group => group.id === 'motion').components;
const componentNames = new Map(catalog.flatMap(group => group.components.map(part => [part.id, part.name])));
export const componentPricesUsd = new Map(catalog.flatMap(group => group.components.map(part => [part.id, part.priceUsd ?? 0])));
const failureMessages = new Map(rules.map(rule => [`${hazards[rule.hazard]} — ${componentNames.get(rule.component)}: ${rule.effect}`, rule]));

export const isCompatibilityFailureMessage = text => failureMessages.has(text);
export const compatibilityFailureRule = text => failureMessages.get(text);

export function supportsFuel(engine, fuel) {
  return engines.some(part => part.id === engine && part.fuels.includes(fuel));
}

export function powertrainFailure({ engine, fuel }) {
  if (supportsFuel(engine, fuel)) return null;
  return `Engine–fuel incompatibility: ${componentNames.get(engine)} cannot use ${componentNames.get(fuel)}. The engine failed to start.`;
}

export function captureBuild(selection) {
  return Object.freeze(Object.fromEntries(catalog.map(group => {
    const id = selection[group.id];
    if (!group.components.some(component => component.id === id)) throw new Error(`Unknown ${group.id} component: ${id}`);
    return [group.id, id];
  })));
}

export function describeBuild(build) {
  return catalog.map(group => {
    const part = group.components.find(component => component.id === build[group.id]);
    return `${group.name}: ${part.name}`;
  }).join(' · ');
}

export function usesThrusters(build) {
  return motionComponents.some(part => part.id === build.motion && part.verticalControl);
}

export function exposureFailures(build, activeHazards) {
  const installed = new Map(catalog.map(group => {
    const part = group.components.find(component => component.id === build[group.id]);
    return [part.id, { category: group.id, componentId: part.id, componentName: part.name }];
  }));
  const active = new Set(activeHazards);
  return rules.filter(rule => active.has(rule.hazard) && installed.has(rule.component))
    .map(rule => Object.freeze({
      ...installed.get(rule.component), hazardId: rule.hazard, hazardName: hazards[rule.hazard],
      exposureSeconds: rule.exposureSeconds, effect: rule.effect,
    }))
    .sort((a, b) => a.exposureSeconds - b.exposureSeconds);
}

