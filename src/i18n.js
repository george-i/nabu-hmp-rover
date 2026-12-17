import { romanianMessages } from './locales/ro.js';

export const LANGUAGE_STORAGE_KEY = 'nabu-rover.language.v1';
export const DEFAULT_LANGUAGE = 'en';
export const locales = Object.freeze({
  en: { label: 'English', formatLocale: 'en-US', messages: {} },
  ro: { label: 'Romanian', formatLocale: 'ro-RO', messages: romanianMessages },
});

export function isLanguage(value) {
  return typeof value === 'string' && Object.hasOwn(locales, value);
}

export function loadLanguage(storage) {
  try {
    const value = (storage ?? globalThis.localStorage).getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(value)) return value;
  } catch { /* The English default also works without storage. */ }
  return DEFAULT_LANGUAGE;
}

export function saveLanguage(language, storage) {
  if (!isLanguage(language)) return;
  try { (storage ?? globalThis.localStorage).setItem(LANGUAGE_STORAGE_KEY, language); }
  catch { /* Language can still be changed for the current page. */ }
}

// English source messages are the default and the fallback for incomplete catalogs.
export function translate(language, source, values = {}) {
  if (typeof source !== 'string') return source ?? '';
  const messages = (isLanguage(language) ? locales[language] : locales.en).messages;
  const text = Object.hasOwn(messages, source) ? messages[source] : source;
  return text.replace(/\{(\w+)\}/gu, (match, key) => Object.hasOwn(values, key) ? String(values[key]) : match);
}

