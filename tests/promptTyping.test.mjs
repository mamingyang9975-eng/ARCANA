import assert from 'node:assert/strict';
import test from 'node:test';
import { promptTypingFrames, tokenizePrompt } from '../src/promptTyping.ts';
import pinyin from '../src/promptPinyin.json' with { type: 'json' };
import { selfCards } from '../src/selfCards.ts';

test('four-character expressions are committed together without losing surrounding text', () => {
  const parts = ['如果你已经一丝不挂，慢慢呼吸。', '不要有所保留！'];
  const tokens = tokenizePrompt(parts, pinyin);
  assert.equal(tokens.filter((token) => token.part === 0).map((token) => token.text).join(''), parts[0]);
  assert.equal(tokens.filter((token) => token.part === 1).map((token) => token.text).join(''), parts[1]);
  assert.equal(tokens.find((token) => token.text === '一丝不挂')?.pinyin, 'yisibugua');
  assert.equal(tokens.find((token) => token.text === '有所保留')?.pinyin, 'yousuobaoliu');
});

test('each punctuation mark pauses for 300ms, even next to another mark or a paragraph break', () => {
  const parts = ['好，“继续”！', '再来。'];
  const frames = [...promptTypingFrames(parts, tokenizePrompt(parts, pinyin))];
  assert.deepEqual(frames.filter(({ delay }) => delay === 300).map(({ frame }) => (
    Array.from(frame.text[frame.part]).at(-1)
  )), ['，', '“', '”', '！', '。']);
  assert.deepEqual(frames.at(-1).frame.text, parts);
});

test('the reading prompt previews individual pinyin keys, then commits the entire phrase at once', () => {
  const parts = ['有没有角色扮演？'];
  const frames = [...promptTypingFrames(parts, tokenizePrompt(parts, pinyin))];
  const compositions = frames.filter(({ frame }) => frame.composition).map(({ frame }) => frame.composition);
  assert.deepEqual(compositions.slice(0, 4), ['y', 'yo', 'you', 'youm']);
  assert.equal(compositions.at(-1), 'juesebanyan');
  assert.deepEqual(frames.filter(({ frame }) => !frame.composition).map(({ frame }) => frame.text[0]), [
    '有没有', '有没有角色扮演', '有没有角色扮演？',
  ]);
});

test('all authored self-exploration prompts can be fully typed in pinyin', () => {
  const prompts = selfCards.map(({ text }) => text);
  for (const prompt of prompts) {
    const parts = prompt.split('\n');
    const tokens = tokenizePrompt(parts, pinyin);
    const missing = tokens.filter(({ text, pinyin }) => /\p{Script=Han}/u.test(text) && !pinyin);
    assert.deepEqual(missing, []);
    assert.deepEqual([...promptTypingFrames(parts, tokens)].at(-1).frame.text, parts);
  }
});
