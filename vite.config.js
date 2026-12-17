import { defineConfig } from 'vite';
import { createMissionAccess, loadMissionEnvironment } from './mission-access.js';

function configureMissionAccess(server) {
  loadMissionEnvironment();
  const access = createMissionAccess();
  server.middlewares.use(access);
  server.httpServer?.once('close', () => void access.closeChat());
}

export default defineConfig({
  plugins: [{
    name: 'nabu-mission-access',
    configureServer: configureMissionAccess,
    configurePreviewServer: configureMissionAccess,
  }],
});

