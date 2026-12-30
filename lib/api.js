(function attachGlossApi(global) {
  "use strict";

  const BANK_KEY = "gloss:bank";
  const SETTINGS_KEY = "gloss:settings";
  const THEMES = ["creative", "social", "luxury", "wellness", "dashboard", "finance", "fitness"];

  const ACCENTS = ["us", "uk"];

  const DEFAULT_SETTINGS = {
    accent: /^en-(?:GB|IE|AU|NZ|IN|ZA)/i.test((global.navigator && global.navigator.language) || "") ? "uk" : "us",
    doubleClick: false,
    showExamples: true,
    mode: "dark",
    theme: "creative"
  };

  function normalizeSettings(settings) {
    const normalized = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    normalized.doubleClick = Boolean(normalized.doubleClick);
    normalized.showExamples = normalized.showExamples !== false;
    normalized.mode = normalized.mode === "light" ? "light" : "dark";
    normalized.accent = ACCENTS.includes(normalized.accent) ? normalized.accent : DEFAULT_SETTINGS.accent;
    normalized.theme = THEMES.includes(normalized.theme) ? normalized.theme : DEFAULT_SETTINGS.theme;
    return normalized;
  }

  function hasChromeStorage() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function storageGet(keys) {
    return new Promise((resolve, reject) => {
      if (!hasChromeStorage()) {
        resolve({});
        return;
      }

      chrome.storage.local.get(keys, (value) => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve(value || {});
      });
    });
  }

  function storageSet(value) {
    return new Promise((resolve, reject) => {
      if (!hasChromeStorage()) {
        resolve();
        return;
      }

      chrome.storage.local.set(value, () => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve();
      });
    });
  }

  function storageRemove(keys) {
    return new Promise((resolve, reject) => {
      if (!hasChromeStorage()) {
        resolve();
        return;
      }

      chrome.storage.local.remove(keys, () => {
        const error = chrome.runtime && chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve();
      });
    });
  }

  /* "“Run,” " becomes "Run". Keeps inner punctuation: "well-being", "o'clock". */
  function normalizeLookupText(word) {
    return String(word || "")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u00ad\u200b-\u200d]/g, "")
      .replace(/\s+/g, " ")
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "");
  }

  function normalizeStorageWord(word) {
    return normalizeLookupText(word).toLowerCase();
  }

  async function getBank() {
    const result = await storageGet(BANK_KEY);
    const bank = result[BANK_KEY];

    if (!bank || !Array.isArray(bank.words)) {
      return { words: [] };
    }

    return {
      words: bank.words
        .filter((entry) => entry && entry.id && entry.word && Array.isArray(entry.meanings))
        .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    };
  }

  async function setBank(bank) {
    await storageSet({ [BANK_KEY]: { words: bank.words || [] } });
  }

  function createId() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  async function isWordSaved(word) {
    const normalized = normalizeStorageWord(word);
    const bank = await getBank();
    return bank.words.some((entry) => entry.word === normalized);
  }

  async function unsaveWord(word) {
    const normalized = normalizeStorageWord(word);
    const bank = await getBank();
    const words = bank.words.filter((entry) => entry.word !== normalized);
    await setBank({ words });
    return { removed: words.length !== bank.words.length };
  }

  async function saveWord(data, displayWord) {
    const normalized = normalizeStorageWord(data && data.word);
    if (!normalized) {
      throw new Error("No word to save");
    }

    const bank = await getBank();
    const existing = bank.words.find((entry) => entry.word === normalized);
    if (existing) {
      return { entry: existing, created: false };
    }

    const entry = {
      id: createId(),
      word: normalized,
      displayWord: normalizeLookupText(displayWord || data.word),
      savedAt: Date.now(),
      v: data.v || 1,
      base: data.base || null,
      phonetic: data.phonetic || null,
      pronunciation: data.pronunciation || null,
      recordings: data.recordings || [],
      meanings: data.meanings,
      extras: data.extras || [],
      source: data.source,
      sourceUrl: data.sourceUrl || null
    };

    bank.words.unshift(entry);
    await setBank(bank);
    return { entry, created: true };
  }

  async function removeWord(id) {
    const bank = await getBank();
    const nextWords = bank.words.filter((entry) => entry.id !== id);
    await setBank({ words: nextWords });
    return { removed: nextWords.length !== bank.words.length };
  }

  async function clearBank() {
    await setBank({ words: [] });
  }

  async function getSettings() {
    const result = await storageGet(SETTINGS_KEY);
    return normalizeSettings(result[SETTINGS_KEY]);
  }

  async function setSettings(nextSettings) {
    const settings = normalizeSettings(Object.assign({}, await getSettings(), nextSettings || {}));
    await storageSet({ [SETTINGS_KEY]: settings });
    return settings;
  }

  global.GlossApi = {
    BANK_KEY,
    SETTINGS_KEY,
    THEMES,
    ACCENTS,
    DEFAULT_SETTINGS,
    normalizeSettings,
    normalizeLookupText,
    normalizeStorageWord,
    storageGet,
    storageSet,
    storageRemove,
    getBank,
    saveWord,
    removeWord,
    unsaveWord,
    clearBank,
    isWordSaved,
    getSettings,
    setSettings
  };
})(globalThis);
