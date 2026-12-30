(function initGlossContent() {
  "use strict";

  if (globalThis.__glossContentLoaded) {
    return;
  }
  globalThis.__glossContentLoaded = true;

  const HOST_ID = "gloss-popup";
  const CARD_WIDTH = 360;
  const MAX_CARD_HEIGHT = 520;
  const COMFORTABLE_HEIGHT = 380;
  const MARGIN = 12;
  const GAP = 10;
  const MAX_LOOKUP_LENGTH = 50;
  const STYLES = ["lib/themes.css", "lib/entry.css", "content/content.css"];

  let host = null;
  let card = null;
  let view = null;
  let anchorNode = null;
  let anchorText = "";
  let openId = 0;
  let selectionTimer = 0;
  let lastPointer = null;

  const { sendMessage } = GlossEntry;

  /* ---------- the selection ---------- */

  function inputSelection() {
    const active = document.activeElement;
    if (
      (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
      typeof active.selectionStart === "number" &&
      active.selectionStart !== active.selectionEnd
    ) {
      return active.value.slice(active.selectionStart, active.selectionEnd);
    }
    return "";
  }

  function selectedText() {
    const selection = window.getSelection();
    return GlossApi.normalizeLookupText(inputSelection() || (selection ? selection.toString() : ""));
  }

  function selectionRect() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return null;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    return rect.width || rect.height ? rect : range.getClientRects()[0] || null;
  }

  function pointRect(x, y) {
    return { left: x, right: x, top: y, bottom: y, width: 0, height: 0 };
  }

  /* ---------- placing the card ---------- */

  /* Below the word when it fits, above when there is more room there.
     Anchored by the edge nearest the word, so the card grows away from it. */
  function place(rect) {
    const height = window.innerHeight;
    const width = Math.min(CARD_WIDTH, window.innerWidth - MARGIN * 2);
    const center = rect.left + rect.width / 2;
    const left = Math.max(MARGIN, Math.min(center - width / 2, window.innerWidth - width - MARGIN));
    /* The word can be scrolled partly out of view. The card must not follow it. */
    const top = Math.max(0, Math.min(rect.top, height));
    const bottom = Math.max(0, Math.min(rect.bottom, height));
    const below = height - bottom - GAP - MARGIN;
    const above = top - GAP - MARGIN;
    const goAbove = below < COMFORTABLE_HEIGHT && above > below;
    const room = goAbove ? above : below;

    host.style.left = `${Math.round(left)}px`;
    if (room < 260) {
      /* A very short window or frame: use all of it. */
      host.style.top = `${MARGIN}px`;
      host.style.setProperty("--card-room", `${Math.max(120, height - MARGIN * 2)}px`);
    } else {
      host.style[goAbove ? "bottom" : "top"] = `${Math.round(goAbove ? height - top + GAP : bottom + GAP)}px`;
      host.style.setProperty("--card-room", `${Math.min(MAX_CARD_HEIGHT, Math.floor(room))}px`);
    }
    host.style.setProperty("--card-origin", `${Math.round(center - left)}px`);
    card.classList.toggle("is-above", goAbove);
  }

  function loadStyles(root) {
    return Promise.all(STYLES.map((path) => new Promise((resolve) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = chrome.runtime.getURL(path);
      link.addEventListener("load", resolve);
      link.addEventListener("error", resolve);
      root.appendChild(link);
    })));
  }

  async function readSettings() {
    try {
      return GlossApi.normalizeSettings((await sendMessage("gloss:get-settings")).settings);
    } catch {
      return GlossApi.normalizeSettings({});
    }
  }

  /* ---------- opening and closing ---------- */

  async function open(providedText) {
    const word = GlossApi.normalizeLookupText(providedText || selectedText());
    if (!word || word.length > MAX_LOOKUP_LENGTH) {
      return;
    }

    remove();
    const id = ++openId;
    const rect = selectionRect() ||
      (lastPointer && pointRect(lastPointer.x, lastPointer.y)) ||
      pointRect(window.innerWidth / 2, window.innerHeight / 3);
    const selection = window.getSelection();
    anchorNode = selection && selection.anchorNode;
    anchorText = selectedText();

    const settings = await readSettings();
    if (id !== openId) {
      return;
    }

    host = document.createElement("div");
    host.id = HOST_ID;
    host.dataset.theme = settings.theme;
    host.dataset.mode = settings.mode;
    host.style.visibility = "hidden";
    const root = host.attachShadow({ mode: "open" });
    const styled = loadStyles(root);

    card = document.createElement("div");
    card.className = "gloss-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Gloss definition");
    card.style.display = "none";
    root.appendChild(card);

    view = GlossEntry.mount(card, { send: sendMessage, settings, onClose: dismiss });
    place(rect);
    document.documentElement.appendChild(host);
    listenForDismissal();
    view.show(word);

    await styled;
    if (id === openId && host) {
      card.style.display = "";
      host.style.visibility = "";
    }
  }

  function dismiss() {
    if (!card || card.classList.contains("is-leaving")) {
      return;
    }
    const leaving = card;
    leaving.classList.add("is-leaving");
    const finish = () => {
      if (card === leaving) {
        remove();
      }
    };
    leaving.addEventListener("animationend", (event) => {
      if (event.target === leaving) {
        finish();
      }
    });
    window.setTimeout(finish, 220);
  }

  function remove() {
    openId += 1;
    stopListeningForDismissal();
    if (view) {
      view.destroy();
    }
    if (host) {
      host.remove();
    }
    host = null;
    card = null;
    view = null;
    anchorNode = null;
  }

  function onPointerDown(event) {
    if (host && !event.composedPath().includes(host)) {
      dismiss();
    }
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      dismiss();
    }
  }

  function onSelectionChange() {
    window.clearTimeout(selectionTimer);
    selectionTimer = window.setTimeout(() => {
      const text = selectedText();
      if (host && text && text !== anchorText) {
        dismiss();
      }
    }, 80);
  }

  /* Only a scroll that moves the word closes the card, not a carousel elsewhere. */
  function onScroll(event) {
    const scrolled = event.target;
    if (scrolled === document || !anchorNode || (scrolled.contains && scrolled.contains(anchorNode))) {
      dismiss();
    }
  }

  function listenForDismissal() {
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("selectionchange", onSelectionChange, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", dismiss, true);
  }

  function stopListeningForDismissal() {
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("selectionchange", onSelectionChange, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", dismiss, true);
    window.clearTimeout(selectionTimer);
  }

  /* ---------- ways in ---------- */

  document.addEventListener("pointerdown", (event) => {
    lastPointer = { x: event.clientX, y: event.clientY };
  }, true);

  document.addEventListener("dblclick", async (event) => {
    if (host && event.composedPath().includes(host)) {
      return;
    }
    if ((await readSettings()).doubleClick) {
      open();
    }
  }, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === "gloss:context-lookup") {
      open(message.text);
    }
  });
})();
