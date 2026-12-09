/** Typed token produced when splitting free-text notes into plain text and safe HTTP(S) links. */
export type NoteSegment =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; href: string };

const NOTE_URL_RE = /https?:\/\/[^\s<>"'\u3000-\u303f\uff00-\uffef]+/gi;
const TRAILING_ASCII_PUNCT_RE = /[.,;:!?]+$/;

function countOccurrences(str: string, char: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === char) {
      count++;
    }
  }
  return count;
}

/**
 * Trim trailing sentence punctuation and unmatched closing brackets from a raw URL candidate
 * while keeping balanced delimiters intact (e.g. Wikipedia URLs ending with `)`).
 */
function trimTrailingDelimiters(candidate: string): string {
  let end = candidate.length;

  while (end > 0) {
    const slice = candidate.slice(0, end);
    const punctMatch = TRAILING_ASCII_PUNCT_RE.exec(slice);
    if (punctMatch) {
      end -= punctMatch[0].length;
      continue;
    }

    const last = candidate[end - 1];
    if (last === ')' && countOccurrences(slice, ')') > countOccurrences(slice, '(')) {
      end--;
      continue;
    }
    if (last === ']' && countOccurrences(slice, ']') > countOccurrences(slice, '[')) {
      end--;
      continue;
    }
    if (last === '}' && countOccurrences(slice, '}') > countOccurrences(slice, '{')) {
      end--;
      continue;
    }
    break;
  }

  return candidate.slice(0, end);
}

function toSafeHttpHref(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

function pushText(segments: NoteSegment[], text: string): void {
  if (!text) {
    return;
  }
  const prev = segments.at(-1);
  if (prev && prev.kind === 'text') {
    prev.text += text;
    return;
  }
  segments.push({ kind: 'text', text });
}

/**
 * Split an itinerary note string into alternating plain-text and validated HTTP(S) link segments.
 * Preserves newlines and all punctuation verbatim without innerHTML injection risk.
 */
export function parseNoteSegments(raw: string | null | undefined): NoteSegment[] {
  if (!raw) {
    return [];
  }

  const segments: NoteSegment[] = [];
  let cursor = 0;
  NOTE_URL_RE.lastIndex = 0;

  for (const match of raw.matchAll(NOTE_URL_RE)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      pushText(segments, raw.slice(cursor, start));
    }

    const matched = match[0];
    const cleanUrl = trimTrailingDelimiters(matched);
    const trailing = matched.slice(cleanUrl.length);
    const safeHref = cleanUrl ? toSafeHttpHref(cleanUrl) : null;

    if (safeHref) {
      segments.push({ kind: 'link', text: cleanUrl, href: safeHref });
      pushText(segments, trailing);
    } else {
      pushText(segments, matched);
    }

    cursor = start + matched.length;
  }

  if (cursor < raw.length) {
    pushText(segments, raw.slice(cursor));
  }

  return segments;
}
