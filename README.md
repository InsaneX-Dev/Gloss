<p align="center">
  <img src="assets/icons/icon128.png" width="72" height="72" alt="">
</p>

<h1 align="center">Gloss</h1>

<p align="center">A free, open-source dictionary for Chrome. Right-click any word to hear it and read what it means, slang included.</p>

<p align="center">
  <a href="https://github.com/InsaneX-Dev/Gloss/releases/latest"><b>Download</b></a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="https://github.com/InsaneX-Dev/Gloss/issues">Report a bug</a>
</p>

<p align="center">
  <img src="store/screenshot.png" width="560" alt="The Gloss card showing the definition of “aura farming” next to the selected phrase">
</p>

## What it does

- **Define without leaving the page.** Select a word or phrase, right-click, choose **Define with Gloss**. The card opens next to your selection.
- **Google's definitions.** Short, clear entries with examples and similar words, the same ones Google shows. If Google is busy or has no entry, [Open English WordNet](https://en-word.net) and [Wiktionary](https://en.wiktionary.org) step in. The most useful meanings show first and the rest are one click away.
- **Hear it.** Play a real recording in a UK or US accent, at normal or slow speed. The button shows how to say the word: *uh·**fem**·uh·ruhl*. If nobody has recorded a word in your accent, your browser's natural voice reads it.
- **Slang included.** Newer words like *aura farming*, *clanker* and *unc* are covered.
- **Any form of a word.** Look up *ran* and Gloss explains *run*.
- **Look up from the toolbar.** Type any word in the popup, or come back to the ones you saved.
- **Seven themes**, each in light and dark: creative, social, luxury, wellness, dashboard, finance and fitness.
- **Double-click to define** is there if you want it. It starts off, so selecting text while you read works as usual.
- **Fast repeat lookups.** Definitions are cached on your computer for seven days and work offline.

## Install

Gloss isn't in the Chrome Web Store yet, so you load it yourself. It takes a minute.

1. Download the zip from the [latest release](https://github.com/InsaneX-Dev/Gloss/releases/latest) and unzip it, or clone the repo:
   ```
   git clone https://github.com/InsaneX-Dev/Gloss.git
   ```
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped `Gloss` folder.

It works the same way in Edge (`edge://extensions`), Brave and other Chromium browsers.

To update, unzip the new release into the same folder, replacing the old files, then click the reload arrow on Gloss in `chrome://extensions`. Your word bank and settings are kept as long as the folder stays in the same place.

## Privacy

No account, no analytics, no server of its own. The only thing that leaves your browser is the word you asked to define, sent to the open dictionaries listed in the privacy policy. Your word bank, settings and cache stay in local storage on your computer. Every permission is explained in [PRIVACY.md](PRIVACY.md).

## How it's built

Plain JavaScript on Manifest V3. No framework, no dependencies, no build step, so the code here is exactly what runs in your browser.

```
manifest.json            permissions, icons, entry points
background/              service worker: right-click menu, card injection
content/                 the definition card, drawn in a shadow root
offscreen/               plays recordings, where a page's rules can't block them
lib/dictionary.js        the dictionaries, pronunciation and the cache
lib/entry.js, entry.css  the dictionary entry, shared by the card and the popup
lib/api.js               settings and saved words
lib/themes.css           the seven themes
popup/                   toolbar popup: look up, saved words and settings
assets/                  icons and shapes
```

To work on it, load the folder unpacked as above, edit, then click reload on the extensions page.

## Contributing

Bug reports and pull requests are welcome. For anything bigger than a fix, open an issue first so we can talk it through.

## Credits

Definitions from Google, which licenses them from Oxford Languages, through an undocumented Google Translate address that may change or stop working. Also from [Wiktionary](https://en.wiktionary.org) (through [freedictionaryapi.com](https://freedictionaryapi.com)), available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and [Open English WordNet](https://en-word.net), available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Gloss is not affiliated with Google or Oxford. Recordings are by volunteers on [Wikimedia Commons](https://commons.wikimedia.org), each under the license on its file page.

## License

[MIT](LICENSE)
