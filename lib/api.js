(function attachGlossApi(global) {
  "use strict";

  const BANK_KEY = "gloss:bank";
  const SETTINGS_KEY = "gloss:settings";
  const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const THEMES = ["creative", "social", "luxury", "wellness", "dashboard", "finance", "fitness"];

  const DEFAULT_SETTINGS = {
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

  function normalizeLookupText(word) {
    return String(word || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeStorageWord(word) {
    return normalizeLookupText(word).toLowerCase();
  }

  function cacheKey(word) {
    return `cache:${normalizeStorageWord(word)}`;
  }

  function cleanText(value) {
    return String(value || "")
      .replace(/<[^>]*>/g, "")
      .replace(/&quot;/g, "\"")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s+/g, " ")
      .trim();
  }

  function firstExample(definition) {
    if (!definition) {
      return null;
    }

    if (typeof definition.example === "string") {
      return cleanText(definition.example) || null;
    }

    if (Array.isArray(definition.examples) && definition.examples.length) {
      const first = definition.examples[0];
      if (typeof first === "string") {
        return cleanText(first) || null;
      }
      if (first && typeof first.text === "string") {
        return cleanText(first.text) || null;
      }
    }

    return null;
  }

  function compactMeanings(meanings) {
    return meanings
      .map((meaning) => ({
        partOfSpeech: cleanText(meaning.partOfSpeech || "meaning").toLowerCase(),
        definitions: (meaning.definitions || [])
          .map((definition) => ({
            definition: cleanText(definition.definition || definition),
            example: firstExample(definition)
          }))
          .filter((definition) => definition.definition)
          .slice(0, 3)
      }))
      .filter((meaning) => meaning.definitions.length)
      .slice(0, 6);
  }

  function normalizeWiktionary(word, json) {
    const languageEntries = [];

    if (Array.isArray(json)) {
      languageEntries.push(...json);
    } else if (json && typeof json === "object") {
      if (Array.isArray(json.en)) {
        languageEntries.push(...json.en);
      } else {
        Object.values(json).forEach((value) => {
          if (Array.isArray(value)) {
            languageEntries.push(...value);
          }
        });
      }
    }

    const meanings = compactMeanings(
      languageEntries.map((entry) => ({
        partOfSpeech: entry.partOfSpeech || entry.language || "meaning",
        definitions: Array.isArray(entry.definitions) ? entry.definitions : []
      }))
    );

    if (!meanings.length) {
      return null;
    }

    return {
      word,
      phonetic: null,
      source: "wiktionary",
      meanings
    };
  }

  function normalizeFreeDictionary(word, json) {
    if (!Array.isArray(json) || !json.length) {
      return null;
    }

    const entry = json[0] || {};
    const meanings = compactMeanings(
      (entry.meanings || []).map((meaning) => ({
        partOfSpeech: meaning.partOfSpeech || "meaning",
        definitions: Array.isArray(meaning.definitions) ? meaning.definitions : []
      }))
    );

    if (!meanings.length) {
      return null;
    }

    return {
      word,
      phonetic: cleanText(entry.phonetic || "") || null,
      source: "freedictionary",
      meanings
    };
  }

  async function readCachedDefinition(word) {
    const key = cacheKey(word);
    const result = await storageGet(key);
    const cached = result[key];

    if (!cached || !cached.data || !cached.cachedAt) {
      return null;
    }

    if (Date.now() - cached.cachedAt > CACHE_TTL_MS) {
      await storageRemove(key);
      return null;
    }

    return cached.data;
  }

  async function writeCachedDefinition(word, data) {
    await storageSet({
      [cacheKey(word)]: {
        cachedAt: Date.now(),
        data
      }
    });
  }

  async function fetchWiktionary(word) {
    const url = `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`;
    const response = await fetch(url, { credentials: "omit" });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`Wiktionary lookup failed with ${response.status}`);
    }

    return normalizeWiktionary(word, await response.json());
  }

  async function fetchFreeDictionary(word) {
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
    const response = await fetch(url, { credentials: "omit" });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`Free Dictionary lookup failed with ${response.status}`);
    }

    return normalizeFreeDictionary(word, await response.json());
  }

  async function lookupWord(rawWord) {
    const word = normalizeLookupText(rawWord);

    if (!word) {
      throw new Error("No word selected");
    }

    const cached = await readCachedDefinition(word);
    if (cached) {
      return cached;
    }

    let data = null;
    try {
      data = await fetchWiktionary(word);
    } catch (error) {
      console.warn("[Gloss] Wiktionary lookup failed, trying fallback", error);
    }

    if (!data) {
      data = await fetchFreeDictionary(word);
    }

    if (!data || !data.meanings || !data.meanings.length) {
      throw new Error("No definition found");
    }

    await writeCachedDefinition(word, data);
    return data;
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
      phonetic: data.phonetic || null,
      savedAt: Date.now(),
      meanings: data.meanings,
      source: data.source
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
    CACHE_TTL_MS,
    THEMES,
    DEFAULT_SETTINGS,
    normalizeSettings,
    normalizeLookupText,
    normalizeStorageWord,
    lookupWord,
    getBank,
    saveWord,
    removeWord,
    clearBank,
    isWordSaved,
    getSettings,
    setSettings
  };
})(globalThis);
