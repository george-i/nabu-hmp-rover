import { missionRoles } from './mission-profile.js';

export const CHAT_PATH = '/api/mission-session/chat';
export const CHAT_MODELS_PATH = `${CHAT_PATH}/models`;
export const MAX_CHAT_INPUT = 4000;
export const MAX_CHAT_REPLY = 16000;
const MAX_CONTEXT_MESSAGES = 41;
const MAX_CONTEXT_CHARS = 48000;

// Used on both sides of the request. The self-reported profile is never authorization.
export function chatPersonalization(profile) {
  if (!missionRoles.includes(profile?.role)) return undefined;
  const { role, age } = profile;
  const name = typeof profile.name === 'string' ? profile.name.trim() : '';
  return {
    role,
    ...(name && name.length <= 120 && !/[\p{Cc}\p{Bidi_Control}]/u.test(name) ? { name } : {}),
    ...(role === 'Student' && Number.isSafeInteger(age) && age > 0 ? { age } : {}),
  };
}

// Keep complete user/assistant pairs and the current question, newest first when budgeting.
export function recentChatContext(messages) {
  const latest = messages.at(-1);
  if (!latest) return [];
  let length = latest.content.length;
  let start = messages.length - 1;
  while (start >= 2 && messages.length - start < MAX_CONTEXT_MESSAGES) {
    const pairLength = messages[start - 2].content.length + messages[start - 1].content.length;
    if (length + pairLength > MAX_CONTEXT_CHARS) break;
    length += pairLength;
    start -= 2;
  }
  return messages.slice(start);
}

export function validateChatContext(messages) {
  if (!Array.isArray(messages) || messages.length > MAX_CONTEXT_MESSAGES || messages.length % 2 !== 1) return null;
  const context = [];
  let length = 0;
  for (const [index, message] of messages.entries()) {
    const user = index % 2 === 0;
    const role = user ? 'user' : 'assistant';
    const content = typeof message?.content === 'string' ? message.content.trim() : '';
    if (message?.role !== role || !content || content.length > (user ? MAX_CHAT_INPUT : MAX_CHAT_REPLY)) return null;
    length += content.length;
    if (length > MAX_CONTEXT_CHARS) return null;
    context.push({ role, content });
  }
  return context;
}

