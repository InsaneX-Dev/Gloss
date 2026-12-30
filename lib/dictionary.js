/*
 * Dictionary lookups. Runs in the service worker only.
 *
 * Three open dictionaries, each used for what it is best at:
 *   Simple English Wiktionary  everyday words, explained in plain sentences
 *   Open English WordNet       short definitions for words Simple English lacks
 *   freedictionaryapi.com      slang, new words, inflections, IPA by accent
 */
(function attachGlossDictionary(global) {
  "use strict";

  const CACHE_PREFIX = "entry2:";
  const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 6000;
  const GRACE_MS = 900;
  const MAX_GROUPS = 6;
  const MAX_DEFINITIONS = 6;
  const MAX_EXTRAS = 4;
  const MAX_SYNONYMS = 6;

  const SIMPLE_API = "https://simple.wiktionary.org/w/api.php";
  const WORDNET_API = "https://en-word.net/api/lemma/";
  const FREE_API = "https://freedictionaryapi.com/api/v1/entries/en/";
  const WIKTIONARY_API = "https://en.wiktionary.org/w/api.php";
  /* Same files as commons.wikimedia.org, which some networks block. */
  const RECORDING_FILE = "https://en.wiktionary.org/wiki/Special:Redirect/file/";

  const PARTS_OF_SPEECH = new Set([
    "noun", "proper noun", "verb", "phrasal verb", "adjective", "adverb", "pronoun",
    "preposition", "conjunction", "determiner", "article", "interjection", "exclamation",
    "expression", "phrase", "idiom", "abbreviation", "contraction", "number", "numeral",
    "prefix", "suffix"
  ]);

  /* Grammar notes that help lexicographers, not readers. */
  const GRAMMAR_LABEL = /^(?:(?:usually |often |chiefly |mostly |sometimes |not |in the )*(?:un)?(?:countable|comparable|transitive|intransitive|ambitransitive|ditransitive|reflexive|copulative|auxiliary|modal|plural|singular|attributive|predicative|postpositive|cu noun|ti verb|by extension|figurative|figuratively|literally|broadly|especially|also|with|of a .*|usually|often|chiefly|originally|now|see usage notes)(?: only)?)$/i;
  const NOISE_LABEL = /^(?:origin|alt of|alternative|form of|abbreviation|clipping|early|modern|morpheme|neologism|broadly)|vernacular|slang|informal|colloquial/i;
  const OFFENSIVE = /derogatory|offensive|slur|vulgar|pejorative|ethnic|obscene/i;
  const STALE = /obsolete|archaic|dated|historical|rare|dialect|nonstandard/i;
  const FORM_OF = /\b(?:plural|past|participle|gerund|comparative|superlative|singular|tense)\b.*\bof$/i;

  class LookupError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  /* ---------- text helpers ---------- */

  function decodeEntities(value) {
    return value
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, "\"")
      .replace(/&#0?39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }

  function tidy(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/\(\s*\)/g, "")
      .trim();
  }

  function asSentence(value) {
    const text = tidy(value).replace(/^[;:,.\s]+/, "");
    if (!text) {
      return "";
    }
    const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
    return /[.!?…"”')]$/.test(capitalized) ? capitalized : `${capitalized}.`;
  }

  function same(a, b) {
    return String(a).toLowerCase() === String(b).toLowerCase();
  }

  function unique(list) {
    const seen = new Set();
    return list.filter((item) => {
      const key = String(item).toLowerCase();
      if (!item || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  function cleanLabels(labels) {
    const flat = unique(labels.flatMap((label) => tidy(label).split(/\s*,\s*/)));
    const result = [];
    if (flat.some((label) => /slang/i.test(label))) {
      result.push("slang");
    } else if (flat.some((label) => /informal|colloquial/i.test(label))) {
      result.push("informal");
    }
    if (flat.some((label) => OFFENSIVE.test(label))) {
      result.push("offensive");
    }
    flat.forEach((label) => {
      if (!NOISE_LABEL.test(label) && !OFFENSIVE.test(label) && !GRAMMAR_LABEL.test(label) && label.length <= 24) {
        result.push(label);
      }
    });
    return result.slice(0, 2);
  }

  /* ---------- network ---------- */

  /* Hosts that asked us to slow down, and when they may be asked again. */
  const pausedUntil = new Map();

  async function getJson(url) {
    const host = new URL(url).host;
    if (Date.now() < (pausedUntil.get(host) || 0)) {
      throw new LookupError("network", `${host} asked for a pause`);
    }
    let response;
    try {
      response = await fetch(url, {
        credentials: "omit",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (error) {
      throw new LookupError("network", `Could not reach ${host}`);
    }
    if (response.status === 404) {
      return null;
    }
    if (response.status === 429 || response.status === 503) {
      const seconds = Number(response.headers.get("Retry-After")) || 5;
      pausedUntil.set(host, Date.now() + Math.min(seconds, 120) * 1000);
    }
    if (!response.ok) {
      throw new LookupError("network", `${host} answered ${response.status}`);
    }
    return response.json();
  }

  function mediaWikiUrl(api, params) {
    const query = new URLSearchParams(Object.assign({
      action: "query",
      format: "json",
      formatversion: "2",
      origin: "*"
    }, params));
    return `${api}?${query}`;
  }

  /* Resolves when every task is done, or shortly after enough() is satisfied. */
  function gather(tasks, enough) {
    return new Promise((resolve) => {
      const results = tasks.map(() => null);
      let left = tasks.length;
      let timer = 0;
      const finish = () => {
        clearTimeout(timer);
        resolve({ results, complete: left === 0 });
      };
      tasks.forEach((task, index) => {
        task
          .then((value) => { results[index] = { ok: true, value }; },
            (error) => { results[index] = { ok: false, error }; })
          .then(() => {
            left -= 1;
            if (left === 0) {
              finish();
            } else if (!timer && enough(results)) {
              timer = setTimeout(finish, GRACE_MS);
            }
          });
      });
    });
  }

  /* ---------- Simple English Wiktionary (wikitext) ---------- */

  function expandTemplate(body, sink) {
    const parts = body.split("|").map((part) => part.trim());
    const name = parts[0].toLowerCase();
    const args = parts.slice(1).filter((part) => part && !/^\w+=/.test(part));

    if (name === "syn" || name === "synonyms" || name === "synonym") {
      sink.synonyms.push(...args);
      return "";
    }
    if (name === "ant" || name === "antonyms" || name === "antonym") {
      return "";
    }
    if (name === "r") {
      return args.join("");
    }
    if (["l", "lc", "link", "w", "wp", "term", "m"].includes(name)) {
      return args[args.length - 1] || "";
    }
    if (name === "context" || name === "a" || name === "label" || name === "lb") {
      sink.labels.push(...args);
      return "";
    }
    if (/ of$/.test(name) && args.length) {
      if (FORM_OF.test(name)) {
        sink.form = { note: name, word: args[0] };
        return "";
      }
      return `${name} ${args[0]}`;
    }
    if (!args.length && /^[a-z -]{2,24}$/i.test(parts[0])) {
      sink.labels.push(parts[0]);
    }
    return "";
  }

  function cleanWikitext(line, sink) {
    let text = line;
    for (let depth = 0; depth < 4 && text.includes("{{"); depth += 1) {
      text = text.replace(/\{\{([^{}]*)\}\}/g, (match, body) => expandTemplate(body, sink));
    }
    return tidy(decodeEntities(text
      .replace(/\[\[(?:File|Image|Category):[^\]]*(?:\[\[[^\]]*\]\][^\]]*)*\]\]/gi, "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1")
      .replace(/'{2,}/g, "")
      .replace(/<[^>]*>/g, "")));
  }

  function accentOf(label) {
    if (/\b(?:US|General American|American|GA|GenAm|CA|Canada)\b/i.test(label)) {
      return "us";
    }
    if (/\b(?:UK|GB|RP|Received Pronunciation|British)\b/i.test(label)) {
      return "uk";
    }
    return "any";
  }

  function addIpa(target, accent, value) {
    const ipa = tidy(String(value || "").split(/\s+or\s+|,\s*(?=\/)/)[0]).replace(/^\/|\/$/g, "").replace(/^\[|\]$/g, "");
    if (ipa && !target[accent]) {
      target[accent] = ipa;
    }
  }

  function parseSimpleEntry(title, source) {
    const text = source
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<gallery[\s\S]*?<\/gallery>/gi, "")
      .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, "");
    const entry = { title, ipa: {}, audio: [], meanings: [], form: null };
    let group = null;
    let definition = null;

    for (const line of text.split("\n")) {
      const heading = line.match(/^=+\s*([^=]+?)\s*=+\s*$/);
      if (heading) {
        const name = heading[1].toLowerCase().replace(/\s*\d+$/, "");
        definition = null;
        group = null;
        if (PARTS_OF_SPEECH.has(name)) {
          group = { partOfSpeech: name, definitions: [] };
          entry.meanings.push(group);
        }
        continue;
      }

      for (const match of line.matchAll(/\{\{audio\|([^|}]+)\|?([^}]*)\}\}/gi)) {
        entry.audio.push({ file: match[1].trim(), accent: match[2] ? accentOf(match[2]) : "any" });
      }
      for (const match of line.matchAll(/((?:\{\{[^{}|]*\}\}\s*)*)[^{}]*(?:\{\{enPR[^}]*\}\}[,\s]*)?\{\{IPA\|([^|}]+)/g)) {
        const markers = line.slice(0, match.index + match[0].length);
        const accents = ["us", "uk"].filter((accent) => new RegExp(`\\{\\{${accent}\\}\\}`, "i").test(markers));
        (accents.length ? accents : ["any"]).forEach((accent) => addIpa(entry.ipa, accent, match[2]));
      }

      if (!group || !line.startsWith("#")) {
        continue;
      }

      const sink = { synonyms: [], labels: [], form: null };
      if (/^#+[:*]/.test(line)) {
        const example = cleanWikitext(line.replace(/^[#:*\s]+/, ""), sink);
        if (definition) {
          definition.synonyms.push(...sink.synonyms);
          if (example && !definition.example && !/^#+\*/.test(line)) {
            definition.example = example;
          }
        }
        continue;
      }

      let meaning = cleanWikitext(line.replace(/^#+\s*/, ""), sink);
      definition = null;
      if (sink.form) {
        entry.form = entry.form || sink.form;
        if (!meaning) {
          continue;
        }
      }
      if (!meaning && sink.labels.length) {
        meaning = sink.labels.splice(0).join(" ");
      }
      if (meaning) {
        definition = {
          definition: asSentence(meaning),
          example: null,
          labels: cleanLabels(sink.labels),
          synonyms: sink.synonyms
        };
        group.definitions.push(definition);
      }
    }

    entry.meanings = entry.meanings.filter((item) => item.definitions.length);
    return entry;
  }

  async function fetchSimple(titles) {
    const json = await getJson(mediaWikiUrl(SIMPLE_API, {
      titles: titles.join("|"),
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      redirects: "1"
    }));
    const pages = (json && json.query && json.query.pages) || [];
    const entries = pages
      .filter((page) => page.revisions && page.revisions.length)
      .map((page) => parseSimpleEntry(page.title, page.revisions[0].slots.main.content || ""));
    if (!entries.length) {
      return null;
    }
    /* The spelling the reader selected comes first: "Polish" before "polish". */
    entries.sort((a, b) => titles.indexOf(a.title) - titles.indexOf(b.title));
    const merged = entries[0];
    entries.slice(1).forEach((entry) => {
      merged.meanings.push(...entry.meanings);
      merged.audio.push(...entry.audio);
      merged.ipa = Object.assign({}, entry.ipa, merged.ipa);
      merged.form = merged.form || entry.form;
    });
    return merged;
  }

  /* ---------- Open English WordNet ---------- */

  const WORDNET_POS = { n: "noun", v: "verb", a: "adjective", s: "adjective", r: "adverb", e: "proper noun" };

  function parseWordNet(word, synsets) {
    const entry = { ipa: {}, meanings: [] };
    const groups = new Map();

    synsets
      .map((synset, index) => {
        const members = synset.members || [];
        return { synset, index, members, rank: members.findIndex((member) => same(member.lemma, word)) };
      })
      .filter((item) => item.synset.definition && item.synset.definition[0])
      .sort((a, b) => (a.rank < 0) - (b.rank < 0) || a.rank - b.rank || a.index - b.index)
      .forEach(({ synset, members, rank }) => {
        if (rank >= 0) {
          (members[rank].pronunciation || []).forEach((item) => {
            addIpa(entry.ipa, item.variety ? accentOf(item.variety) : "any", item.value);
          });
        }
        const partOfSpeech = WORDNET_POS[synset.partOfSpeech] || "meaning";
        if (!groups.has(partOfSpeech)) {
          groups.set(partOfSpeech, { partOfSpeech, definitions: [] });
        }
        const examples = (synset.example || []).map((item) => (typeof item === "string" ? item : item.text || ""));
        const stem = word.toLowerCase().slice(0, Math.max(3, word.length - 2));
        groups.get(partOfSpeech).definitions.push({
          definition: asSentence(synset.definition[0]),
          example: examples.find((item) => item.toLowerCase().includes(stem)) || null,
          labels: [],
          synonyms: members.map((member) => member.lemma).filter((lemma) => !same(lemma, word))
        });
      });

    entry.meanings = Array.from(groups.values());
    return entry.meanings.length ? entry : null;
  }

  async function fetchWordNet(word) {
    const json = await getJson(WORDNET_API + encodeURIComponent(word));
    return Array.isArray(json) ? parseWordNet(word, json) : null;
  }

  /* ---------- freedictionaryapi.com ---------- */

  function parseFreeSense(sense) {
    const lead = String(sense.definition || "").match(/^\s*\(([^)]*)\)\s*/);
    const text = lead ? sense.definition.slice(lead[0].length) : sense.definition;
    const rawLabels = (lead ? [lead[1]] : []).concat(sense.tags || []);
    const raw = rawLabels.join(", ");
    const labels = cleanLabels(lead ? [lead[1]].concat((sense.tags || []).filter((tag) => /slang|informal|colloquial/i.test(tag) || OFFENSIVE.test(tag))) : (sense.tags || []));
    const example = (sense.examples || []).find((item) => item.length <= 140 && !/^\s*(?:(?:c\.\s*)?\d{4}|(?:near-)?synonyms?:|antonyms?:)/i.test(item));
    return {
      raw,
      formOf: (sense.tags || []).includes("form of"),
      definition: {
        definition: asSentence(text),
        example: labels.includes("offensive") ? null : (example ? tidy(example) : null),
        labels,
        synonyms: labels.includes("offensive") ? [] : sense.synonyms || []
      }
    };
  }

  function parseFree(json) {
    const entry = { ipa: {}, meanings: [], slang: [], form: null };
    const groups = new Map();

    (json.entries || []).forEach((item) => {
      (item.pronunciations || []).forEach((sound) => {
        if (sound.type === "ipa" && /^\//.test(sound.text)) {
          const tags = sound.tags || [];
          const accents = unique(tags.map(accentOf).filter((accent) => accent !== "any"));
          if (!tags.length) {
            addIpa(entry.ipa, "any", sound.text);
          }
          accents.forEach((accent) => {
            if (tags.some((tag) => /^(?:US|UK|General American|Received Pronunciation)$/.test(tag))) {
              addIpa(entry.ipa, accent, sound.text);
            }
          });
        }
      });

      const senses = (item.senses || []).flatMap((sense) => [sense].concat(sense.subsenses || []));
      senses.forEach((sense) => {
        const parsed = parseFreeSense(sense);
        const text = parsed.definition.definition;
        if (!text) {
          return;
        }
        if (parsed.formOf && !entry.meanings.length && !groups.size && !entry.form) {
          const form = text.match(/^(.*\bof) ([^.;,()]+)\.?$/i);
          if (form && FORM_OF.test(form[1])) {
            entry.form = { note: form[1].toLowerCase(), word: form[2].trim() };
            return;
          }
        }
        if (parsed.formOf || STALE.test(parsed.raw)) {
          return;
        }
        const partOfSpeech = String(item.partOfSpeech || "meaning").toLowerCase();
        if (/slang/i.test(parsed.raw)) {
          entry.slang.push({
            partOfSpeech,
            current: /internet|youth|gen z|fandom|gaming|african-american/i.test(parsed.raw),
            definition: parsed.definition
          });
        }
        if (!groups.has(partOfSpeech)) {
          groups.set(partOfSpeech, { partOfSpeech, definitions: [] });
        }
        groups.get(partOfSpeech).definitions.push(parsed.definition);
      });
    });

    entry.meanings = Array.from(groups.values());
    return entry.meanings.length || entry.form ? entry : null;
  }

  async function fetchFree(word) {
    const json = await getJson(FREE_API + encodeURIComponent(word));
    return json && Array.isArray(json.entries) && json.entries.length ? parseFree(json) : null;
  }

  /* ---------- pronunciation ---------- */

  const VOWELS = [
    ["eɪ", "ay"], ["ɛɪ", "ay"], ["aɪ", "igh"], ["ɑɪ", "igh"],
    ["ɔɪ", "oy"], ["aʊ", "ow"], ["æʊ", "ow"], ["oʊ", "oh"], ["əʊ", "oh"], ["ɪə", "eer"], ["ɪɚ", "eer"],
    ["ɛə", "air"], ["eə", "air"], ["ʊə", "oor"], ["iː", "ee"], ["uː", "oo"], ["ɑː", "aa"], ["ɔː", "aw"],
    ["ɜː", "ur"], ["ɝː", "ur"], ["ɛː", "air"], ["ɝ", "ur"], ["ɚ", "ur"], ["ɜ", "ur"], ["i", "ee"], ["ɪ", "i"], ["ɨ", "i"], ["ᵻ", "i"],
    ["e", "eh"], ["ɛ", "eh"], ["ε", "eh"], ["æ", "a"], ["a", "a"], ["ɑ", "aa"], ["ɒ", "o"], ["ɔ", "aw"],
    ["o", "oh"], ["ʊ", "uu"], ["u", "oo"], ["ʌ", "uh"], ["ə", "uh"], ["ɐ", "uh"]
  ];
  const CONSONANTS = [
    ["tʃ", "ch"], ["dʒ", "j"], ["ʧ", "ch"], ["ʤ", "j"], ["hw", "w"], ["ʍ", "w"], ["θ", "th"], ["ð", "th"], ["ʃ", "sh"],
    ["ʒ", "zh"], ["ŋ", "ng"], ["ɡ", "g"], ["g", "g"], ["j", "y"], ["ɹ", "r"], ["r", "r"], ["ɾ", "t"],
    ["ɫ", "l"], ["x", "kh"], ["ʔ", ""], ["p", "p"], ["b", "b"], ["t", "t"], ["d", "d"], ["k", "k"],
    ["f", "f"], ["v", "v"], ["s", "s"], ["z", "z"], ["h", "h"], ["m", "m"], ["n", "n"], ["l", "l"], ["w", "w"]
  ];
  const ONSETS = new Set(("p b t d k g f v th sh zh s z h ch j m n l r w y kh pl pr py bl br by tr tw dr dw kl kr kw ky " +
    "gl gr gw fl fr fy thr thw shr sl sm sn sp st sk sw spl spr str skr skw my hy vy ny ty dy").split(" "));

  /* "əˈfɛm.ə.ɹəl" becomes "uh·FEM·uh·ruhl". Returns null when a sound is unknown. */
  function respell(ipa) {
    let rest = String(ipa || "")
      .normalize("NFD")
      .replace(/([lmn])\u0329/g, "ə$1")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[()\u2060\u200d‿ʰʷˠˑ'’]/g, "")
      .replace(/əː/g, "ɜː");
    if (!rest || /[~,/]/.test(rest)) {
      return null;
    }

    const words = [];
    for (const chunk of rest.split(/\s+|-/).filter(Boolean)) {
      const syllables = [];
      let consonants = [];
      let current = null;
      let forced = false;
      let stress = "";
      let index = 0;

      const open = (onset) => {
        current = { text: onset.join(""), stress, lax: false };
        syllables.push(current);
        stress = "";
        forced = false;
      };

      while (index < chunk.length) {
        const char = chunk[index];
        if (char === "ˈ" || char === "ˌ") {
          if (current) {
            current.text += consonants.join("");
            consonants = [];
          }
          forced = true;
          stress = char;
          index += 1;
          continue;
        }
        if (char === "." || char === "ː") {
          index += 1;
          continue;
        }
        let vowel = VOWELS.find(([symbol]) => chunk.startsWith(symbol, index));
        /* "beer" has one long sound, the end of "Italian" has two short ones. */
        if (vowel && !stress && /^[ɪi]\.?[əɐ]/.test(chunk.slice(index))) {
          vowel = [chunk[index], "ee"];
        }
        if (vowel) {
          if (current && !forced) {
            /* A short stressed vowel keeps the next consonant: "FEM·uh", not "FE·muh". */
            let split = current.lax && consonants.length ? 1 : 0;
            while (split < consonants.length && !ONSETS.has(consonants.slice(split).join(""))) {
              split += 1;
            }
            current.text += consonants.slice(0, split).join("");
            consonants = consonants.slice(split);
          }
          open(consonants);
          consonants = [];
          current.text += vowel[1];
          current.lax = Boolean(current.stress) && /^[ɛεeæɪɒʌʊ]$/.test(vowel[0]);
          index += vowel[0].length;
          continue;
        }
        const consonant = CONSONANTS.find(([symbol]) => chunk.startsWith(symbol, index));
        if (!consonant) {
          return null;
        }
        if (consonant[1]) {
          /* "air" and "ur" already carry the r. */
          if (!(consonant[1] === "r" && current && !consonants.length && !forced && /r$/.test(current.text) &&
              !VOWELS.some(([symbol]) => chunk.startsWith(symbol, index + consonant[0].length)))) {
            consonants.push(consonant[1]);
          }
        }
        index += consonant[0].length;
      }

      if (!current) {
        return null;
      }
      current.text += consonants.join("");
      words.push(syllables
        .map((syllable) => Object.assign(syllable, { text: syllable.text.replace(/eh(?=[bcdfgjklmnpstvz])/, "e") }))
        .map((syllable) => (syllable.stress === "ˈ" && syllables.length > 1 ? syllable.text.toUpperCase() : syllable.text))
        .join("·"));
    }
    return words.join(" ");
  }

  function pronunciationFrom(entries) {
    const result = {};
    const pick = (accents) => {
      for (const accent of accents) {
        for (const entry of entries) {
          if (entry && entry.ipa[accent]) {
            return entry.ipa[accent];
          }
        }
      }
      return null;
    };
    const us = pick(["us", "any", "uk"]);
    const uk = pick(["uk", "any", "us"]);
    if (us) {
      result.us = { ipa: `/${us}/`, respelling: respell(us) };
    }
    if (uk) {
      result.uk = { ipa: `/${uk}/`, respelling: respell(uk) };
    }
    return result;
  }

  /* ---------- putting an entry together ---------- */

  function limitGroups(groups) {
    return groups.slice(0, MAX_GROUPS).map((group) => ({
      partOfSpeech: group.partOfSpeech,
      definitions: group.definitions.slice(0, MAX_DEFINITIONS).map((item) => ({
        definition: item.definition,
        example: item.example || null,
        labels: item.labels || [],
        synonyms: unique(item.synonyms || []).slice(0, MAX_SYNONYMS)
      }))
    }));
  }

  function countDefinitions(groups) {
    return groups.reduce((total, group) => total + group.definitions.length, 0);
  }

  function hasMeanings(entry) {
    return Boolean(entry && entry.meanings.length);
  }

  function sourceUrl(source, word) {
    const page = encodeURIComponent(word.replace(/ /g, "_"));
    if (source === "simple") {
      return `https://simple.wiktionary.org/wiki/${page}`;
    }
    if (source === "wordnet") {
      return `https://en-word.net/view/lemma/${encodeURIComponent(word)}`;
    }
    return `https://en.wiktionary.org/wiki/${page}#English`;
  }

  function readable(note) {
    return note
      .replace(/^simple past and past participle of$/i, "past tense of")
      .replace(/^simple past of$/i, "past tense of")
      .replace(/^present participle and gerund of$/i, "present participle of")
      .replace(/^past tense and participle of$/i, "past tense of")
      .replace(/^third-person singular simple present indicative of$/i, "present tense of");
  }

  async function fetchBundle(word, original) {
    const titles = unique2([original, word]);
    const { results, complete } = await gather(
      [fetchSimple(titles), fetchWordNet(word), fetchFree(word)],
      (partial) => Boolean(partial[0] && partial[0].ok && hasMeanings(partial[0].value))
    );
    const value = (index) => (results[index] && results[index].ok ? results[index].value : null);
    return {
      simple: value(0),
      wordnet: value(1),
      free: value(2),
      complete: complete && results.every((item) => item.ok),
      reached: results.some((item) => item && item.ok)
    };
  }

  /* Case-sensitive, unlike unique(): "Polish" and "polish" are different pages. */
  function unique2(list) {
    return Array.from(new Set(list.filter(Boolean)));
  }

  function chooseMeanings(bundle) {
    if (hasMeanings(bundle.simple)) {
      const meanings = limitGroups(bundle.simple.meanings);
      const extras = countDefinitions(meanings) < 3 && hasMeanings(bundle.wordnet)
        ? limitExtras(bundle.wordnet.meanings)
        : [];
      return { source: "simple", meanings, extras };
    }
    if (hasMeanings(bundle.wordnet)) {
      const order = bundle.free ? bundle.free.meanings.map((group) => group.partOfSpeech) : [];
      const position = (group) => {
        const index = order.indexOf(group.partOfSpeech);
        return index < 0 ? order.length : index;
      };
      const meanings = limitGroups(bundle.wordnet.meanings.slice().sort((a, b) => position(a) - position(b)));
      return { source: "wordnet", meanings, extras: [] };
    }
    if (hasMeanings(bundle.free)) {
      return { source: "freedict", meanings: limitGroups(bundle.free.meanings), extras: [] };
    }
    return null;
  }

  function limitExtras(groups) {
    let left = MAX_EXTRAS;
    return limitGroups(groups)
      .map((group) => {
        const definitions = group.definitions.slice(0, left);
        left -= definitions.length;
        return { partOfSpeech: group.partOfSpeech, definitions };
      })
      .filter((group) => group.definitions.length);
  }

  function slangFor(bundle, chosen) {
    if (!bundle.free || chosen.source === "freedict") {
      return [];
    }
    const senses = bundle.free.slang.filter((item) => item.current || countDefinitions(chosen.meanings) < 3);
    return limitGroups([{
      partOfSpeech: "slang",
      definitions: senses.slice(0, 2).map((item) => Object.assign({}, item.definition, {
        labels: item.definition.labels.filter((label) => label !== "slang")
      }))
    }]).filter((group) => group.definitions.length);
  }

  async function resolve(word, original) {
    const bundle = await fetchBundle(word, original);
    if (!bundle.reached) {
      throw new LookupError("network", "No dictionary could be reached");
    }

    let chosen = null;
    let base = null;
    let complete = bundle.complete;
    let meaningBundle = bundle;
    const form = !hasMeanings(bundle.simple) &&
      ((bundle.simple && bundle.simple.form) || (bundle.free && bundle.free.form));

    if (form && !same(form.word, word)) {
      const baseBundle = await fetchBundle(form.word, form.word);
      const baseChoice = chooseMeanings(baseBundle);
      if (baseChoice) {
        chosen = baseChoice;
        meaningBundle = baseBundle;
        base = { word: form.word, note: readable(form.note) };
        complete = complete && baseBundle.complete;
      }
    }

    chosen = chosen || chooseMeanings(bundle);
    if (!chosen) {
      if (!bundle.complete) {
        throw new LookupError("network", "A dictionary could not be reached");
      }
      return null;
    }

    /* "better" is a verb of its own and also the comparative of "good". */
    const ownForm = bundle.simple && bundle.simple.form;
    if (!base && ownForm && !same(ownForm.word, word)) {
      base = { word: ownForm.word, note: readable(ownForm.note), also: true };
    }

    const headword = base && !base.also ? word : (bundle.simple && hasMeanings(bundle.simple) ? bundle.simple.title : word);
    const pronunciation = pronunciationFrom([bundle.simple, bundle.free, base && !base.also ? null : bundle.wordnet]);
    const main = pronunciation.us || pronunciation.uk || null;
    return {
      complete,
      data: {
        v: 2,
        word: headword,
        base,
        phonetic: main ? main.ipa : null,
        pronunciation,
        recordings: bundle.simple ? bundle.simple.audio : [],
        meanings: chosen.meanings.concat(slangFor(meaningBundle, chosen)),
        extras: chosen.extras,
        source: chosen.source,
        sourceUrl: sourceUrl(chosen.source, base && !base.also ? base.word : headword)
      }
    };
  }

  /* ---------- cache ---------- */

  async function readCache(key) {
    const cached = (await GlossApi.storageGet(key))[key];
    if (!cached || !cached.data || Date.now() - cached.cachedAt > CACHE_TTL_MS) {
      return null;
    }
    return cached.data;
  }

  async function writeCache(key, data) {
    await GlossApi.storageSet({ [key]: { cachedAt: Date.now(), data } });
  }

  /* Drops expired entries and the cache format used before version 2. */
  async function pruneCache() {
    const everything = await GlossApi.storageGet(null);
    const stale = Object.keys(everything).filter((key) => {
      if (key.startsWith("cache:")) {
        return true;
      }
      return (key.startsWith(CACHE_PREFIX) || key.startsWith("audio2:")) &&
        !(Date.now() - (everything[key].cachedAt || 0) <= CACHE_TTL_MS);
    });
    if (stale.length) {
      await GlossApi.storageRemove(stale);
    }
  }

  async function lookupWord(rawWord) {
    const original = GlossApi.normalizeLookupText(rawWord);
    if (!original) {
      throw new LookupError("empty", "No word selected");
    }

    const key = CACHE_PREFIX + original;
    const cached = await readCache(key);
    if (cached) {
      return cached;
    }

    const lower = original.toLowerCase();
    const attempts = [[lower, original]];
    if (lower !== original) {
      attempts.push([original, original]);
    }
    if (/'s$/.test(lower)) {
      const owner = original.slice(0, -2);
      attempts.push([owner.toLowerCase(), owner], [owner, owner]);
    }

    let found = null;
    for (const [word, title] of attempts) {
      const result = await resolve(word, title);
      found = result || found;
      /* "Paris" must not stop at an obscure lowercase "paris". */
      if (found && (found.data.source !== "freedict" || word !== lower || lower === original)) {
        break;
      }
    }
    if (!found) {
      throw new LookupError("not-found", "No definition found");
    }
    if (found.complete) {
      await writeCache(key, found.data);
    }
    return found.data;
  }

  /* ---------- recordings ---------- */

  function describeRecording(file, word) {
    const name = file.replace(/^File:/i, "").replace(/_/g, " ");
    const bare = name.replace(/\.\w+$/, "");
    const spoken = bare
      .replace(/^en[- ](?:(us|uk|gb|au|ca|nz|ie|in)[- ])?/i, "")
      .replace(/^LL-Q1860 \(eng\)-[^-]+-/i, "")
      .replace(/^(?:to|a|an|the) /i, "");
    if (!/\.(?:ogg|oga|wav|mp3|flac)$/i.test(name) || !/^(?:en[- ]|LL-Q1860 )/i.test(name) || !same(spoken, word)) {
      return null;
    }
    const region = (bare.match(/^en[- ](us|uk|gb|au|ca)[- ]/i) || [])[1];
    const accent = { us: "us", ca: "us", uk: "uk", gb: "uk", au: "au" }[(region || "").toLowerCase()] || "any";
    return { file: name, accent };
  }

  async function findRecordings(word, known) {
    const key = `audio2:${word}`;
    const cached = await readCache(key);
    if (cached) {
      return cached;
    }

    const labelled = (known || []).map((item) => {
      const described = describeRecording(item.file, word);
      return described && Object.assign(described, item.accent === "any" ? {} : { accent: item.accent });
    }).filter(Boolean);

    let listed = [];
    try {
      const json = await getJson(mediaWikiUrl(WIKTIONARY_API, { titles: word, prop: "images", imlimit: "200" }));
      listed = ((json && json.query && json.query.pages) || [])
        .flatMap((page) => page.images || [])
        .map((image) => describeRecording(image.title, word))
        .filter(Boolean);
    } catch (error) {
      return labelled;
    }

    const recordings = [];
    labelled.concat(listed).forEach((item) => {
      if (!recordings.some((existing) => same(existing.file, item.file))) {
        recordings.push(item);
      }
    });
    await writeCache(key, recordings);
    return recordings;
  }

  /* A real voice in another accent beats a synthetic one in the right accent. */
  function pickRecording(recordings, accent) {
    const order = accent === "uk" ? ["uk", "au", "any", "us"] : ["us", "any", "uk", "au"];
    for (const wanted of order) {
      const match = recordings.find((item) => item.accent === wanted);
      if (match) {
        return { accent: match.accent, url: RECORDING_FILE + encodeURIComponent(match.file) };
      }
    }
    return null;
  }

  global.GlossDictionary = {
    lookupWord,
    findRecordings,
    pickRecording,
    pruneCache,
    respell,
    parseSimpleEntry
  };
})(globalThis);
