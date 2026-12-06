#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VERSION = '3.0.0';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const GLUE = new Set(['const', 'let', 'var', 'if', 'else', 'while', 'for', 'return', 'await', 'async', 'function', 'new', 'try', 'catch', 'throw', 'export', 'echo', 'ask', 'true', 'false', 'null', 'void', 'undefined']);
const SEMANTIC_COLORS = new Set(['kw', 'fn', 'obj', 'orange', 'danger', 'teal', 'strGold', 'strGreen', 'backing', 'comment']);
const MIN = {
  hero: 8,
  snapIn: 2,
  ghostText: 2,
  selectAt: 4,
  tooltip: 2,
  autocomplete: 1,
  liveReplace: 1,
  badge: 1,
  lyricCoverage: 0.65,
  cameraMacroMax: 280,
  lineChars: 42,
  impactVariety: 3,
  novelty: 0.75,
};

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const valueOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const target = argv.find((a) => !a.startsWith('--')) || null;
const asJson = flag('--json');
const demoMode = flag('--demo');
const strict = flag('--strict');
const noNovelty = flag('--no-novelty');
const lyricsPath = valueOf('--lyrics');
const baselinePath = valueOf('--baseline');

if (flag('--rules')) {
  const self = fs.readFileSync(new URL(import.meta.url), 'utf8');
  const rules = [...new Set([...self.matchAll(/add\('([A-Z0-9_]+)'/g)].map((m) => m[1]))].sort();
  console.log(asJson ? JSON.stringify({ version: VERSION, rules }, null, 2) : rules.join('\n'));
  process.exit(0);
}

if (!target) {
  console.error('Usage: node scripts/lint_choreography.mjs <choreography.js> [--lyrics <file>] [--json] [--strict] [--demo] [--no-novelty] [--baseline <choreography.js>] [--rules]');
  process.exit(2);
}

const fullPath = path.resolve(target);
if (!fs.existsSync(fullPath)) {
  console.error(`File not found: ${fullPath}`);
  process.exit(2);
}

const rawSource = fs.readFileSync(fullPath, 'utf8');
let mod;
try {
  mod = await import(pathToFileURL(fullPath).href);
} catch (err) {
  const payload = {
    version: VERSION,
    file: path.basename(fullPath),
    ok: false,
    errorCount: 1,
    warningCount: 0,
    findings: [{ rule: 'MODULE_IMPORT_FAILED', severity: 'error', message: String(err?.message || err), fix: 'Fix the syntax error, then re-run the linter.' }],
    metrics: {},
  };
  console.log(asJson ? JSON.stringify(payload, null, 2) : `Import failed: ${payload.findings[0].message}`);
  process.exit(1);
}

const { META, LINES = [], CAMERA_SHOTS = [], IMPACT_TIMES = [], TERMINAL_LOGS = [], ERROR_GLITCH_WINDOWS = [] } = mod;
const findings = [];
const add = (rule, severity, message, fix, extra = {}) => findings.push({ rule, severity, message, fix, ...extra });

const normWord = (w) => String(w).toLowerCase().replace(/[^a-z0-9']/g, '').replace(/'/g, '');
const splitWords = (text) => String(text)
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .toLowerCase()
  .replace(/[^a-z0-9'\s]/g, ' ')
  .split(/\s+/)
  .map(normWord)
  .filter((w) => w.length >= 3 && !GLUE.has(w));

const dur = Number(META?.duration || 0);
if (!META) add('META_MISSING', 'error', 'Missing META export.', 'Export a META object with title, artist, duration, fps, and totalFrames.');
if (META && !(dur >= 5 && dur <= 90)) add('DURATION_INVALID', 'error', `META.duration=${dur} is outside 5-90s.`, 'Set META.duration to the real clip length in seconds.');
else if (dur > 45) add('DURATION_LONG', 'warning', `Duration is ${dur}s (> 45s). TikTok sweet spot is 30-42s.`, 'Trim the clip or accept a longer edit deliberately.');
else if (dur > 0 && dur < 20) add('DURATION_SHORT', 'warning', `Duration is ${dur}s (< 20s).`, 'Use at least 20s unless the brief asks for a shorter cut.');
if (META && !META.caretFlare) add('CARET_FLARE_MISSING', 'warning', 'META.caretFlare is not true.', 'Set caretFlare: true for the warm gold caret glow.');

let prevLine = null;
let ghostCount = 0, selectCount = 0, tooltipCount = 0, acCount = 0, lrCount = 0, badgeCount = 0;
let heroCount = 0, snapInCount = 0;
const nonBlankLines = [];
const bodySemanticColors = new Set();
const bodyCursorColors = new Set();
const bodyFirstTokens = new Map();
const bodyIndents = new Set();
const heroValues = new Set();
let stringOnlyBodyLines = 0;
let blankLineCount = 0;
let shortSelectCount = 0;
let compressedCodeLines = 0;
let totalCodeTokens = 0;
let codeBodyLineCount = 0;
const stretchedShortTokens = [];
const heroAndStartTimes = [];

for (let i = 0; i < LINES.length; i++) {
  const ln = LINES[i];
  if (ln.blank || !ln.tokens || ln.tokens.length === 0) {
    blankLineCount++;
    continue;
  }

  const tStart = Math.min(...ln.tokens.map((tk) => Number(tk.t0) || 0));
  const tEnd = Math.max(...ln.tokens.map((tk) => Number(tk.t1) || 0));
  const textLen = (ln.indent || 0) + ln.tokens.reduce((s, tk) => s + String(tk.text || '').length, 0);
  const fullText = ln.tokens.map((tk) => tk.text || '').join('').trim();
  const isStructuralBrace = /^[\}\)\];,\s]+(\/\/.*)?$/.test(fullText);
  const isCommentOnly = /^\/\//.test(fullText);
  const isHeaderLine = i === 0 && /function\s+/.test(fullText);
  const isBodyLyric = !isHeaderLine && !isStructuralBrace;

  nonBlankLines.push({ ln, tStart, tEnd, textLen, fullText, isBodyLyric, isCommentOnly });

  if (textLen > MIN.lineChars) {
    add('LINE_TOO_LONG', 'error', `Line ${ln.num}: ${textLen} chars (> ${MIN.lineChars}).`, 'Shorten the line; it will collide with the Minimap divider.', { line: ln.num });
  }

  if (prevLine && prevLine.tEnd > tStart + 0.12) {
    add('LINE_OVERLAP', 'error', `Line ${prevLine.num} ends at ${prevLine.tEnd.toFixed(2)}s after Line ${ln.num} starts at ${tStart.toFixed(2)}s.`, 'Retime so the camera leaves only after the previous line finishes.', { line: ln.num });
  }

  for (let j = 1; j < ln.tokens.length; j++) {
    const gap = Number(ln.tokens[j].t0) - Number(ln.tokens[j - 1].t1);
    if (gap > 2.5 && !ln.liveReplace) {
      add('DEAD_GAP', 'error', `Line ${ln.num}: ${gap.toFixed(2)}s silent gap inside one line.`, 'Split into a blank stanza line or tighten the word timings.', { line: ln.num });
    }
  }

  if (isBodyLyric) {
    heroAndStartTimes.push(tStart);
    if (ln.cursorColor) bodyCursorColors.add(String(ln.cursorColor).toLowerCase());
    bodyIndents.add(ln.indent || 0);

    if (!isCommentOnly) {
      codeBodyLineCount++;
      totalCodeTokens += ln.tokens.length;
      if (ln.tokens.length <= 3) compressedCodeLines++;
    }

    const firstTokText = String(ln.tokens[0]?.text || '').trim();
    if (firstTokText) bodyFirstTokens.set(firstTokText, (bodyFirstTokens.get(firstTokText) || 0) + 1);

    let nonStringSemTokens = 0;
    for (const tk of ln.tokens) {
      const cleanTxt = String(tk.text || '').trim();
      const durTok = Number(tk.t1) - Number(tk.t0);
      if (!isCommentOnly && /^[a-zA-Z]{1,2}$/.test(cleanTxt) && durTok > 0.70) {
        stretchedShortTokens.push(`Line ${ln.num} "${cleanTxt}" (${durTok.toFixed(2)}s)`);
      }
      if (SEMANTIC_COLORS.has(tk.color)) {
        bodySemanticColors.add(tk.color);
        if (!['strGold', 'strGreen', 'backing', 'comment'].includes(tk.color)) {
          if (cleanTxt.replace(/[^a-zA-Z0-9_]/g, '').length >= 2) nonStringSemTokens++;
        }
      }
    }
    if (nonStringSemTokens === 0 && !isCommentOnly) stringOnlyBodyLines++;
  }

  for (const tk of ln.tokens) {
    if (tk.hero != null && Number(tk.hero) >= 1.15) {
      heroCount++;
      heroValues.add(Number(tk.hero).toFixed(2));
      heroAndStartTimes.push(Number(tk.t0));
    }
    if (tk.snapIn) snapInCount++;
    if (tk.selectAt != null) {
      selectCount++;
      if (tk.selectUntil != null && Number(tk.selectUntil) - Number(tk.selectAt) < 0.55) shortSelectCount++;
    }
  }

  if (ln.squiggle && Number(ln.squiggle.tStart) < tStart + 0.2) {
    add('EARLY_SQUIGGLE', 'warning', `Line ${ln.num}: squiggle.tStart=${ln.squiggle.tStart}s fires almost at line start.`, 'Let the token appear before the squiggle.', { line: ln.num });
  }
  if (ln.badge) {
    badgeCount++;
    if (Number(ln.badge.tStart) < tEnd - 1.5 && ln.tokens.length > 2) {
      add('EARLY_BADGE', 'error', `Line ${ln.num}: badge.tStart=${ln.badge.tStart}s fires before the line finishes at ${tEnd.toFixed(2)}s.`, 'Move the Error Lens badge after the last token lands.', { line: ln.num });
    }
  }
  if (ln.ghostText) {
    ghostCount++;
    const gt = ln.ghostText;
    if (!gt.text || String(gt.text).trim().length < 4) {
      add('WEAK_GHOST_TEXT', 'error', `Line ${ln.num}: ghostText "${gt.text || ''}" is shorter than 4 chars.`, 'Complete a meaningful phrase tail, e.g. \'"fast learner");\'.', { line: ln.num });
    }
    if (Number(gt.tAccept) - Number(gt.tGhostStart) < 0.25) {
      add('BLINKING_GHOST_TEXT', 'error', `Line ${ln.num}: ghost text is visible for < 0.25s.`, 'Hold ghost text at least 0.35s before [Tab] accept.', { line: ln.num });
    }
  }
  if (ln.tooltip) {
    tooltipCount++;
    const tt = ln.tooltip;
    if (Number(tt.t1) - Number(tt.t0) < 1.0) {
      add('BLINKING_TOOLTIP', 'error', `Line ${ln.num}: tooltip duration is < 1.0s.`, 'Hold hover tooltips at least 1.2s.', { line: ln.num });
    }
  }
  if (ln.autocomplete) {
    acCount++;
    const ac = ln.autocomplete;
    if (Number(ac.anchorChar || 0) > 24) {
      add('CLIPPED_AUTOCOMPLETE', 'error', `Line ${ln.num}: anchorChar=${ac.anchorChar} (> 24) clips off the right edge.`, 'Move the anchor left to 24 or less.', { line: ln.num });
    }
    if (!Array.isArray(ac.items) || ac.items.length < 3) {
      add('SPARSE_AUTOCOMPLETE', 'error', `Line ${ln.num}: IntelliSense has fewer than 3 items.`, 'Add at least 3 items with kind, color, label, and sig.', { line: ln.num });
    }
    const hasAcPullback = CAMERA_SHOTS.some((s) => s.t >= ac.tOpen - 0.8 && s.t <= ac.tAccept + 0.35 && s.dist >= 325 && Number(s.panBiasY) <= -18);
    if (!hasAcPullback) {
      add('AUTOCOMPLETE_CAMERA', 'error', `Line ${ln.num}: no camera pullback (dist >= 325, panBiasY <= -18) during IntelliSense.`, 'Add a shot at dist 340-390 with panBiasY -28..-40 while the dropdown is open.', { line: ln.num });
    }
  }
  if (ln.liveReplace) {
    lrCount++;
    const lr = ln.liveReplace;
    if (!lr.oldText || String(lr.oldText).trim().length < 3) {
      add('WEAK_LIVE_REPLACE', 'error', `Line ${ln.num}: liveReplace.oldText is shorter than 3 chars.`, 'Use a real contrasting word, e.g. "fine" -> "alive".', { line: ln.num });
    }
    heroAndStartTimes.push(Number(lr.tReplaceAt));
  }

  prevLine = { num: ln.num, tStart, tEnd };
}

const bodyLines = nonBlankLines.filter((x) => x.isBodyLyric);
const avgTokensPerCodeLine = codeBodyLineCount > 0 ? totalCodeTokens / codeBodyLineCount : 0;

if (bodyLines.length < 4) {
  add('TOO_FEW_LINES', 'error', `Only ${bodyLines.length} lyric body lines.`, 'Author at least 4 sung lines with real TypeScript structure.');
}

if (bodyLines.length >= 4) {
  if (bodySemanticColors.size < 5) {
    add('MONOTONE_SYNTAX', 'error', `Only ${bodySemanticColors.size} semantic syntax colors: [${[...bodySemanticColors].join(', ')}].`, 'Use at least 5 of kw, fn, obj, orange, danger, teal, strGold, strGreen.');
  }
  for (const [tokText, count] of bodyFirstTokens.entries()) {
    const ratio = count / bodyLines.length;
    if (ratio >= 0.55 && count >= 4) {
      add('REPETITIVE_WRAPPER', 'error', `${count}/${bodyLines.length} lines start with "${tokText}".`, 'Hand-author varied TypeScript statements instead of one wrapper.');
    }
  }
  if (stringOnlyBodyLines / bodyLines.length >= 0.55) {
    add('KARAOKE_STRING_SPAM', 'error', `${stringOnlyBodyLines}/${bodyLines.length} lines are string-only.`, 'Turn sung words into identifiers, keywords, and methods, not quoted strings only.');
  }
  if (codeBodyLineCount >= 5 && avgTokensPerCodeLine < 4.2) {
    add('COARSE_WORD_SYNC', 'error', `Average ${avgTokensPerCodeLine.toFixed(1)} tokens/line (< 4.2).`, 'Split each sung word or syllable group into its own token (target 5-8).');
  } else if (codeBodyLineCount >= 5 && avgTokensPerCodeLine < 5) {
    add('COARSE_WORD_SYNC', 'warning', `Average ${avgTokensPerCodeLine.toFixed(1)} tokens/line (< 5).`, 'Target 5-8 tokens per line so word sync reads clearly.');
  }
  if (codeBodyLineCount >= 5 && compressedCodeLines / codeBodyLineCount >= 0.55) {
    add('COARSE_WORD_SYNC', 'error', `${compressedCodeLines}/${codeBodyLineCount} lines have 3 tokens or fewer.`, 'Split compressed lines into individual sung words.');
  }
  if (stretchedShortTokens.length >= 2) {
    add('STRETCHED_SHORT_TOKEN', 'error', `${stretchedShortTokens.join(', ')} stretch 1-2 char words past 0.70s.`, 'Map each sung word to its own tight Whisper timestamps.');
  }
  if (bodyCursorColors.size < 3) {
    add('CURSOR_VARIETY_LOW', 'warning', `Only ${bodyCursorColors.size} unique cursorColor values.`, 'Alternate cursor colors across acts for OLED glow.');
  }
}

if (/\bphrases\.map\s*\(/.test(rawSource) || /tok\(\s*['"]l\(['"]/.test(rawSource)) {
  add('KARAOKE_LOOP_DETECTED', 'error', 'LINES are generated by a generic phrases.map(l("...")) loop.', 'Hand-author each line left-to-right with real TypeScript syntax.');
}

const stripStringsAndComments = (code) => code.replace(/\/\/.*$/, '').replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'(?:\\.|[^'\\])*'/g, "''");
const dotChainOffenders = [];
const commaSpaceOffenders = [];
const brokenIndentOffenders = [];
let realTsConstructLines = 0;
let openBraces = 0, closeBraces = 0;

for (let idx = 0; idx < nonBlankLines.length; idx++) {
  const item = nonBlankLines[idx];
  const stripped = stripStringsAndComments(item.fullText);
  openBraces += (stripped.match(/\{/g) || []).length;
  closeBraces += (stripped.match(/\}/g) || []).length;

  if (item.isBodyLyric && !item.isCommentOnly) {
    const chains = stripped.match(/[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*){3,}/g);
    if (chains) dotChainOffenders.push(`Line ${item.ln.num} (${chains[0]})`);
    if (/,[a-zA-Z0-9_"'([{]/.test(stripped)) commaSpaceOffenders.push(`Line ${item.ln.num}`);
    if (/(?<!\.)\b(const|let|var|if|else|while|for|await|return|try|catch|throw|new|export)\b|=>|&&|\|\|/.test(stripped)) realTsConstructLines++;
  }

  if (idx > 0) {
    const prev = nonBlankLines[idx - 1];
    const prevInd = prev.ln.indent || 0;
    const curInd = item.ln.indent || 0;
    const prevStripped = stripStringsAndComments(prev.fullText).trim();
    const allowsIndentIn = /[\{([?:]$|(=>|&&|\|\|)$/.test(prevStripped) || item.fullText.startsWith('.');
    if (curInd > prevInd && (!allowsIndentIn || curInd - prevInd > 2)) {
      brokenIndentOffenders.push(`Line ${item.ln.num} (indent ${prevInd}->${curInd})`);
    }
  }
}

if (dotChainOffenders.length >= 2) add('DOT_CHAIN_SENTENCE', 'error', `${dotChainOffenders.join(', ')} chain 3+ dots.`, 'Use camelCase verbs (dontWanna, cantBe) plus real TS keywords.');
if (commaSpaceOffenders.length >= 1) add('MISSING_COMMA_SPACE', 'error', `${commaSpaceOffenders.join(', ')} have no space after a comma.`, 'Use Prettier-clean spacing: (papers, pens).');
if (brokenIndentOffenders.length >= 2) add('BROKEN_INDENTATION', 'error', `${brokenIndentOffenders.join(', ')} jump indentation.`, 'Indent +2 only inside braces or on leading .chainedMethod() continuations.');
if (codeBodyLineCount >= 6 && realTsConstructLines < 2) add('NO_TS_CONTROL_FLOW', 'error', `Only ${realTsConstructLines} body lines use real TS constructs.`, 'Wrap lyrics in authentic TS blocks with at least 2 control-flow lines.');
if (Math.abs(openBraces - closeBraces) > 1) add('UNBALANCED_BRACES', 'error', `Unbalanced braces: ${openBraces} '{' vs ${closeBraces} '}'.`, 'Balance the code blocks.');
else if (openBraces !== closeBraces) add('UNBALANCED_BRACES', 'warning', `Brace balance: ${openBraces} '{' vs ${closeBraces} '}'.`, 'Check the final block closes cleanly.');

const readLyricWords = (file) => {
  const raw = fs.readFileSync(file, 'utf8');
  let words = [];
  try {
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : parsed.words;
    if (Array.isArray(arr)) {
      words = arr
        .slice()
        .sort((a, b) => Number(a.start ?? a.t0 ?? 0) - Number(b.start ?? b.t0 ?? 0))
        .flatMap((w) => splitWords(w.word ?? w.text ?? ''));
    }
  } catch {
    words = raw
      .replace(/\[[^\]]*\]/g, ' ')
      .split(/\r?\n/)
      .flatMap((line) => splitWords(line));
  }
  return words.filter(Boolean);
};

const lcs = (a, b) => {
  if (!a.length || !b.length) return 0;
  const prev = new Uint16Array(b.length + 1);
  const cur = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    prev.set(cur);
    cur.fill(0);
  }
  return prev[b.length];
};

const codeWords = bodyLines
  .filter((bl) => !bl.isCommentOnly)
  .flatMap((bl) => bl.ln.tokens.flatMap((tk) => splitWords(tk.text || '')));

let lyricMetrics = null;

if (lyricsPath) {
  if (!fs.existsSync(lyricsPath)) {
    add('LYRICS_FILE_MISSING', 'error', `--lyrics file not found: ${lyricsPath}`, 'Pass an official lyrics text file or word_timings.json.');
  } else if (bodyLines.length >= 4) {
    const lyrWords = readLyricWords(lyricsPath);
    const lyrSet = new Set(lyrWords);
    const codeSet = new Set(codeWords);
    const matched = codeWords.filter((w) => lyrSet.has(w)).length;
    const setCoverage = codeWords.length ? matched / codeWords.length : 0;
    const orderCoverage = codeWords.length ? lcs(codeWords, lyrWords) / codeWords.length : 0;
    lyricMetrics = {
      lyricWords: lyrWords.length,
      codeWords: codeWords.length,
      setCoverage: Number(setCoverage.toFixed(3)),
      orderCoverage: Number(orderCoverage.toFixed(3)),
      uniqueCodeWords: codeSet.size,
    };

    const unsungMethods = [];
    for (const bl of bodyLines) {
      if (bl.isCommentOnly) continue;
      for (const m of bl.fullText.matchAll(/\.([a-zA-Z][a-zA-Z0-9_]{3,})\s*\(/g)) {
        const parts = splitWords(m[1]);
        if (parts.length && parts.every((p) => !lyrSet.has(p))) unsungMethods.push(`Line ${bl.ln.num} ".${m[1]}()"`);
      }
    }
    if (unsungMethods.length >= 2) {
      add('INVENTED_UNSUNG_METHODS', 'error', `${unsungMethods.join(', ')} do not appear in the official lyrics.`, 'Use the exact sung verbs left-to-right, e.g. i.dont.wanna("tiptoe").');
    }
    if (setCoverage < MIN.lyricCoverage) {
      add('LYRICS_PARAPHRASED', 'error', `Only ${matched}/${codeWords.length} (${Math.round(setCoverage * 100)}%) code words appear in the official lyrics.`, 'Keep the exact sung words; do not invent synonyms.');
    } else if (orderCoverage < MIN.lyricCoverage) {
      add('LYRICS_OUT_OF_ORDER', 'error', `Words exist but only ${Math.round(orderCoverage * 100)}% stay in sung order.`, 'Rewrite the code words strictly left-to-right in lyric order.');
    }
  }
} else if (!demoMode && bodyLines.length >= 4) {
  add('LYRICS_REQUIRED', 'error', 'No --lyrics file passed for this real song.', 'Pass --lyrics <official_lyrics.txt|word_timings.json>. Use --demo only for the bundled fixture.');
}

if (heroCount < MIN.hero) {
  add('HERO_MIN', 'error', `Only ${heroCount} hero tokens (need >= ${MIN.hero}).`, 'Raise 8+ emotional climax words to hero 1.15-1.55 so WebGL bloom pops.');
} else if (heroCount >= 6 && heroValues.size === 1) {
  add('HERO_UNIFORM', 'warning', `All ${heroCount} hero tokens use the same intensity (${[...heroValues][0]}).`, 'Vary hero 1.15-1.25 on verses and 1.40-1.55 on the chorus.');
}
if (snapInCount < MIN.snapIn) add('SNAP_IN_MIN', 'error', `Only ${snapInCount} snapIn tokens (need >= ${MIN.snapIn}).`, 'Pair snapIn with ghostText, autocomplete, or liveReplace accepts.');
if (ghostCount < MIN.ghostText) add('GHOST_MIN', 'error', `ghostText=${ghostCount} (need >= ${MIN.ghostText}).`, 'Add two Copilot [Tab] completions.');
if (selectCount < MIN.selectAt) add('SELECT_MIN', 'error', `selectAt=${selectCount} (need >= ${MIN.selectAt}).`, 'Add four per-token cyan selection highlights.');
if (shortSelectCount > 0 && shortSelectCount >= Math.ceil(selectCount * 0.5)) add('SELECT_TOO_SHORT', 'error', `${shortSelectCount}/${selectCount} selections last < 0.55s.`, 'Hold selections 0.8-1.6s.');
if (tooltipCount < MIN.tooltip) add('TOOLTIP_MIN', 'error', `tooltip=${tooltipCount} (need >= ${MIN.tooltip}).`, 'Add two floating hover or signature tooltips.');
if (acCount < MIN.autocomplete) add('AUTOCOMPLETE_MIN', 'error', `autocomplete=${acCount} (need >= ${MIN.autocomplete}).`, 'Add one IntelliSense dropdown with 3+ items.');
if (lrCount < MIN.liveReplace) add('LIVE_REPLACE_MIN', 'error', `liveReplace=${lrCount} (need >= ${MIN.liveReplace}).`, 'Add one live selection-and-replace beat.');
if (badgeCount < MIN.badge) add('BADGE_MIN', 'error', `badge=${badgeCount} (need >= ${MIN.badge}).`, 'Add one Error Lens inline pill.');

const acWindows = LINES.filter((l) => l.autocomplete).map((l) => [l.autocomplete.tOpen - 0.8, l.autocomplete.tAccept + 0.5]);
const inAcWindow = (t) => acWindows.some(([a, b]) => t >= a && t <= b);
const lyricMacroShots = [];
let hasTerminalDive = false;

for (let i = 0; i < CAMERA_SHOTS.length; i++) {
  const s = CAMERA_SHOTS[i];
  const isIntroOutro = s.t <= 0.2 || s.t >= dur - 2.2;
  const isWideFlyover = s.dist >= 500;
  const isTermDive = Number(s.panBiasY) <= -160;
  if (isTermDive && s.t >= dur - 6.0) hasTerminalDive = true;

  if (!isIntroOutro && !isWideFlyover && !isTermDive && !inAcWindow(s.t)) {
    lyricMacroShots.push(s);
    if (s.dist > MIN.cameraMacroMax) add('FLAT_CAMERA', 'error', `Camera at t=${s.t}s: dist=${s.dist} (> ${MIN.cameraMacroMax}).`, 'Keep lyric close-ups at dist 212-265.');
    if (Number(s.panBiasY) < -18) add('WANDERING_CAMERA', 'error', `Camera at t=${s.t}s: panBiasY=${s.panBiasY} drifts below the code.`, 'Keep panBiasY -12..+12 on lyric shots; use -215 only for the Terminal Dive.');
  }

  if (i > 0) {
    const gap = s.t - CAMERA_SHOTS[i - 1].t;
    if (gap > 3.0 && s.t < dur - 2.0) add('SLOW_CAMERA_PACING', 'error', `${gap.toFixed(2)}s camera gap between t=${CAMERA_SHOTS[i - 1].t}s and t=${s.t}s.`, 'Cut or add a shot to keep gaps under 2.5s.');
    if (gap < 0.28) add('JERKY_CAMERA', 'error', `${gap.toFixed(2)}s camera gap between t=${CAMERA_SHOTS[i - 1].t}s and t=${s.t}s.`, 'Keep shots at least 0.30s apart.');
  }
}

if (!hasTerminalDive) add('MISSING_TERMINAL_DIVE', 'error', 'No camera shot in the final 6s dives into the Terminal panel.', 'Add a shot with panBiasY <= -180 and dist 240-270 while TERMINAL_LOGS runs.');

if (lyricMacroShots.length >= 8) {
  const absYaws = new Set(lyricMacroShots.map((s) => Math.abs(Number(s.yaw || 0)).toFixed(2)));
  const pitches = new Set(lyricMacroShots.map((s) => Number(s.pitch || 0).toFixed(2)));
  const panXs = new Set(lyricMacroShots.map((s) => Number(s.panBiasX || 0).toFixed(0)));
  if (absYaws.size <= 2 || pitches.size <= 1 || panXs.size <= 1) {
    add('ROBOTIC_CAMERA_LOOP', 'error', `Across ${lyricMacroShots.length} shots: unique |yaw|=${absYaws.size}, pitch=${pitches.size}, panBiasX=${panXs.size}.`, 'Vary angles per phrase: |yaw| 0.18-0.46, pitch -0.09..+0.05, panBiasX 10-26.');
  }
}

if (IMPACT_TIMES.length >= 5) {
  const uniqueS = new Set(IMPACT_TIMES.map((imp) => Number(imp.s || 0).toFixed(2)));
  if (uniqueS.size <= 2) add('FLAT_IMPACT_DYNAMICS', 'error', `Only ${uniqueS.size} unique impact strengths across ${IMPACT_TIMES.length} hits.`, 'Scale s from ~0.95-1.20 on verses to 1.40-1.55 on the chorus.');
}

if (bodyLines.length >= 4 && CAMERA_SHOTS.length >= 6) {
  let syncedLines = 0;
  for (const bl of bodyLines) {
    const hits = [bl.tStart, ...bl.ln.tokens.filter((t) => Number(t.hero) >= 1.15).map((t) => Number(t.t0))];
    if (CAMERA_SHOTS.some((s) => hits.some((ht) => Math.abs(s.t - ht) <= 0.35))) syncedLines++;
  }
  const syncRatio = syncedLines / bodyLines.length;
  if (syncRatio < 0.5) add('UNSYNCED_CAMERA_SHOTS', 'error', `Only ${syncedLines}/${bodyLines.length} lines (${Math.round(syncRatio * 100)}%) have a camera move within ±0.35s.`, 'Retime CAMERA_SHOTS to this song\'s exact line starts and hero words.');
}

if (IMPACT_TIMES.length >= 4 && heroAndStartTimes.length >= 4) {
  const termTimes = TERMINAL_LOGS.map((l) => Number(l.t0)).concat(ERROR_GLITCH_WINDOWS.map((w) => Number(w.t0)));
  const validTargets = [...heroAndStartTimes, ...termTimes];
  const syncedImpacts = IMPACT_TIMES.filter((imp) => validTargets.some((vt) => Math.abs(imp.t - vt) <= 0.40)).length;
  const impRatio = syncedImpacts / IMPACT_TIMES.length;
  if (impRatio < 0.45) add('UNSYNCED_IMPACT_TIMES', 'error', `Only ${syncedImpacts}/${IMPACT_TIMES.length} impacts (${Math.round(impRatio * 100)}%) align within ±0.40s.`, 'Retime IMPACT_TIMES to this song\'s lyric starts, hero words, or terminal events.');
}

if (bodyLines.length >= 8 && blankLineCount === 0 && bodyIndents.size <= 1) {
  add('VISUAL_RHYTHM_TIP', 'warning', 'No blank stanza line and only one indent level.', 'Add a blank stanza line or a nested indent so the file reads like structured TypeScript.');
}

let novelty = null;
const baselineFile = baselinePath ? path.resolve(baselinePath) : path.join(ROOT, 'fixtures', 'demo', 'choreography.demo.js');
if (!noNovelty && !demoMode && fs.existsSync(baselineFile) && path.resolve(baselineFile) !== fullPath) {
  try {
    const base = await import(pathToFileURL(baselineFile).href);
    const baseShots = base.CAMERA_SHOTS || [];
    const baseImpacts = base.IMPACT_TIMES || [];
    const overlap = (list, ref) => {
      if (!list.length || !ref.length) return 0;
      return list.filter((x) => ref.some((y) => Math.abs(Number(x.t) - Number(y.t)) <= 0.25)).length / list.length;
    };
    const shotOverlap = overlap(CAMERA_SHOTS, baseShots);
    const impactOverlap = overlap(IMPACT_TIMES, baseImpacts);
    novelty = {
      baseline: path.relative(ROOT, baselineFile),
      shotOverlap: Number(shotOverlap.toFixed(3)),
      impactOverlap: Number(impactOverlap.toFixed(3)),
      similarity: Number(Math.max(shotOverlap, impactOverlap).toFixed(3)),
    };
    if (novelty.similarity >= MIN.novelty) {
      add('TEMPLATE_CLONE', 'error', `${Math.round(novelty.similarity * 100)}% of camera/impact times match the baseline fixture.`, 'Re-time camera shots and impacts to this song instead of cloning the demo.');
    }
  } catch {
    novelty = null;
  }
}

const errors = findings.filter((f) => f.severity === 'error');
const warnings = findings.filter((f) => f.severity === 'warning');
const ok = errors.length === 0 && !(strict && warnings.length > 0);
const summary = {
  version: VERSION,
  file: path.basename(fullPath),
  ok,
  strict,
  demo: demoMode,
  duration: dur,
  lines: LINES.length,
  bodyLines: bodyLines.length,
  avgTokensPerLine: Number(avgTokensPerCodeLine.toFixed(2)),
  cameraShots: CAMERA_SHOTS.length,
  syntaxColors: [...bodySemanticColors],
  heroTokens: heroCount,
  snapInTokens: snapInCount,
  microUI: { ghostText: ghostCount, selectAt: selectCount, tooltip: tooltipCount, autocomplete: acCount, liveReplace: lrCount, badge: badgeCount },
  hasTerminalDive,
  errorCount: errors.length,
  warningCount: warnings.length,
};
const payload = { version: VERSION, file: path.basename(fullPath), ok, strict, demo: demoMode, summary, metrics: { novelty, lyrics: lyricMetrics }, findings };

if (asJson) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log(`=== CHOREOGRAPHY LINT REPORT (v${VERSION}) ===`);
  console.log(JSON.stringify(summary, null, 2));
  if (warnings.length) {
    console.log('\nWARNINGS:');
    warnings.forEach((w) => console.log(`  [${w.rule}] ${w.message}\n    fix: ${w.fix}`));
  }
  if (errors.length) {
    console.log('\nERRORS (FIX BEFORE PREVIEW/RENDER):');
    errors.forEach((e) => console.log(`  [${e.rule}] ${e.message}\n    fix: ${e.fix}`));
  }
  console.log(ok ? '\nPASS: all quality gates satisfied.' : '\nFAIL: fix the errors above, then re-run.');
}

process.exit(ok ? 0 : 1);
