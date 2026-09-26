(function initGlossPopup() {
  "use strict";

  const SHAPES = {
    cloudBadge: {
      viewBox: "0 0 320 320",
      path: "M308.58 160C334.43 208.16 314.9 251.77 265.07 265.06C251.77 314.9 208.16 334.42 160 308.58C111.83 334.43 68.2196 314.9 54.9296 265.07C5.09958 251.77 -14.4304 208.16 11.4196 160C-14.4304 111.83 5.09958 68.2196 54.9296 54.9296C68.2196 5.09958 111.83 -14.4304 160 11.4196C208.16 -14.4304 251.77 5.09958 265.06 54.9296C314.9 68.2196 334.42 111.83 308.58 160Z"
    },
    daisy: {
      viewBox: "0 0 320 320",
      path: "M174.939 84.9487C197.479 -28.3163 122.549 -28.3163 145.079 84.9487C122.549 -28.3163 53.3257 0.3508 117.489 96.3788C53.3257 0.3508 0.350739 53.3288 96.3787 117.489C0.350739 53.3288 -28.3163 122.549 84.9487 145.069C-28.3163 122.539 -28.3163 197.459 84.9487 174.929C-28.3163 197.459 0.364738 266.669 96.3787 202.509C0.364738 266.669 53.3387 319.649 117.489 223.619C53.3257 319.629 122.549 348.299 145.069 235.049C122.539 348.319 197.459 348.319 174.929 235.049C197.459 348.319 266.669 319.629 202.509 223.619C266.669 319.629 319.649 266.659 223.619 202.509C319.629 266.669 348.299 197.449 235.049 174.929C348.319 197.459 348.319 122.539 235.049 145.069C348.319 122.539 319.629 53.3288 223.619 117.489C319.629 53.3288 266.659 0.3508 202.509 96.3788C266.669 0.364799 197.449 -28.3033 174.929 84.9487H174.939Z"
    }
  };
  const THEME_OPTIONS = [
    { id: "creative", label: "creative" },
    { id: "social", label: "social" },
    { id: "luxury", label: "luxury" },
    { id: "wellness", label: "wellness" },
    { id: "dashboard", label: "dashboard" },
    { id: "finance", label: "finance" },
    { id: "fitness", label: "fitness" }
  ];

  const state = {
    activeTab: "bank",
    words: [],
    query: "",
    expandedId: null,
    revealedId: null,
    settings: Object.assign({}, GlossApi.DEFAULT_SETTINGS),
    clearArmed: false,
    clearTimer: 0
  };

  const els = {
    root: document.documentElement,
    wordCount: document.getElementById("word-count"),
    tabs: Array.from(document.querySelectorAll(".tab")),
    bankView: document.getElementById("bank-view"),
    settingsView: document.getElementById("settings-view"),
    search: document.getElementById("search"),
    wordList: document.getElementById("word-list"),
    settingsList: document.getElementById("settings-list")
  };

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#96;");
  }

  function shapeSvg(name, className) {
    const shape = SHAPES[name];
    if (!shape) {
      return "";
    }
    return [
      `<svg class="${className}" viewBox="${shape.viewBox}" aria-hidden="true">`,
      `<path d="${shape.path}" fill="currentColor"></path>`,
      "</svg>"
    ].join("");
  }

  function formatDate(timestamp) {
    if (!timestamp) {
      return "";
    }
    return new Intl.DateTimeFormat(undefined, {
      month: "numeric",
      day: "numeric",
      year: "2-digit"
    }).format(new Date(timestamp));
  }

  function displayWord(entry) {
    return entry.displayWord || entry.word;
  }

  function firstMeaning(entry) {
    return (entry.meanings && entry.meanings[0]) || {
      partOfSpeech: "meaning",
      definitions: []
    };
  }

  function firstDefinition(entry) {
    const meaning = firstMeaning(entry);
    return (meaning.definitions && meaning.definitions[0]) || {
      definition: "No stored definition",
      example: null
    };
  }

  function wordMatches(entry, query) {
    if (!query) {
      return true;
    }

    const haystack = [
      displayWord(entry),
      entry.word,
      entry.source,
      ...(entry.meanings || []).flatMap((meaning) => [
        meaning.partOfSpeech,
        ...(meaning.definitions || []).flatMap((definition) => [
          definition.definition,
          definition.example
        ])
      ])
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(query.toLowerCase());
  }

  function applyAppearance() {
    els.root.dataset.theme = GlossApi.THEMES.includes(state.settings.theme)
      ? state.settings.theme
      : GlossApi.DEFAULT_SETTINGS.theme;

    if (state.settings.mode === "light") {
      els.root.dataset.mode = "light";
    } else {
      delete els.root.dataset.mode;
    }
  }

  function renderTabs() {
    els.tabs.forEach((tab) => {
      const active = tab.dataset.tab === state.activeTab;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    els.bankView.hidden = state.activeTab !== "bank";
    els.settingsView.hidden = state.activeTab !== "settings";
  }

  function renderWordCount() {
    const count = state.words.length;
    els.wordCount.textContent = count === 1 ? "1 saved word" : `${count} saved words`;
  }

  function renderEmptyState(kind) {
    const title = kind === "search" ? "No matching words" : "No words saved yet";
    const text = kind === "search" ? "Try a different search." : "Right-click any word to start.";
    const shape = kind === "search" ? "cloudBadge" : "daisy";

    els.wordList.innerHTML = [
      '<div class="empty-state">',
      shapeSvg(shape, "empty-shape"),
      `<p class="empty-title">${title}</p>`,
      `<p class="empty-text">${text}</p>`,
      "</div>"
    ].join("");
  }

  function renderWordItem(entry) {
    const meaning = firstMeaning(entry);
    const definition = firstDefinition(entry);
    const pos = (meaning.partOfSpeech || "meaning").toLowerCase();
    const expanded = state.expandedId === entry.id;
    const revealed = state.revealedId === entry.id;
    const example = expanded && state.settings.showExamples && definition.example
      ? `<em>${escapeHtml(definition.example)}</em>`
      : "";
    const expandedMarkup = expanded
      ? [
        '<div class="expanded-definition">',
        `<p>${escapeHtml(definition.definition)}</p>`,
        example,
        "</div>"
      ].join("")
      : "";

    return [
      `<div class="word-shell${revealed ? " revealed" : ""}" data-id="${escapeAttribute(entry.id)}">`,
      `<button class="remove-action" type="button" data-remove="${escapeAttribute(entry.id)}">Remove</button>`,
      `<button class="word-card" type="button" data-expand="${escapeAttribute(entry.id)}">`,
      '<span class="word-main">',
      '<span class="word-meta">',
      `<span class="word-title">${escapeHtml(displayWord(entry))}</span>`,
      `<span class="pos-badge" data-pos="${escapeAttribute(pos)}">${escapeHtml(pos)}</span>`,
      "</span>",
      `<span class="word-date">${escapeHtml(formatDate(entry.savedAt))}</span>`,
      "</span>",
      expandedMarkup,
      "</button>",
      "</div>"
    ].join("");
  }

  function renderWords() {
    const filtered = state.words.filter((entry) => wordMatches(entry, state.query));

    if (!state.words.length) {
      renderEmptyState("empty");
      return;
    }

    if (!filtered.length) {
      renderEmptyState("search");
      return;
    }

    els.wordList.innerHTML = filtered.map(renderWordItem).join("");
    bindWordRows();
  }

  function renderSettings() {
    const rows = [
      {
        key: "doubleClick",
        label: "Double-click to define",
        checked: state.settings.doubleClick
      },
      {
        key: "showExamples",
        label: "Show examples in popup",
        checked: state.settings.showExamples
      },
      {
        key: "mode",
        label: "Light mode",
        checked: state.settings.mode === "light"
      }
    ];
    const modeAttribute = state.settings.mode === "light" ? ' data-mode="light"' : "";
    const themeOptions = THEME_OPTIONS.map((theme) => {
      const selected = state.settings.theme === theme.id;
      return [
        `<button class="theme-option${selected ? " is-selected" : ""}" type="button" data-setting-theme="${theme.id}" data-theme="${theme.id}"${modeAttribute} aria-pressed="${selected ? "true" : "false"}">`,
        '<span class="theme-swatch" aria-hidden="true">',
        '<span></span><span></span><span></span>',
        "</span>",
        `<span class="theme-name">${theme.label}</span>`,
        "</button>"
      ].join("");
    }).join("");

    els.settingsList.innerHTML = [
      ...rows.map((row) => [
        '<div class="setting-row">',
        '<span class="setting-copy">',
        `<span class="setting-title">${row.label}</span>`,
        "</span>",
        `<button class="switch" type="button" role="switch" aria-label="${row.label}" aria-checked="${row.checked ? "true" : "false"}" data-setting="${row.key}"></button>`,
        "</div>"
      ].join("")),
      '<div class="theme-panel">',
      '<div class="setting-copy">',
      '<span class="setting-title">Theme</span>',
      '<span class="setting-text">Applies to the toolbar and definition popup.</span>',
      "</div>",
      `<div class="theme-grid">${themeOptions}</div>`,
      "</div>",
      `<button class="clear-button${state.clearArmed ? " is-confirming" : ""}" type="button" ${state.words.length ? "" : "disabled"}>${state.clearArmed ? "Confirm clear all" : "Clear all saved words"}</button>`
    ].join("");

    els.settingsList.querySelectorAll(".switch").forEach((button) => {
      button.addEventListener("click", () => toggleSetting(button.dataset.setting));
    });

    const clearButton = els.settingsList.querySelector(".clear-button");
    if (clearButton) {
      clearButton.addEventListener("click", clearWords);
    }

    els.settingsList.querySelectorAll("[data-setting-theme]").forEach((button) => {
      button.addEventListener("click", () => setTheme(button.dataset.settingTheme));
    });
  }

  function render() {
    applyAppearance();
    renderTabs();
    renderWordCount();
    renderWords();
    renderSettings();
  }

  function hideAllRevealedExcept(id) {
    state.revealedId = id;
    document.querySelectorAll(".word-shell").forEach((shell) => {
      shell.classList.toggle("revealed", shell.dataset.id === id);
    });
  }

  function bindWordRows() {
    els.wordList.querySelectorAll(".word-shell").forEach((shell) => {
      const card = shell.querySelector(".word-card");
      const removeButton = shell.querySelector(".remove-action");
      let startX = 0;
      let suppressClick = false;
      let longPressTimer = 0;

      card.addEventListener("pointerdown", (event) => {
        startX = event.clientX;
        suppressClick = false;
        window.clearTimeout(longPressTimer);
        longPressTimer = window.setTimeout(() => {
          suppressClick = true;
          hideAllRevealedExcept(shell.dataset.id);
        }, 440);

        if (card.setPointerCapture) {
          card.setPointerCapture(event.pointerId);
        }
      });

      card.addEventListener("pointermove", (event) => {
        const deltaX = event.clientX - startX;
        if (deltaX > 42) {
          suppressClick = true;
          hideAllRevealedExcept(shell.dataset.id);
        } else if (deltaX < -24 && state.revealedId === shell.dataset.id) {
          suppressClick = true;
          hideAllRevealedExcept(null);
        }
      });

      card.addEventListener("pointerup", () => {
        window.clearTimeout(longPressTimer);
        window.setTimeout(() => {
          suppressClick = false;
        }, 0);
      });

      card.addEventListener("pointercancel", () => {
        window.clearTimeout(longPressTimer);
      });

      card.addEventListener("click", (event) => {
        if (suppressClick) {
          event.preventDefault();
          return;
        }
        state.expandedId = state.expandedId === shell.dataset.id ? null : shell.dataset.id;
        state.revealedId = null;
        renderWords();
      });

      removeButton.addEventListener("click", () => removeWord(shell.dataset.id, shell));
    });
  }

  async function removeWord(id, shell) {
    if (!id || !shell) {
      return;
    }

    shell.style.maxHeight = `${shell.scrollHeight}px`;
    shell.classList.add("removing");
    requestAnimationFrame(() => {
      shell.style.maxHeight = "0px";
    });

    window.setTimeout(async () => {
      await GlossApi.removeWord(id);
      state.words = state.words.filter((entry) => entry.id !== id);
      if (state.expandedId === id) {
        state.expandedId = null;
      }
      if (state.revealedId === id) {
        state.revealedId = null;
      }
      render();
    }, 220);
  }

  async function toggleSetting(key) {
    const next = {};

    if (key === "mode") {
      next.mode = state.settings.mode === "light" ? "dark" : "light";
    } else if (key === "doubleClick") {
      next.doubleClick = !state.settings.doubleClick;
    } else if (key === "showExamples") {
      next.showExamples = !state.settings.showExamples;
    }

    state.settings = await GlossApi.setSettings(next);
    render();
  }

  async function setTheme(theme) {
    if (!GlossApi.THEMES.includes(theme) || theme === state.settings.theme) {
      return;
    }

    state.settings = await GlossApi.setSettings({ theme });
    render();
  }

  async function clearWords() {
    if (!state.words.length) {
      return;
    }

    if (!state.clearArmed) {
      state.clearArmed = true;
      window.clearTimeout(state.clearTimer);
      state.clearTimer = window.setTimeout(() => {
        state.clearArmed = false;
        renderSettings();
      }, 4200);
      renderSettings();
      return;
    }

    window.clearTimeout(state.clearTimer);
    state.clearArmed = false;
    await GlossApi.clearBank();
    state.words = [];
    state.expandedId = null;
    state.revealedId = null;
    render();
  }

  async function load() {
    const [bank, settings] = await Promise.all([
      GlossApi.getBank(),
      GlossApi.getSettings()
    ]);
    state.words = bank.words;
    state.settings = settings;
    render();
  }

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeTab = tab.dataset.tab;
      state.revealedId = null;
      render();
    });
  });

  els.search.addEventListener("input", () => {
    state.query = els.search.value.trim();
    state.expandedId = null;
    state.revealedId = null;
    renderWords();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") {
      return;
    }

    if (changes[GlossApi.BANK_KEY]) {
      state.words = (changes[GlossApi.BANK_KEY].newValue || { words: [] }).words || [];
      render();
    }

    if (changes[GlossApi.SETTINGS_KEY]) {
      state.settings = GlossApi.normalizeSettings(changes[GlossApi.SETTINGS_KEY].newValue || {});
      render();
    }
  });

  load().catch((error) => {
    console.error("[Gloss] popup failed to load", error);
    render();
  });
})();
