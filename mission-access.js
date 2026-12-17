import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ChatModelUnavailable, ChatUnavailable, createCopilotChat } from './copilot-chat.js';
import { CHAT_MODELS_PATH, CHAT_PATH, chatPersonalization, validateChatContext } from './src/chat-conversation.js';
import { runRoverTask } from './rover-tasks.js';

const cookieName = 'nabu_rover_session';
const sessionAge = 30 * 24 * 60 * 60 * 1000;
const digest = value => createHash('sha256').update(value).digest();

export function loadMissionEnvironment() {
  try { process.loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function createMissionAccess(password = process.env.USER_PASSWORD, chat = createCopilotChat()) {
  const expected = password ? digest(password) : null;
  const sessions = new Map();
  const pendingChats = new Set();
  const app = express();
  const tokenFor = req => (req.headers.cookie ?? '').match(/(?:^|;\s*)nabu_rover_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const cookieOptions = req => ({ httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/api/mission-session' });
  function isSignedIn(token) {
    const expires = sessions.get(token);
    if (expires && expires <= Date.now()) sessions.delete(token);
    return Boolean(expected && expires > Date.now());
  }
  function requireSignIn(req, res, next) {
    if (!isSignedIn(tokenFor(req))) return res.status(401).json({ error: 'Your session has ended. Sign in again to chat.' });
    next();
  }

  app.use('/api/mission-session', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/mission-session', (req, res) => {
    res.json({ signedIn: isSignedIn(tokenFor(req)) });
  });
  app.post('/api/mission-session', express.json({ limit: '4kb' }), (req, res) => {
    if (!expected) return res.sendStatus(503);
    const entered = req.body?.password;
    if (typeof entered !== 'string' || !timingSafeEqual(digest(entered), expected)) return res.sendStatus(401);

    const now = Date.now();
    for (const [token, expires] of sessions) if (expires <= now) sessions.delete(token);
    sessions.delete(tokenFor(req));
    const token = randomBytes(32).toString('hex');
    sessions.set(token, now + sessionAge);
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionAge }).sendStatus(204);
  });
  app.delete('/api/mission-session', (req, res) => {
    sessions.delete(tokenFor(req));
    res.clearCookie(cookieName, cookieOptions(req)).sendStatus(204);
  });
  app.get(CHAT_MODELS_PATH, requireSignIn, async (_req, res) => {
    try { res.json(await chat.listModels()); }
    catch (error) {
      if (error instanceof ChatUnavailable) return res.status(503).json({ error: error.message });
      res.status(502).json({ error: 'Could not load the Copilot model list.' });
    }
  });
  app.post(CHAT_PATH, requireSignIn, (req, res, next) => {
    if (!req.is('application/json')) return res.sendStatus(415);
    next();
  }, express.json({ limit: '1mb' }), async (req, res) => {
    const token = tokenFor(req);
    const messages = validateChatContext(req.body?.messages);
    const model = req.body?.model;
    if (!messages) return res.status(400).json({ error: 'The chat transcript is invalid or too long.' });
    if (model !== undefined && (typeof model !== 'string' || model.length > 256)) {
      return res.status(400).json({ error: 'Select a valid AI model.' });
    }
    if (pendingChats.has(token)) return res.status(429).json({ error: 'Wait for the current reply before sending another message.' });
    pendingChats.add(token);
    try {
      const result = await runRoverTask(chat, messages, model, chatPersonalization(req.body?.profile), req.body?.workspace);
      if (!isSignedIn(token)) return res.status(401).json({ error: 'Your session has ended. Sign in again to chat.' });
      res.json(result);
    } catch (error) {
      if (error instanceof ChatModelUnavailable) return res.status(400).json({ error: error.message });
      if (error instanceof ChatUnavailable) return res.status(503).json({ error: error.message });
      if (/^Timeout after \d+ms waiting for/.test(error?.message ?? '')) {
        return res.status(504).json({ error: 'Copilot took too long to reply. Try sending your message again.' });
      }
      res.status(502).json({ error: 'Copilot could not reply. Try again, or ask the app owner to check the token and model.' });
    } finally {
      pendingChats.delete(token);
    }
  });
  app.use('/api/mission-session', (error, _req, res, _next) => {
    res.sendStatus(error.status === 413 ? 413 : 400);
  });
  app.closeChat = () => chat.close();
  return app;
}

