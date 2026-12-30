/*
 * Plays recorded pronunciations. A page's security policy can block audio from
 * other sites, so playback happens here instead of inside the page.
 */
(function initGlossAudio() {
  "use strict";

  const SLOW_RATE = 0.6;
  const LOAD_TIMEOUT_MS = 6000;
  let current = null;

  function stop() {
    if (current) {
      current.audio.pause();
      current.finish({ stopped: true });
    }
  }

  function play(url, slow) {
    stop();
    return new Promise((resolve) => {
      const audio = new Audio(url);
      let timer = 0;
      const playback = {
        audio,
        finish(result) {
          window.clearTimeout(timer);
          if (current === playback) {
            current = null;
          }
          resolve(result);
        }
      };
      current = playback;
      timer = window.setTimeout(() => {
        audio.pause();
        playback.finish({ error: "The recording took too long to load" });
      }, LOAD_TIMEOUT_MS);
      audio.preservesPitch = true;
      audio.playbackRate = slow ? SLOW_RATE : 1;
      audio.addEventListener("playing", () => window.clearTimeout(timer));
      audio.addEventListener("ended", () => playback.finish({ ended: true }));
      audio.addEventListener("error", () => playback.finish({ error: "The recording could not be loaded" }));
      audio.play().catch((error) => {
        if (current === playback) {
          playback.finish({ error: error.message });
        }
      });
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.target !== "offscreen") {
      return false;
    }
    if (message.type === "play") {
      play(message.url, message.slow).then(sendResponse);
      return true;
    }
    if (message.type === "stop") {
      stop();
      sendResponse({ stopped: true });
    }
    return false;
  });
})();
