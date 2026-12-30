# Gloss extension: design decisions

The website has its own record in `docs/DESIGN.md`. This one covers the card and the popup.

**Product** A dictionary beside the sentence you are reading. Hear the word, get the plain meaning, go back to the page.

**Dial** Card 1, because it interrupts reading and opens many times a day. Popup 1. Listen button and empty state 2.

**Goals, ranked** 1 understand the word · 2 hear it · 3 keep it

**Salience map** One emphasized element: the Listen button. Size (56px, everything else 40), fill (the only filled primary), shape (a seal inside a pill). The headword leads by type size. Save, Slow and synonyms sit a tier down.

**Moments**
| Moment | What happens |
|---|---|
| Input (typing, scrolling) | Nothing moves |
| Routine (open card, save, switch) | Under 250ms; the bookmark bounces once |
| Waiting | The seal morphs, after a 150ms delay so cached words never flash it |
| Hero: hearing the word | The seal opens from a circle into a cookie and turns while the voice speaks |
| Stress (no entry, offline) | Plain words and one next step, no motion |

**Subject world** The speaking voice, the margin note, the bound dictionary.

**Signature**
- Shape: the seal, a circle that ripples when there is sound. Used for the speaker, the loader, theme swatches and the empty state. No other library shapes.
- Type: one family. Google Sans Flex when installed, then the system's variable face. Weight carries meaning: the stressed syllable is 800, the rest 500.
- Color: the seven existing themes, by role. Primary is only for Listen, links and part-of-speech labels. Tertiary is only for slang.
- Motion: expressive springs on the seal and bookmark, effects curves on color. Press tightens the radius and never bounces.
- Feel: the sound is the word itself. No interface sounds.
- Voice: plain, not childish · brief, not curt · warm, not chatty

**Tokens** `lib/entry.css` (shape, space, motion), `lib/themes.css` (color)

**Order of meanings** Simple English first. Two senses of the first part of speech, one of each other, slang always visible, the rest behind "Show more".

**Calm path** Reduced motion: no turning, morphing or travel. The seal still changes shape and the status line still says what is playing. State is never color alone.

**Default avoided** A purple card with a pill badge per part of speech, a blob in the corner and IPA nobody can read.

**Not built** Streaks, quizzes, word of the day, interface sounds, a mascot, accounts.

**Rules broken** Synonym chips are 36px tall with a 48px hit area. Popup rows hold two controls (open, listen) because hearing a saved word is the reason to come back.

**Last reviewed** 30 December 2026
