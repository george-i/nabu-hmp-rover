const knowledge = Object.freeze(['workflows', 'investigations', 'research']);
const policy = (write = null, read = knowledge) => Object.freeze({ read: Object.freeze(read), write });
const discussion = policy();

export const nabuTaskPermissions = Object.freeze({
  assignment: policy('workflows', ['workflows', 'investigations']),
  investigation: policy('investigations', ['trace', 'workflows', 'investigations']),
  research: policy('research'),
  discover: discussion,
  discussion,
});

export function canTask(intent, operation, resource) {
  if (!Object.hasOwn(nabuTaskPermissions, intent)) return false;
  const permissions = nabuTaskPermissions[intent];
  return operation === 'read' ? permissions.read.includes(resource)
    : operation === 'write' && permissions.write !== null && permissions.write === resource;
}

