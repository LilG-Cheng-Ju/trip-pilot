import { parseNoteSegments } from './note-links.utils';

describe('note-links.utils', () => {
  it('returns empty array for null, undefined, or empty string', () => {
    expect(parseNoteSegments(null)).toEqual([]);
    expect(parseNoteSegments(undefined)).toEqual([]);
    expect(parseNoteSegments('')).toEqual([]);
  });

  it('keeps plain text without URLs intact including newlines', () => {
    const text = '第一行備註\n第二行備註：10:00 入場';
    expect(parseNoteSegments(text)).toEqual([{ kind: 'text', text }]);
  });

  it('tokenizes HTTP(S) URLs surrounded by CJK punctuation and preserves newlines', () => {
    const note = '田浦站周邊，NAVER https://naver.me/FG3cSXpu；首選\n細節見 https://example.com/guide。';
    expect(parseNoteSegments(note)).toEqual([
      { kind: 'text', text: '田浦站周邊，NAVER ' },
      { kind: 'link', text: 'https://naver.me/FG3cSXpu', href: 'https://naver.me/FG3cSXpu' },
      { kind: 'text', text: '；首選\n細節見 ' },
      { kind: 'link', text: 'https://example.com/guide', href: 'https://example.com/guide' },
      { kind: 'text', text: '。' },
    ]);
  });

  it('strips trailing ASCII sentence punctuation and unmatched closing delimiters', () => {
    const note = 'See (https://example.com/path?a=1&b=2), [http://foo.test/bar]!';
    expect(parseNoteSegments(note)).toEqual([
      { kind: 'text', text: 'See (' },
      {
        kind: 'link',
        text: 'https://example.com/path?a=1&b=2',
        href: 'https://example.com/path?a=1&b=2',
      },
      { kind: 'text', text: '), [' },
      { kind: 'link', text: 'http://foo.test/bar', href: 'http://foo.test/bar' },
      { kind: 'text', text: ']!' },
    ]);
  });

  it('preserves balanced parentheses inside URLs such as Wikipedia articles', () => {
    const note = 'Info: https://en.wikipedia.org/wiki/Busan_(disambiguation).';
    expect(parseNoteSegments(note)).toEqual([
      { kind: 'text', text: 'Info: ' },
      {
        kind: 'link',
        text: 'https://en.wikipedia.org/wiki/Busan_(disambiguation)',
        href: 'https://en.wikipedia.org/wiki/Busan_(disambiguation)',
      },
      { kind: 'text', text: '.' },
    ]);
  });

  it('does not linkify non-HTTP(S) schemes like javascript: or data:', () => {
    const note = 'Unsafe javascript:alert(1) and data:text/html,<script>stay plain</script>';
    expect(parseNoteSegments(note)).toEqual([{ kind: 'text', text: note }]);
  });
});
