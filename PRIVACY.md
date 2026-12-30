# Privacy policy

_Last updated: 30 December 2026_

Gloss is a dictionary extension. It has no account, no analytics, no ads and no server of its own. The developer never receives any of your data.

## What leaves your browser

Only the word or phrase you ask Gloss to define (up to 50 characters), and only when you ask:

- when you right-click a selection and choose **Define with Gloss**, or
- when you double-click a word, if you turned on **Double-click to define** in Settings, or
- when you look a word up in the toolbar popup, or choose a linked word in a definition.

That text is sent to:

1. **Google** (`translate.googleapis.com`), for definitions.
2. **Wiktionary** (`en.wiktionary.org`), run by the Wikimedia Foundation, to find recordings. When you play a recording, it is loaded from `upload.wikimedia.org`.
3. **Open English WordNet** (`en-word.net`), for definitions.
4. **Free Dictionary API** (`freedictionaryapi.com`), for slang, word forms and pronunciation.

If a word has no recording in your accent, a voice in your browser reads it when you press Listen. In Chrome that is a Google voice, and in Edge a Microsoft voice. Both run online, so the word is sent to that company. If neither is available, the voice installed on your computer is used. If a word has no entry, **Search the web** opens a Google search for it, only if you click it.

Dictionary requests are sent without cookies. Like any website you visit, these services can see the request itself, including your IP address and browser version, and their own policies apply: the [Google Privacy Policy](https://policies.google.com/privacy), the [Wikimedia Foundation Privacy Policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy), [en-word.net](https://en-word.net/) and [freedictionaryapi.com](https://freedictionaryapi.com/).

## What stays on your computer

Gloss uses the browser's local extension storage for:

- your **word bank**: the words you save, their definitions and the date you saved them
- your **settings**: accent, theme, light or dark mode, examples on or off, double-click on or off
- a **cache** of definitions you looked up and where their recordings are, kept for seven days so repeat lookups are fast and work offline

None of this is uploaded or synced between devices. You can clear your word bank from Settings, and removing Gloss deletes all of it.

## What Gloss reads on a page

Gloss reads the text you select when you ask for a definition, and where your pointer is so it can place the card next to it. It does not read, store or send anything else from the pages you visit, and it does not track your browsing.

## Permissions

| Permission | Why Gloss needs it |
|---|---|
| `contextMenus` | Adds **Define with Gloss** to the right-click menu. |
| `storage` | Keeps your word bank, settings and the definition cache on your computer. |
| `offscreen` | Plays recordings in the background, because some websites block audio from elsewhere. |
| `tts` | Reads a word aloud when it has no recording in your accent. |
| `activeTab`, `scripting` | Shows the card in tabs that were already open before you installed Gloss. |
| Access to all websites | Lets the card appear on any page, including embedded frames. |
| `translate.googleapis.com`, `en.wiktionary.org`, `en-word.net`, `freedictionaryapi.com` | The dictionaries Gloss asks for definitions and recordings. |

## Changes

If this policy changes, the new version will be published in this file with a new date.

## Contact

Questions or concerns: [open an issue](https://github.com/InsaneX-Dev/Gloss/issues).
