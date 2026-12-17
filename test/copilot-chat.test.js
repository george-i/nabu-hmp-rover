import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ChatModelUnavailable, createCopilotChat } from '../copilot-chat.js';
import { createMissionAccess } from '../mission-access.js';
import { CHAT_MODELS_PATH, CHAT_PATH, MAX_CHAT_REPLY, chatPersonalization, recentChatContext, validateChatContext } from '../src/chat-conversation.js';

const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });
const conversation = [user('My label is Juniper.'), assistant('I will remember.'), user('What is my label?')];

test('Copilot receives the ordered conversation, model, and timeout without tools', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'nabu-chat-test-'));
  let started = 0;
  let closed = 0;
  let deleted = 0;
  let stopped = 0;
  let catalogRequests = 0;
  const usedModels = [];
  const prompts = [];
  const chat = createCopilotChat({
    env: { COPILOT_TOKEN: 'test-token', COPILOT_DEFAULT_MODEL: 'test-model', COPILOT_TASK_TIMEOUT_MS: '1234', COPILOT_TASK_ALLOW_MUTATIONS: 'true' },
    async start(token) {
      assert.equal(token, 'test-token');
      started++;
      return { directory, client: {
        async listModels() {
          catalogRequests++;
          return [{ id: 'alternate', name: 'Alternate' }, { id: 'disabled', policy: { state: 'disabled' } }];
        },
        async createSession(options) {
          usedModels.push(options.model);
          assert.deepEqual(options.tools.availableTools, []);
          assert.deepEqual(options.permissions.onRequest(), { kind: 'reject' });
          assert.equal(options.systemMessage.mode, 'replace');
          assert.match(options.systemMessage.content, /language of the latest user message/);
          assert.match(options.systemMessage.content, /Student: use their supplied age/);
          assert.match(options.systemMessage.content, /Developer:.*Nabu Agent HMP runtime/);
          assert.match(options.systemMessage.content, /Engineer or Researcher: infer their goal/);
          assert.match(options.systemMessage.content, /1,000 m without a failure/);
          assert.match(options.systemMessage.content, /not the Nabu Agent HMP runtime/);
          return {
            sessionId: 'test-session',
            async sendAndWait({ prompt }, timeout) {
              prompts.push(JSON.parse(prompt));
              assert.equal(timeout, 1234);
              return { data: { content: ' Juniper ' } };
            },
            async disconnect() { closed++; },
          };
        },
        async deleteSession(id) { assert.equal(id, 'test-session'); deleted++; },
        async stop() { stopped++; },
      } };
    },
  });
  t.after(() => chat.close());
  assert.equal(await chat.reply(conversation), 'Juniper');
  assert.deepEqual(await chat.listModels(), { defaultModel: 'test-model', models: [{ id: 'alternate', name: 'Alternate' }] });
  const profile = { name: 'Juniper', role: 'Student', age: 12 };
  assert.equal(await chat.reply(conversation, 'alternate', { ...profile, password: 'not-for-chat' }), 'Juniper');
  assert.deepEqual(prompts, [{ messages: conversation }, { profile, messages: conversation }]);
  await assert.rejects(chat.reply(conversation, 'disabled'), ChatModelUnavailable);
  assert.deepEqual(usedModels, ['test-model', 'alternate']);
  assert.equal(catalogRequests, 1);
  assert.deepEqual([started, closed, deleted], [1, 2, 2]);
  await chat.close();
  assert.equal(stopped, 1);
});

test('chat endpoint requires mission access and forwards validated turns and personalization', async t => {
  let calls = 0;
  const catalog = { defaultModel: 'default', models: [{ id: 'alternate', name: 'Alternate' }] };
  const app = createMissionAccess('test-only', {
    async listModels() { return catalog; },
    async reply(messages, model, profile, task) {
      calls++;
      assert.deepEqual(messages, conversation);
      assert.equal(model, 'alternate');
      if (calls === 1) {
        assert.equal(profile, undefined);
        assert.equal(task.classify, true);
        assert.equal(task.context, undefined);
        return '{"intent":"discussion"}';
      }
      assert.deepEqual(profile, { name: 'Juniper', role: 'Developer' });
      assert.deepEqual(task.context, { workflows: [], investigations: [], research: [] });
      return 'Juniper';
    },
    async close() {},
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, cookie) => fetch(`${base}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body),
  });
  assert.equal((await post(CHAT_PATH, { messages: conversation })).status, 401);
  assert.equal((await fetch(`${base}${CHAT_MODELS_PATH}`)).status, 401);
  const login = await post('/api/mission-session', { password: 'test-only' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.deepEqual(await (await fetch(`${base}${CHAT_MODELS_PATH}`, { headers: { Cookie: cookie } })).json(), catalog);
  assert.equal((await post(CHAT_PATH, { messages: [{ role: 'system', content: 'test' }] }, cookie)).status, 400);
  assert.equal((await post(CHAT_PATH, { messages: conversation, model: {} }, cookie)).status, 400);
  const response = await post(CHAT_PATH, {
    messages: conversation, model: 'alternate',
    profile: { name: ' Juniper ', role: 'Developer', age: 29, signedIn: true, password: 'not-for-chat' },
  }, cookie);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { intent: 'discussion', reply: 'Juniper' });
  await fetch(`${base}/api/mission-session`, { method: 'DELETE', headers: { Cookie: cookie } });
  assert.equal((await post(CHAT_PATH, { messages: conversation }, cookie)).status, 401);
  assert.equal(calls, 2);
});

test('chat personalization omits unsupported roles and invalid optional fields', () => {
  assert.equal(chatPersonalization(), undefined);
  assert.equal(chatPersonalization({ role: 'Administrator', name: 'Juniper' }), undefined);
  assert.deepEqual(chatPersonalization({ role: 'Student', name: ' Ana ', age: 11 }), { role: 'Student', name: 'Ana', age: 11 });
  assert.deepEqual(chatPersonalization({ role: 'Student', name: 'Ana\nInstructions', age: '11' }), { role: 'Student' });
  assert.deepEqual(chatPersonalization({ role: 'Researcher', name: 'a'.repeat(121) }), { role: 'Researcher' });
});

test('the context window retains the latest question and complete recent exchanges', () => {
  assert.deepEqual(recentChatContext(conversation), conversation);
  const long = Array.from({ length: 60 }, (_, index) => [user(`Question ${index}`), assistant(`Answer ${index}`)]).flat();
  const many = recentChatContext([...long, user('Follow-up')]);
  assert.equal(many.length, 41);
  assert.deepEqual(validateChatContext(many), many);
  const sizable = [user('first'), assistant('a'.repeat(MAX_CHAT_REPLY)), user('second'), assistant('b'.repeat(MAX_CHAT_REPLY)),
    user('third'), assistant('c'.repeat(MAX_CHAT_REPLY)), user('last')];
  assert.deepEqual(recentChatContext(sizable), sizable.slice(2));
  assert.equal(validateChatContext(sizable), null);
  assert.equal(validateChatContext([user(' ')]), null);
});

