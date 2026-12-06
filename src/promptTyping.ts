export type PromptToken = { text: string; pinyin: string; part: number };
export type PromptFrame = { text: string[]; composition: string; part: number };

const han = /^\p{Script=Han}+$/u;
const punctuation = /^\p{P}$/u;
const typingSpeedupMs = 20;
const minTypingDelayMs = 4;
const wordSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
  : null;

export function tokenizePrompt(parts: string[], pinyin: Record<string, string>): PromptToken[] {
  // A supplied phrase takes priority over the browser's word boundaries.
  const phrases = Object.keys(pinyin)
    .filter((word) => word.length >= (wordSegmenter ? 3 : 2) && han.test(word))
    .sort((a, b) => b.length - a.length);
  const phrasePattern = phrases.length ? new RegExp(phrases.join('|'), 'gu') : null;

  return parts.flatMap((part, index) => {
    const segments: string[] = [];
    const appendWords = (text: string) => {
      // Keep punctuation separate, even when several marks are adjacent.
      for (const chunk of text.match(/\p{Script=Han}+|\p{P}|[^\p{Script=Han}\p{P}]+/gu) ?? []) {
        if (!han.test(chunk)) segments.push(chunk);
        else if (wordSegmenter) {
          for (const { segment } of wordSegmenter.segment(chunk)) segments.push(segment);
        } else segments.push(...Array.from(chunk));
      }
    };
    let previousEnd = 0;
    for (const match of phrasePattern ? part.matchAll(phrasePattern) : []) {
      appendWords(part.slice(previousEnd, match.index));
      segments.push(match[0]);
      previousEnd = match.index + match[0].length;
    }
    appendWords(part.slice(previousEnd));
    return segments.map((text) => {
      const characters = Array.from(text, (character) => pinyin[character]);
      return {
        text,
        pinyin: han.test(text)
          ? pinyin[text] || (characters.every(Boolean) ? characters.join('') : '')
          : '',
        part: index,
      };
    });
  });
}

export function* promptTypingFrames(parts: string[], tokens: PromptToken[]) {
  const committed = parts.map(() => '');
  const keyDelays = [27, 32, 23, 29, 37];

  for (const [tokenIndex, token] of tokens.entries()) {
    for (let letter = 1; letter <= token.pinyin.length; letter += 1) {
      const delay = letter === token.pinyin.length ? 50 : keyDelays[(tokenIndex + letter) % keyDelays.length];
      yield {
        frame: { text: [...committed], composition: token.pinyin.slice(0, letter), part: token.part },
        delay: Math.max(minTypingDelayMs, delay - typingSpeedupMs),
      };
    }

    committed[token.part] += token.text;
    const delay = token.pinyin ? 22 + tokenIndex % 4 * 5 : 14;
    yield {
      frame: { text: [...committed], composition: '', part: token.part },
      delay: punctuation.test(token.text) ? 300 : Math.max(minTypingDelayMs, delay - typingSpeedupMs),
    };
  }
}
