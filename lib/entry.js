/*
 * The dictionary entry, shared by the card on the page and the toolbar popup.
 * GlossEntry.mount(container, options).show(word) runs a whole lookup:
 * waiting, the entry or a problem, listening, saving and moving between words.
 */
(function attachGlossEntry(global) {
  "use strict";

  const SOURCES = {
    simple: "Simple English Wiktionary",
    wordnet: "Open English WordNet",
    freedict: "Wiktionary",
    wiktionary: "Wiktionary",
    freedictionary: "Free Dictionary"
  };
  const RECORDINGS = { us: "US recording", uk: "UK recording", au: "Australian recording", any: "Recording" };

  const ICONS = {
    speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path class="g-wave" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    close: '<path d="m7 7 10 10M17 7 7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    back: '<path d="M11 6l-6 6 6 6M5.5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    chevron: '<path d="m7 10 5 5 5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    bookmark: '<path class="g-ribbon" d="M7 5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V20l-5-3.6L7 20V5.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'
  };

  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${ICONS[name]}</svg>`;
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /* "uh·FEM·uh·ruhl": the stressed syllable is set heavier instead of louder. */
  function respellingMarkup(respelling) {
    return escapeHtml(respelling)
      .split("·")
      .map((part) => part.replace(/[A-Z]+/g, (loud) => `<b>${loud.toLowerCase()}</b>`))
      .join("·<wbr>");
  }

  function soundFor(data, accent) {
    const sounds = data.pronunciation || {};
    return sounds[accent] || sounds.us || sounds.uk || { ipa: data.phonetic || null, respelling: null };
  }

  function highlight(example, words) {
    const stems = words
      .filter(Boolean)
      .map((word) => word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!stems.length) {
      return escapeHtml(example);
    }
    const pattern = new RegExp(`(?<![\\p{L}])((?:${stems.join("|")})\\p{L}{0,3})(?![\\p{L}])`, "giu");
    return example
      .split(pattern)
      .map((part, index) => (index % 2 ? `<b>${escapeHtml(part)}</b>` : escapeHtml(part)))
      .join("");
  }

  /* An example that already contains quotation marks is left as it is. */
  function quoted(markup, example) {
    return /["“”]/.test(example) ? markup : `“${markup}”`;
  }

  /* ---------- meanings ---------- */

  function senseMarkup(sense, options) {
    const labels = (sense.labels || []).length
      ? `<span class="g-label">${escapeHtml(capitalize(sense.labels.join(", ")))}.</span> `
      : "";
    const example = options.showExamples && sense.example
      ? `<p class="g-example">${quoted(highlight(sense.example, options.words), sense.example)}</p>`
      : "";
    const synonyms = options.similar ? (sense.synonyms || []).slice(0, 4) : [];
    const similar = synonyms.length
      ? `<div class="g-similar" role="group" aria-label="Similar words">${synonyms
        .map((word) => `<button class="g-chip" type="button" data-word="${escapeHtml(word)}">${escapeHtml(word)}</button>`)
        .join("")}</div>`
      : "";
    return `<li${options.hidden ? " data-more hidden" : ""}><p class="g-meaning">${labels}${escapeHtml(sense.definition)}</p>${example}${similar}</li>`;
  }

  function groupMarkup(group, options) {
    const slang = group.partOfSpeech === "slang";
    const definitions = group.definitions || [];
    const title = slang
      ? '<h3 class="g-pos is-slang"><span>Slang</span><small>from Wiktionary</small></h3>'
      : `<h3 class="g-pos"><span>${escapeHtml(capitalize(group.partOfSpeech || "meaning"))}</span>${options.note ? `<small>${escapeHtml(options.note)}</small>` : ""}</h3>`;
    const senses = definitions
      .map((sense, index) => senseMarkup(sense, {
        showExamples: options.showExamples,
        words: options.words,
        similar: index === 0,
        hidden: !options.hidden && index >= options.visible
      }))
      .join("");
    return [
      `<section class="g-group${options.lead ? " g-lead" : ""}"${options.hidden ? " data-more hidden" : ""}>`,
      title,
      `<ol class="g-senses${definitions.length > 1 ? " is-numbered" : ""}">${senses}</ol>`,
      "</section>"
    ].join("");
  }

  function meaningsMarkup(data, settings) {
    const words = [data.word, data.base && data.base.word];
    const showExamples = settings.showExamples !== false;
    const groups = data.meanings || [];
    const slang = groups.filter((group) => group.partOfSpeech === "slang");
    const plain = groups.filter((group) => group.partOfSpeech !== "slang");
    let hiddenCount = 0;

    const render = (group, options) => {
      const total = (group.definitions || []).length;
      hiddenCount += options.hidden ? total : Math.max(0, total - options.visible);
      return groupMarkup(group, Object.assign({ words, showExamples }, options));
    };

    const main = plain.map((group, index) => render(group, {
      lead: index === 0,
      visible: index === 0 ? 2 : 1,
      hidden: index >= 3
    }));
    const extras = (data.extras || []).map((group) => render(group, {
      visible: 0,
      hidden: true,
      note: "from WordNet"
    }));
    const more = hiddenCount
      ? `<button class="g-button g-more" type="button" aria-expanded="false" data-count="${hiddenCount}"><span>${moreLabel(hiddenCount, false)}</span>${icon("chevron")}</button>`
      : "";
    return [
      ...main,
      ...slang.map((group) => render(group, { visible: 2, hidden: false })),
      ...extras,
      more
    ].join("");
  }

  function moreLabel(count, expanded) {
    if (expanded) {
      return "Show fewer";
    }
    return count === 1 ? "Show 1 more meaning" : `Show ${count} more meanings`;
  }

  /* ---------- the view ---------- */

  function mount(container, options) {
    const { send, onClose, onBack } = options;
    let settings = Object.assign({}, GlossApi.DEFAULT_SETTINGS, options.settings || {});
    let lookupId = 0;
    let playId = 0;
    let trail = [];
    let data = null;

    const find = (selector) => container.querySelector(selector);

    function headMarkup(word, extra) {
      const back = trail.length > 1 || onBack;
      return [
        `<header class="g-head${back ? " has-back" : ""}">`,
        back ? `<button class="g-button is-icon g-back" type="button" aria-label="Back">${icon("back")}</button>` : "",
        `<div class="g-title"><h2 class="g-word${word.length > 18 ? " is-long" : ""}" tabindex="-1">${escapeHtml(word)}</h2>${extra || ""}</div>`,
        onClose ? `<button class="g-button is-icon g-close" type="button" aria-label="Close">${icon("close")}</button>` : "",
        "</header>"
      ].join("");
    }

    function draw(markup) {
      const hadFocus = container.contains(container.getRootNode().activeElement);
      container.innerHTML = `<div class="g-entry">${markup}<p class="g-hidden" role="status"></p></div>`;
      const on = (selector, handler) => {
        const element = find(selector);
        if (element) {
          element.addEventListener("click", handler);
        }
      };
      on(".g-close", onClose);
      on(".g-back", goBack);
      on(".g-listen", () => listen(false));
      on(".g-slow", () => listen(true));
      on(".g-save", toggleSaved);
      on(".g-more", toggleMore);
      on(".g-retry", () => load(trail[trail.length - 1]));
      container.querySelectorAll("[data-word]").forEach((element) => {
        element.addEventListener("click", () => show(element.dataset.word));
      });
      if (hadFocus) {
        find(".g-word").focus({ preventScroll: true });
      }
    }

    function announce(text) {
      const status = find("[role='status']");
      if (status) {
        status.textContent = text;
      }
    }

    function drawWaiting(word) {
      draw(`${headMarkup(word)}<div class="g-wait" role="progressbar" aria-label="Looking up ${escapeHtml(word)}"></div>`);
    }

    function drawProblem(word, code) {
      const search = `https://www.google.com/search?q=${encodeURIComponent(`define ${word}`)}`;
      const body = code === "not-found"
        ? `<p>None of the dictionaries has this one. Check the spelling, or try a shorter phrase.</p><a class="g-button is-tonal" href="${escapeHtml(search)}" target="_blank" rel="noopener noreferrer">Search the web</a>`
        : '<p>The dictionaries can’t be reached right now. Check your connection, then try again.</p><button class="g-button is-tonal g-retry" type="button">Try again</button>';
      draw(`${headMarkup(word)}<div class="g-problem">${body}</div>`);
      announce(code === "not-found" ? "No definition found" : "The dictionaries can’t be reached");
    }

    function drawEntry(saved) {
      const sound = soundFor(data, settings.accent);
      const base = data.base
        ? `<p class="g-base">${data.base.also ? "Also the " : ""}${escapeHtml(data.base.also ? data.base.note : capitalize(data.base.note))} <button class="g-link" type="button" data-word="${escapeHtml(data.base.word)}">${escapeHtml(data.base.word)}</button></p>`
        : "";
      const source = SOURCES[data.source] || "Wiktionary";
      const sourceMarkup = data.sourceUrl
        ? `<a class="g-link" href="${escapeHtml(data.sourceUrl)}" target="_blank" rel="noopener noreferrer">${source}</a>`
        : `<span>${source}</span>`;

      draw([
        headMarkup(data.displayWord || data.word, base),
        '<div class="g-voice">',
        `<button class="g-listen" type="button" aria-label="Listen to ${escapeHtml(data.word)}">`,
        `<span class="g-seal">${icon("speaker")}</span>`,
        `<span>${sound.respelling ? respellingMarkup(sound.respelling) : "Listen"}</span>`,
        "</button>",
        '<button class="g-button is-tonal g-slow" type="button" aria-label="Listen slowly">Slow</button>',
        "</div>",
        `<p class="g-sound">${escapeHtml(sound.ipa || "")}</p>`,
        `<div class="g-body">${meaningsMarkup(data, settings)}</div>`,
        `<footer class="g-foot">${sourceMarkup}`,
        `<button class="g-button is-tonal g-save" type="button" aria-pressed="${saved}">${icon("bookmark")}<span>${saved ? "Saved" : "Save"}</span></button>`,
        "</footer>"
      ].join(""));
      describeSound();
    }

    function showSound(info) {
      const line = find(".g-sound");
      if (line && data) {
        const label = info.kind === "recording" ? RECORDINGS[info.accent] || RECORDINGS.any : "Computer voice";
        line.textContent = [soundFor(data, settings.accent).ipa, label].filter(Boolean).join(" · ");
      }
    }

    async function describeSound() {
      const current = data;
      try {
        const info = await send("gloss:audio-info", { word: current.word, recordings: current.recordings });
        if (current === data) {
          showSound(info);
        }
      } catch {
        /* The line keeps showing the phonetic spelling. */
      }
    }

    async function listen(slow) {
      const voice = find(".g-voice");
      const id = ++playId;
      voice.classList.add("is-playing");
      announce(slow ? "Playing slowly" : "Playing");
      try {
        const info = await send("gloss:pronounce", { word: data.word, recordings: data.recordings, slow });
        if (id === playId && voice.isConnected) {
          showSound(info);
          announce("");
        }
      } catch {
        if (id === playId && voice.isConnected) {
          find(".g-sound").textContent = "No sound available for this word";
          announce("No sound available for this word");
        }
      } finally {
        if (id === playId) {
          voice.classList.remove("is-playing");
        }
      }
    }

    function setSaved(button, saved) {
      button.setAttribute("aria-pressed", String(saved));
      button.querySelector("span").textContent = saved ? "Saved" : "Save";
      button.classList.toggle("just-saved", saved);
    }

    async function toggleSaved() {
      const button = find(".g-save");
      const saving = button.getAttribute("aria-pressed") !== "true";
      setSaved(button, saving);
      try {
        await send(saving ? "gloss:save" : "gloss:unsave", saving
          ? { data, displayWord: data.displayWord || data.word }
          : { word: data.word });
      } catch (error) {
        console.error("[Gloss] saving failed", error);
        if (button.isConnected) {
          setSaved(button, !saving);
          announce("That did not work. Try again.");
        }
      }
    }

    function toggleMore() {
      const button = find(".g-more");
      const expanded = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(expanded));
      button.querySelector("span").textContent = moreLabel(Number(button.dataset.count), expanded);
      container.querySelectorAll("[data-more]").forEach((element) => {
        element.hidden = !expanded;
      });
    }

    async function load(step) {
      const id = ++lookupId;
      const current = () => id === lookupId;
      data = null;

      /* Saved words open at once, and never need the network. */
      if (step.stored && step.stored.v === 2) {
        data = step.stored;
        drawEntry(true);
        return;
      }

      drawWaiting(step.word);
      try {
        const response = await send("gloss:lookup", { word: step.word });
        const saved = await send("gloss:is-saved", { word: response.data.word });
        if (current()) {
          data = response.data;
          drawEntry(Boolean(saved.saved));
        }
      } catch (error) {
        if (!current()) {
          return;
        }
        if (step.stored) {
          data = step.stored;
          drawEntry(true);
        } else {
          drawProblem(step.word, error.code);
        }
      }
    }

    function show(word, stored) {
      stopAudio();
      const step = { word: GlossApi.normalizeLookupText(word), stored: stored || null };
      trail.push(step);
      return load(step);
    }

    function goBack() {
      stopAudio();
      if (trail.length > 1) {
        trail.pop();
        load(trail[trail.length - 1]);
      } else if (onBack) {
        onBack();
      }
    }

    function stopAudio() {
      if (find(".g-voice.is-playing")) {
        playId += 1;
        send("gloss:stop-audio").catch(() => {});
      }
    }

    function destroy() {
      stopAudio();
      lookupId += 1;
      trail = [];
      data = null;
      container.textContent = "";
    }

    return {
      show,
      destroy,
      reset() { trail = []; },
      setSettings(next) { settings = Object.assign({}, settings, next); }
    };
  }

  function sendMessage(type, payload) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(Object.assign({ type }, payload || {}), (response) => {
        const failure = chrome.runtime.lastError;
        if (failure || (response && response.error)) {
          const error = new Error(failure ? failure.message : response.error);
          error.code = response && response.code;
          reject(error);
          return;
        }
        resolve(response || {});
      });
    });
  }

  global.GlossEntry = { mount, sendMessage, escapeHtml, icon };
})(globalThis);
