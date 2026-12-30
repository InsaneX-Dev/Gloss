importScripts("../lib/api.js", "../lib/dictionary.js");

const MENU_ID = "gloss-define-selection";

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Define with Gloss",
      contexts: ["selection"]
    });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  createContextMenu();
  await GlossDictionary.pruneCache();
});

chrome.runtime.onStartup.addListener(() => {
  createContextMenu();
  GlossDictionary.pruneCache().catch((error) => console.warn("[Gloss] cache cleanup failed", error));
});

/* ---------- pronunciation ---------- */

const OFFSCREEN_PATH = "offscreen/offscreen.html";
let offscreenReady = null;

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) {
    return;
  }
  offscreenReady = offscreenReady || chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ["AUDIO_PLAYBACK"],
    justification: "Plays the recorded pronunciation of a word."
  }).finally(() => {
    offscreenReady = null;
  });
  await offscreenReady;
}

async function playRecording(url, slow) {
  await ensureOffscreen();
  const result = await chrome.runtime.sendMessage({ target: "offscreen", type: "play", url, slow });
  if (!result || result.error) {
    throw new Error((result && result.error) || "Recording did not play");
  }
}

/* The computer's own voice, for words nobody has recorded yet. */
function speak(word, accent, slow) {
  return new Promise((resolve, reject) => {
    chrome.tts.speak(word, {
      lang: accent === "uk" ? "en-GB" : "en-US",
      rate: slow ? 0.5 : 0.9,
      onEvent: (event) => {
        if (["end", "interrupted", "cancelled"].includes(event.type)) {
          resolve();
        } else if (event.type === "error") {
          reject(new Error(event.errorMessage || "No voice available"));
        }
      }
    }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      }
    });
  });
}

async function findRecording(message) {
  const recordings = await GlossDictionary.findRecordings(message.word, message.recordings);
  const { accent } = await GlossApi.getSettings();
  return { accent, recording: GlossDictionary.pickRecording(recordings, accent) };
}

async function stopAudio() {
  chrome.tts.stop();
  if (await chrome.offscreen.hasDocument()) {
    await chrome.runtime.sendMessage({ target: "offscreen", type: "stop" });
  }
}

/* Answers when the sound has finished, so the button knows when to settle. */
async function pronounce(message) {
  const { accent, recording } = await findRecording(message);
  await stopAudio();
  if (recording) {
    try {
      await playRecording(recording.url, Boolean(message.slow));
      return { kind: "recording", accent: recording.accent };
    } catch (error) {
      console.warn("[Gloss] recording failed, using the computer voice", error);
    }
  }
  await speak(message.word, accent, Boolean(message.slow));
  return { kind: "voice", accent };
}

async function sendLookupToFrame(tabId, frameId, text) {
  const options = Number.isInteger(frameId) ? { frameId } : undefined;
  return await chrome.tabs.sendMessage(
    tabId,
    {
      type: "gloss:context-lookup",
      text
    },
    options
  );
}

async function injectContentScripts(tabId, frameId) {
  const target = Number.isInteger(frameId)
    ? { tabId, frameIds: [frameId] }
    : { tabId };

  await chrome.scripting.executeScript({
    target,
    files: ["lib/api.js", "lib/entry.js", "content/content.js"]
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab || !tab.id) {
    return;
  }

  const frameId = Number.isInteger(info.frameId) ? info.frameId : undefined;
  const text = info.selectionText || "";

  (async () => {
    try {
      await sendLookupToFrame(tab.id, frameId, text);
      return;
    } catch (firstError) {
      try {
        await injectContentScripts(tab.id, frameId);
        await sendLookupToFrame(tab.id, frameId, text);
      } catch (secondError) {
        console.warn("[Gloss] could not show popup on this page", secondError || firstError);
      }
    }
  })();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string" || message.target === "offscreen") {
    return false;
  }

  (async () => {
    switch (message.type) {
      case "gloss:lookup":
        return { data: await GlossDictionary.lookupWord(message.word) };
      case "gloss:audio-info": {
        const { accent, recording } = await findRecording(message);
        return recording ? { kind: "recording", accent: recording.accent } : { kind: "voice", accent };
      }
      case "gloss:pronounce":
        return await pronounce(message);
      case "gloss:stop-audio":
        await stopAudio();
        return { stopped: true };
      case "gloss:save":
        return await GlossApi.saveWord(message.data, message.displayWord);
      case "gloss:unsave":
        return await GlossApi.unsaveWord(message.word);
      case "gloss:is-saved":
        return { saved: await GlossApi.isWordSaved(message.word) };
      case "gloss:list-words":
        return await GlossApi.getBank();
      case "gloss:remove-word":
        return await GlossApi.removeWord(message.id);
      case "gloss:clear-bank":
        await GlossApi.clearBank();
        return { cleared: true };
      case "gloss:get-settings":
        return { settings: await GlossApi.getSettings() };
      case "gloss:set-settings":
        return { settings: await GlossApi.setSettings(message.settings) };
      default:
        return { error: "Unknown Gloss message" };
    }
  })()
    .then((response) => sendResponse(response))
    .catch((error) => {
      if (error.code !== "not-found") {
        console.warn("[Gloss] message failed", error);
      }
      sendResponse({ error: error.message || "Gloss request failed", code: error.code || "failed" });
    });

  return true;
});
