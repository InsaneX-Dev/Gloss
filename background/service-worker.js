importScripts("../lib/api.js");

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
  await GlossApi.setSettings({});
});

chrome.runtime.onStartup.addListener(createContextMenu);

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
    files: ["lib/api.js", "content/content.js"]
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
  if (!message || typeof message.type !== "string") {
    return false;
  }

  (async () => {
    switch (message.type) {
      case "gloss:lookup":
        return { data: await GlossApi.lookupWord(message.word) };
      case "gloss:save":
        return await GlossApi.saveWord(message.data, message.displayWord);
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
      console.error("[Gloss] message failed", error);
      sendResponse({ error: error.message || "Gloss request failed" });
    });

  return true;
});
