import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGUAGE_STORAGE_KEY, loadLanguage, locales, saveLanguage, translate } from '../src/i18n.js';
import { describePlanetWorkflow } from '../src/simulation-workflows.js';
import { describeSunPosition, getSunPosition } from '../src/solar-conditions.js';

const placeholders = text => [...text.matchAll(/\{(\w+)\}/gu)].map(([, key]) => key).sort();

test('language defaults to English and saves and restores a supported selection', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.equal(loadLanguage(storage), 'en');
  saveLanguage('ro', storage);
  assert.equal(values.get(LANGUAGE_STORAGE_KEY), 'ro');
  assert.equal(loadLanguage(storage), 'ro');
  saveLanguage('unsupported', storage);
  assert.equal(loadLanguage(storage), 'ro');
  saveLanguage('en', storage);
  assert.equal(loadLanguage(storage), 'en');
  values.set(LANGUAGE_STORAGE_KEY, 'unsupported');
  assert.equal(loadLanguage(storage), 'en');
  const blocked = { getItem() { throw new Error('Blocked'); }, setItem() { throw new Error('Blocked'); } };
  assert.equal(loadLanguage(blocked), 'en');
  assert.doesNotThrow(() => saveLanguage('ro', blocked));
});

test('translations substitute named values and fall back to English safely', () => {
  assert.equal(translate('ro', 'Delete trace {id}?', { id: 'TRACE-12' }), 'Ștergi înregistrarea TRACE-12?');
  assert.equal(translate('en', 'Delete trace {id}?', { id: 'TRACE-12' }), 'Delete trace TRACE-12?');
  assert.equal(translate('ro', 'Untranslated text'), 'Untranslated text');
  assert.equal(translate('unsupported', 'Configure rover parts'), 'Configure rover parts');
  assert.equal(translate('ro', 'toString'), 'toString');
  const t = (source, values) => translate('ro', source, values);
  assert.equal(describePlanetWorkflow({ planetName: 'Earth' }, t).title, 'Testul roverului pe Pământ');
  assert.equal(describeSunPosition(getSunPosition('high_sun'), t), 'Soare sus pe cer (înălțime unghiulară 70°, azimut 180°)');
  for (const locale of Object.values(locales)) {
    for (const [source, translated] of Object.entries(locale.messages)) {
      assert.deepEqual(placeholders(translated), placeholders(source), source);
    }
  }
});

