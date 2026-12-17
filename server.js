import express from 'express';
import { fileURLToPath } from 'node:url';
import { createMissionAccess, loadMissionEnvironment } from './mission-access.js';

loadMissionEnvironment();
const app = express();
const port = process.env.PORT ?? 3000;
const host = process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1';

const access = createMissionAccess();
app.use(access);
app.use(express.static(fileURLToPath(new URL('./dist/', import.meta.url))));
const server = app.listen(port, host, () => {
  console.log(`Nabu Rover — http://${host}:${server.address().port}`);
});
server.once('close', () => void access.closeChat());
process.once('SIGINT', () => server.close());
process.once('SIGTERM', () => server.close());
