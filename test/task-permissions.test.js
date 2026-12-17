import assert from 'node:assert/strict';
import test from 'node:test';
import { canTask, nabuTaskPermissions } from '../task-permissions.js';

test('Nabu task policy grants only the write that matches each intent', () => {
  for (const [intent, allowed] of Object.entries({ assignment: 'workflows', investigation: 'investigations', research: 'research', discover: null, discussion: null })) {
    for (const resource of ['workflows', 'investigations', 'research', 'unknowns', 'trace']) {
      assert.equal(canTask(intent, 'write', resource), resource === allowed);
    }
  }
  assert.equal(canTask('investigation', 'read', 'trace'), true);
  assert.equal(canTask('discussion', 'read', 'trace'), false);
  assert.equal(canTask('discover', 'read', 'workflows'), true);
  assert.equal(canTask('constructor', 'write', 'workflows'), false);
  assert.ok(Object.isFrozen(nabuTaskPermissions));
  assert.ok(Object.values(nabuTaskPermissions).every(Object.isFrozen));
});
