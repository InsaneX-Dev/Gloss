<p align="center">
  <img src="assets/icons/icon128.png" width="72" height="72" alt="">
</p>

<h1 align="center">Gloss</h1>

<p align="center">A free, open-source dictionary for Chrome. Right-click any word or phrase and its definition opens beside it, slang included.</p>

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
- **Slang included.** Definitions come from [Wiktionary](https://en.wiktionary.org), so newer words like *aura farming*, *clanker* and *unc* are covered. If Wiktionary has no entry, Gloss asks the [Free Dictionary API](https://dictionaryapi.dev).
- **Word bank.** Save words from the card and find them later in the toolbar popup.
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

No account, no analytics, no server of its own. The only thing that leaves your browser is the word you asked to define, sent to Wiktionary or the Free Dictionary API. Your word bank, settings and cache stay in local storage on your computer. Every permission is explained in [PRIVACY.md](PRIVACY.md).

## How it's built

Plain JavaScript on Manifest V3. No framework, no dependencies, no build step, so the code here is exactly what runs in your browser.

```
manifest.json            permissions, icons, entry points
background/              service worker: right-click menu, card injection
content/                 the definition card, drawn in a shadow root
lib/api.js               Wiktionary and Free Dictionary lookups, cache, storage
lib/themes*.css          the seven themes
popup/                   toolbar popup: word bank and settings
assets/                  icons and shapes
```

To work on it, load the folder unpacked as above, edit, then click reload on the extensions page.

## Contributing

Bug reports and pull requests are welcome. For anything bigger than a fix, open an issue first so we can talk it through.

## Credits

Definitions from [Wiktionary](https://en.wiktionary.org), available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and the [Free Dictionary API](https://dictionaryapi.dev).

## License

[MIT](LICENSE)
