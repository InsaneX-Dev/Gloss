(function initGlossContent() {
  "use strict";

  if (globalThis.__glossContentLoaded) {
    return;
  }
  globalThis.__glossContentLoaded = true;

  const HOST_ID = "gloss-popup";
  const CARD_WIDTH = 320;
  const VIEWPORT_MARGIN = 12;
  const ESTIMATED_CARD_HEIGHT = 420;
  const MAX_LOOKUP_LENGTH = 50;

  const SHAPES = {
    wavySquare: {
      viewBox: "0 0 280 280",
      path: "M178.73 6.2068C238.87 -19.9132 299.91 41.1269 273.79 101.267L269.47 111.207C261.5 129.577 261.5 150.417 269.47 168.787L273.79 178.727C299.91 238.867 238.87 299.907 178.73 273.787L168.79 269.467C150.42 261.497 129.58 261.497 111.21 269.467L101.27 273.787C41.1281 299.907 -19.9139 238.867 6.20706 178.727L10.5261 168.787C18.5011 150.417 18.5011 129.577 10.5261 111.207L6.20706 101.267C-19.9139 41.1269 41.1281 -19.9132 101.27 6.2068L111.21 10.5269C129.58 18.4969 150.42 18.4969 168.79 10.5269L178.73 6.2068Z"
    },
    cloudBadge: {
      viewBox: "0 0 320 320",
      path: "M308.58 160C334.43 208.16 314.9 251.77 265.07 265.06C251.77 314.9 208.16 334.42 160 308.58C111.83 334.43 68.2196 314.9 54.9296 265.07C5.09958 251.77 -14.4304 208.16 11.4196 160C-14.4304 111.83 5.09958 68.2196 54.9296 54.9296C68.2196 5.09958 111.83 -14.4304 160 11.4196C208.16 -14.4304 251.77 5.09958 265.06 54.9296C314.9 68.2196 334.42 111.83 308.58 160Z"
    }
  };

  let host = null;
  let shadow = null;
  let currentCard = null;
  let currentLookupId = 0;
  let currentWord = "";
  let selectionTimer = 0;
  let lastPointer = null;

  function activeTextSelection() {
    const active = document.activeElement;
    if (
      active &&
      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
      typeof active.selectionStart === "number" &&
      typeof active.selectionEnd === "number" &&
      active.selectionStart !== active.selectionEnd
    ) {
      return active.value.slice(active.selectionStart, active.selectionEnd);
    }

    return "";
  }

  function sendMessage(type, payload) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(Object.assign({ type }, payload || {}), (response) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        if (response && response.error) {
          reject(new Error(response.error));
          return;
        }
        resolve(response || {});
      });
    });
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function closeIcon() {
    return [
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">',
      '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-linecap="round"/>',
      "</svg>"
    ].join("");
  }

  function shapeSvg(shapeName, className) {
    const shape = SHAPES[shapeName];
    if (!shape) {
      return "";
    }
    return [
      `<svg class="${className}" viewBox="${shape.viewBox}" fill="none" aria-hidden="true">`,
      `<path d="${shape.path}" fill="currentColor"></path>`,
      "</svg>"
    ].join("");
  }

  function sourceLabel(source) {
    return source === "freedictionary" ? "via Free Dictionary" : "via Wiktionary";
  }

  function getSelectedText() {
    const inputSelection = activeTextSelection();
    if (inputSelection) {
      return GlossApi.normalizeLookupText(inputSelection);
    }

    const selection = window.getSelection();
    return GlossApi.normalizeLookupText(selection ? selection.toString() : "");
  }

  function selectionRect() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return null;
    }

    const range = selection.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    if (rect && (rect.width || rect.height)) {
      return rect;
    }

    const rects = range.getClientRects();
    if (rects && rects.length) {
      return rects[0];
    }

    return null;
  }

  function fallbackPointerRect() {
    if (!lastPointer) {
      return null;
    }

    return {
      left: lastPointer.x,
      right: lastPointer.x,
      top: lastPointer.y,
      bottom: lastPointer.y,
      width: 0,
      height: 0
    };
  }

  function lookupTarget(providedText) {
    const selectedText = getSelectedText();
    const word = GlossApi.normalizeLookupText(providedText || selectedText);

    if (!word || word.length > MAX_LOOKUP_LENGTH) {
      return null;
    }

    return {
      word,
      rect: selectionRect() || fallbackPointerRect()
    };
  }

  function positionHost(rect) {
    const safeRect = rect || fallbackPointerRect() || {
      left: window.innerWidth / 2,
      right: window.innerWidth / 2,
      top: window.innerHeight / 2,
      bottom: window.innerHeight / 2,
      width: 0,
      height: 0
    };

    const centerX = safeRect.left + safeRect.width / 2;
    const left = clamp(
      centerX - CARD_WIDTH / 2,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, window.innerWidth - CARD_WIDTH - VIEWPORT_MARGIN)
    );
    const hasRoomAbove = safeRect.top >= ESTIMATED_CARD_HEIGHT + VIEWPORT_MARGIN;
    const rawTop = hasRoomAbove
      ? safeRect.top - ESTIMATED_CARD_HEIGHT - VIEWPORT_MARGIN
      : safeRect.bottom + VIEWPORT_MARGIN;
    const maxTop = Math.max(
      VIEWPORT_MARGIN,
      window.innerHeight - ESTIMATED_CARD_HEIGHT - VIEWPORT_MARGIN
    );
    const top = clamp(
      rawTop,
      VIEWPORT_MARGIN,
      maxTop
    );

    host.style.left = `${Math.round(left)}px`;
    host.style.top = `${Math.round(top)}px`;
  }

  async function getAppearance() {
    try {
      const response = await sendMessage("gloss:get-settings");
      const settings = Object.assign({}, GlossApi.DEFAULT_SETTINGS, response.settings || {});
      return {
        mode: settings.mode === "light" ? "light" : "dark",
        theme: GlossApi.THEMES.includes(settings.theme) ? settings.theme : GlossApi.DEFAULT_SETTINGS.theme
      };
    } catch {
      return {
        mode: "dark",
        theme: GlossApi.DEFAULT_SETTINGS.theme
      };
    }
  }

  async function mountHost(rect) {
    const appearance = await getAppearance();
    host = document.createElement("div");
    host.id = HOST_ID;
    host.dataset.theme = appearance.theme;
    host.dataset.mode = appearance.mode;
    positionHost(rect);

    shadow = host.attachShadow({ mode: "open" });
    const themesLink = document.createElement("link");
    themesLink.rel = "stylesheet";
    themesLink.href = chrome.runtime.getURL("lib/themes-shadow.css");
    shadow.appendChild(themesLink);

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = chrome.runtime.getURL("content/content.css");
    shadow.appendChild(link);

    document.documentElement.appendChild(host);
    installDismissListeners();
  }

  function cardMarkup(body) {
    return [
      '<article class="gloss-card" role="dialog" aria-label="Gloss definition">',
      shapeSvg("wavySquare", "gloss-shape-accent"),
      body,
      "</article>"
    ].join("");
  }

  function setCard(html) {
    if (!shadow) {
      return;
    }

    shadow.querySelectorAll(".gloss-card").forEach((node) => node.remove());
    const wrapper = document.createElement("div");
    wrapper.innerHTML = html;
    currentCard = wrapper.firstElementChild;
    shadow.appendChild(currentCard);
    bindCloseButton();
  }

  function renderLoading() {
    setCard(
      cardMarkup([
        '<header class="gloss-header">',
        '<div class="gloss-title-group" aria-hidden="true">',
        '<div class="gloss-skeleton word"></div>',
        '<div class="gloss-skeleton short" style="margin-top: var(--space-2);"></div>',
        "</div>",
        '<div class="gloss-header-actions">',
        `<button class="gloss-btn-close" type="button" aria-label="Close">${closeIcon()}</button>`,
        "</div>",
        "</header>",
        '<div class="gloss-loading" aria-label="Loading definition">',
        '<div class="gloss-skeleton medium"></div>',
        '<div class="gloss-skeleton long"></div>',
        '<div class="gloss-skeleton long"></div>',
        '<div class="gloss-skeleton short"></div>',
        "</div>",
        '<footer class="gloss-footer">',
        '<div class="gloss-source">Looking up definition</div>',
        "</footer>"
      ].join(""))
    );
  }

  function meaningMarkup(meaning, showExamples) {
    const pos = escapeHtml(meaning.partOfSpeech || "meaning");
    const definitions = (meaning.definitions || [])
      .map((definition) => {
        const example = showExamples && definition.example
          ? `<div class="gloss-def-example">${escapeHtml(definition.example)}</div>`
          : "";

        return [
          '<div class="gloss-def-item">',
          `<div class="gloss-def-text">${escapeHtml(definition.definition)}</div>`,
          example,
          "</div>"
        ].join("");
      })
      .join("");

    return [
      '<section class="gloss-meaning-group">',
      `<div class="gloss-pos-badge" data-pos="${pos}">${pos}</div>`,
      `<div class="gloss-def-list">${definitions}</div>`,
      "</section>"
    ].join("");
  }

  function renderLoaded(data, displayWord, saved, settings) {
    const phonetic = data.phonetic
      ? `<div class="gloss-phonetic">${escapeHtml(data.phonetic)}</div>`
      : "";
    const meanings = (data.meanings || [])
      .map((meaning) => meaningMarkup(meaning, settings.showExamples !== false))
      .join("");
    const savedText = saved ? "Saved \u2713" : "Save";

    setCard(
      cardMarkup([
        '<header class="gloss-header">',
        '<div class="gloss-title-group">',
        `<div class="gloss-word">${escapeHtml(displayWord || data.word)}</div>`,
        phonetic,
        "</div>",
        '<div class="gloss-header-actions">',
        `<button class="gloss-btn-save" type="button" data-saved="${saved ? "true" : "false"}" ${saved ? "disabled" : ""}>`,
        `<span class="gloss-btn-label">${savedText}</span>`,
        "</button>",
        `<button class="gloss-btn-close" type="button" aria-label="Close">${closeIcon()}</button>`,
        "</div>",
        "</header>",
        `<div class="gloss-meanings">${meanings}</div>`,
        '<footer class="gloss-footer">',
        `<div class="gloss-source">${escapeHtml(sourceLabel(data.source))}</div>`,
        "</footer>"
      ].join(""))
    );

    const saveButton = currentCard.querySelector(".gloss-btn-save");
    if (saveButton && !saved) {
      saveButton.addEventListener("click", () => saveCurrentWord(saveButton, data, displayWord));
    }
  }

  function renderError(message) {
    const text = message && message !== "No definition found"
      ? "Try again in a moment."
      : "Try a shorter word or phrase.";

    setCard(
      cardMarkup([
        '<header class="gloss-header">',
        '<div class="gloss-title-group">',
        '<div class="gloss-word">No definition found</div>',
        '<div class="gloss-phonetic">Gloss could not find a match</div>',
        "</div>",
        '<div class="gloss-header-actions">',
        `<button class="gloss-btn-close" type="button" aria-label="Close">${closeIcon()}</button>`,
        "</div>",
        "</header>",
        '<div class="gloss-state">',
        shapeSvg("cloudBadge", "gloss-shape-inline"),
        `<div class="gloss-state-text">${escapeHtml(text)}</div>`,
        "</div>",
        '<footer class="gloss-footer">',
        '<div class="gloss-source">Gloss</div>',
        "</footer>"
      ].join(""))
    );
  }

  function bindCloseButton() {
    const closeButton = currentCard && currentCard.querySelector(".gloss-btn-close");
    if (closeButton) {
      closeButton.addEventListener("click", dismissPopup);
    }
  }

  function swapSaveLabel(button, text) {
    const label = button.querySelector(".gloss-btn-label");
    if (!label) {
      return;
    }

    label.classList.add("swapping");
    requestAnimationFrame(() => {
      label.textContent = text;
      requestAnimationFrame(() => {
        label.classList.remove("swapping");
      });
    });
  }

  async function saveCurrentWord(button, data, displayWord) {
    if (button.dataset.saved === "true") {
      return;
    }

    button.disabled = true;
    button.dataset.saved = "true";
    swapSaveLabel(button, "Saved \u2713");

    try {
      await sendMessage("gloss:save", { data, displayWord });
    } catch (error) {
      button.disabled = false;
      button.dataset.saved = "false";
      swapSaveLabel(button, "Save");
      console.error("[Gloss] save failed", error);
    }
  }

  async function showDefinition(providedText) {
    const target = lookupTarget(providedText);
    if (!target) {
      return;
    }

    removePopupImmediately();
    const lookupId = ++currentLookupId;
    currentWord = target.word;
    await mountHost(target.rect);
    renderLoading();

    try {
      const [lookupResponse, savedResponse, settingsResponse] = await Promise.all([
        sendMessage("gloss:lookup", { word: target.word }),
        sendMessage("gloss:is-saved", { word: target.word }),
        sendMessage("gloss:get-settings")
      ]);

      if (lookupId !== currentLookupId || !host) {
        return;
      }

      renderLoaded(
        lookupResponse.data,
        target.word,
        Boolean(savedResponse.saved),
        settingsResponse.settings || GlossApi.DEFAULT_SETTINGS
      );
    } catch (error) {
      if (lookupId !== currentLookupId || !host) {
        return;
      }
      renderError(error.message);
    }
  }

  function dismissPopup() {
    if (!host || !currentCard || currentCard.classList.contains("dismissing")) {
      return;
    }

    currentCard.classList.add("dismissing");
    const fallback = window.setTimeout(removePopupImmediately, 220);
    currentCard.addEventListener(
      "animationend",
      () => {
        window.clearTimeout(fallback);
        removePopupImmediately();
      },
      { once: true }
    );
  }

  function removePopupImmediately() {
    currentLookupId += 1;
    currentWord = "";
    removeDismissListeners();
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
    host = null;
    shadow = null;
    currentCard = null;
  }

  function onDocumentPointerDown(event) {
    if (!host) {
      return;
    }

    const path = event.composedPath ? event.composedPath() : [];
    if (!path.includes(host)) {
      dismissPopup();
    }
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      dismissPopup();
    }
  }

  function onSelectionChange() {
    window.clearTimeout(selectionTimer);
    selectionTimer = window.setTimeout(() => {
      const selected = getSelectedText();
      if (host && selected && selected !== currentWord) {
        dismissPopup();
      }
    }, 80);
  }

  function installDismissListeners() {
    document.addEventListener("pointerdown", onDocumentPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("selectionchange", onSelectionChange, true);
    window.addEventListener("scroll", dismissPopup, true);
    window.addEventListener("resize", dismissPopup, true);
  }

  function removeDismissListeners() {
    document.removeEventListener("pointerdown", onDocumentPointerDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("selectionchange", onSelectionChange, true);
    window.removeEventListener("scroll", dismissPopup, true);
    window.removeEventListener("resize", dismissPopup, true);
    window.clearTimeout(selectionTimer);
  }

  document.addEventListener(
    "pointerdown",
    (event) => {
      lastPointer = { x: event.clientX, y: event.clientY };
    },
    true
  );

  document.addEventListener(
    "dblclick",
    async () => {
      try {
        const response = await sendMessage("gloss:get-settings");
        if (!response.settings || !response.settings.doubleClick) {
          return;
        }
        window.setTimeout(() => showDefinition(), 0);
      } catch (error) {
        console.error("[Gloss] double-click setting read failed", error);
      }
    },
    true
  );

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "gloss:context-lookup") {
      return;
    }
    showDefinition(message.text);
  });
})();
