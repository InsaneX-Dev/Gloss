(function initGlossPopup() {
  "use strict";

  const { escapeHtml, icon, sendMessage } = GlossEntry;
  const TRY_WORDS = ["serendipity", "ubiquitous", "aura farming"];

  const root = document.documentElement;
  const byId = (id) => document.getElementById(id);
  const els = {
    tabs: Array.from(document.querySelectorAll("[role='tab']")),
    views: { words: byId("words-view"), settings: byId("settings-view") },
    form: byId("search-form"),
    search: byId("search"),
    list: byId("word-list"),
    detail: byId("detail"),
    accent: byId("accent"),
    themes: byId("themes"),
    count: byId("word-count"),
    clear: byId("clear")
  };

  let words = [];
  let settings = GlossApi.normalizeSettings({});
  let clearTimer = 0;
  let playing = 0;

  const entry = GlossEntry.mount(els.detail, { send: sendMessage, settings, onBack: closeDetail });

  /* ---------- moving around ---------- */

  function selectTab(name, focus) {
    els.tabs.forEach((tab) => {
      const active = tab.dataset.view === name;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) {
        tab.focus();
      }
    });
    Object.entries(els.views).forEach(([key, view]) => {
      view.hidden = key !== name;
    });
    disarmClear();
  }

  function openDetail(word, stored) {
    if (!GlossApi.normalizeLookupText(word)) {
      return;
    }
    els.list.hidden = true;
    els.detail.hidden = false;
    entry.reset();
    entry.show(word, stored);
  }

  function closeDetail() {
    entry.destroy();
    els.detail.hidden = true;
    els.list.hidden = false;
    renderWords();
    els.search.focus();
    els.search.select();
  }

  /* ---------- the word bank ---------- */

  function firstDefinition(item) {
    const group = (item.meanings || [])[0];
    const sense = group && (group.definitions || [])[0];
    return sense ? sense.definition : "";
  }

  function matching(query) {
    const needle = query.toLowerCase();
    const inWord = words.filter((item) => item.word.includes(needle));
    const inMeaning = words.filter((item) => !inWord.includes(item) &&
      (item.meanings || []).some((group) => (group.definitions || [])
        .some((sense) => String(sense.definition).toLowerCase().includes(needle))));
    return inWord.concat(inMeaning);
  }

  function rowMarkup(item) {
    const word = escapeHtml(item.displayWord || item.word);
    return [
      `<li class="word-row" data-id="${escapeHtml(item.id)}">`,
      `<button class="word-open" type="button"><strong>${word}</strong><span>${escapeHtml(firstDefinition(item))}</span></button>`,
      `<button class="g-button is-icon word-listen" type="button" aria-label="Listen to ${word}">${icon("speaker")}</button>`,
      "</li>"
    ].join("");
  }

  function renderWords() {
    const query = GlossApi.normalizeLookupText(els.search.value);
    const found = query ? matching(query) : words;
    const lookup = query
      ? `<button class="g-button is-tonal look-up" type="button">Look up “${escapeHtml(query)}”</button>`
      : "";

    if (!words.length && !query) {
      els.list.innerHTML = [
        '<div class="empty">',
        '<div class="empty-seal" aria-hidden="true"></div>',
        "<h2>Save words worth keeping</h2>",
        "<p>Right-click a word on any page and choose Define with Gloss, or start with one of these.</p>",
        `<div class="g-similar">${TRY_WORDS.map((word) => `<button class="g-chip" type="button" data-try="${word}">${word}</button>`).join("")}</div>`,
        "</div>"
      ].join("");
      return;
    }

    els.list.innerHTML = [
      lookup,
      found.length ? `<h2 class="section">${query ? "In your words" : "Your words"}</h2>` : "",
      found.length ? `<ul class="rows">${found.map(rowMarkup).join("")}</ul>` : ""
    ].join("");
  }

  async function listenTo(row, item) {
    const id = ++playing;
    els.list.querySelectorAll(".is-playing").forEach((other) => other.classList.remove("is-playing"));
    row.classList.add("is-playing");
    try {
      await sendMessage("gloss:pronounce", { word: item.displayWord || item.word, recordings: item.recordings });
    } catch (error) {
      console.warn("[Gloss] could not play", error);
    } finally {
      if (id === playing) {
        row.classList.remove("is-playing");
      }
    }
  }

  /* ---------- settings ---------- */

  function buildThemes() {
    els.themes.innerHTML = GlossApi.THEMES
      .map((theme) => [
        `<button class="theme" type="button" role="radio" data-choose="${theme}">`,
        `<span class="theme-seal" data-theme="${theme}" aria-hidden="true"><i></i></span>`,
        `<span>${theme.charAt(0).toUpperCase()}${theme.slice(1)}</span>`,
        "</button>"
      ].join(""))
      .join("");
  }

  function setChecked(elements, isChecked) {
    elements.forEach((element) => {
      const checked = isChecked(element);
      element.setAttribute("aria-checked", String(checked));
      if (element.getAttribute("role") === "radio") {
        element.tabIndex = checked ? 0 : -1;
      }
    });
  }

  function renderSettings() {
    root.dataset.theme = settings.theme;
    root.dataset.mode = settings.mode;
    entry.setSettings(settings);
    setChecked(els.accent.querySelectorAll("[data-accent]"), (item) => item.dataset.accent === settings.accent);
    setChecked(els.themes.querySelectorAll("[data-choose]"), (item) => item.dataset.choose === settings.theme);
    els.themes.querySelectorAll(".theme-seal").forEach((seal) => {
      seal.dataset.mode = settings.mode;
    });
    setChecked(document.querySelectorAll("[data-setting]"), (item) => (item.dataset.setting === "mode"
      ? settings.mode === "light"
      : settings[item.dataset.setting]));
  }

  function renderCount() {
    els.count.textContent = words.length === 1 ? "1 saved word" : `${words.length} saved words`;
    els.clear.disabled = !words.length;
  }

  async function change(next) {
    settings = await GlossApi.setSettings(next);
    renderSettings();
  }

  function disarmClear() {
    window.clearTimeout(clearTimer);
    els.clear.classList.remove("is-armed");
    els.clear.textContent = "Clear all";
  }

  async function clearWords() {
    if (!els.clear.classList.contains("is-armed")) {
      els.clear.classList.add("is-armed");
      els.clear.textContent = `Delete ${words.length === 1 ? "1 word" : `${words.length} words`}?`;
      clearTimer = window.setTimeout(disarmClear, 5000);
      return;
    }
    disarmClear();
    await GlossApi.clearBank();
  }

  /* Arrow keys move inside tabs and radio groups. */
  function rove(group, selector, choose) {
    group.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      const items = Array.from(group.querySelectorAll(selector));
      const index = items.indexOf(document.activeElement);
      if (!step || index < 0) {
        return;
      }
      event.preventDefault();
      const next = items[(index + step + items.length) % items.length];
      next.focus();
      choose(next);
    });
  }

  /* ---------- wiring ---------- */

  els.tabs.forEach((tab) => tab.addEventListener("click", () => selectTab(tab.dataset.view)));
  rove(els.tabs[0].parentElement, "[role='tab']", (tab) => selectTab(tab.dataset.view, true));

  els.search.addEventListener("input", () => {
    if (!els.detail.hidden) {
      entry.destroy();
      els.detail.hidden = true;
      els.list.hidden = false;
    }
    renderWords();
  });

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    openDetail(els.search.value);
  });

  els.list.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) {
      return;
    }
    if (button.dataset.try) {
      openDetail(button.dataset.try);
      return;
    }
    if (button.classList.contains("look-up")) {
      openDetail(els.search.value);
      return;
    }
    const row = button.closest(".word-row");
    const item = words.find((candidate) => candidate.id === row.dataset.id);
    if (button.classList.contains("word-listen")) {
      listenTo(row, item);
    } else {
      openDetail(item.displayWord || item.word, item);
    }
  });

  document.querySelectorAll("[data-setting]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.setting;
      change(key === "mode"
        ? { mode: settings.mode === "light" ? "dark" : "light" }
        : { [key]: !settings[key] });
    });
  });

  const chooseAccent = (button) => button && change({ accent: button.dataset.accent });
  els.accent.addEventListener("click", (event) => chooseAccent(event.target.closest("[data-accent]")));
  rove(els.accent, "[data-accent]", chooseAccent);

  const chooseTheme = (button) => button && change({ theme: button.dataset.choose });
  els.themes.addEventListener("click", (event) => chooseTheme(event.target.closest("[data-choose]")));
  rove(els.themes, "[data-choose]", chooseTheme);

  els.clear.addEventListener("click", clearWords);

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === "local" && changes[GlossApi.BANK_KEY]) {
      words = (await GlossApi.getBank()).words;
      renderCount();
      if (els.detail.hidden) {
        renderWords();
      }
    }
  });

  async function load() {
    buildThemes();
    const [bank, stored] = await Promise.all([GlossApi.getBank(), GlossApi.getSettings()]);
    words = bank.words;
    settings = stored;
    renderSettings();
    renderCount();
    renderWords();
  }

  load().catch((error) => console.error("[Gloss] popup failed to load", error));
})();
