import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'vocabulary.json'), 'utf8')) as {
  words: {
    id: string;
    word: string;
    phonetic: string;
    partOfSpeech: string;
    meaning: string;
    example: string;
    exampleCn: string;
    level: string;
  }[];
};
const words = file.words;

describe('V4 curated vocabulary', () => {
  it('ships 100 unique words with complete learning fields', () => {
    expect(words).toHaveLength(100);
    expect(new Set(words.map((item) => item.id)).size).toBe(100);
    expect(new Set(words.map((item) => item.word.toLowerCase())).size).toBe(100);
    for (const word of words) {
      expect(word.id).toMatch(/^w\d{3}$/);
      expect(word.word.trim().length).toBeGreaterThan(0);
      expect(word.phonetic).toMatch(/^\/.+\/$/);
      expect(word.partOfSpeech.length).toBeGreaterThan(0);
      expect(word.meaning.length).toBeGreaterThan(0);
      expect(word.example.length).toBeGreaterThan(10);
      expect(word.exampleCn.length).toBeGreaterThan(0);
    }
  });

  it('uses each word in its example sentence', () => {
    for (const item of words) {
      expect(item.example.toLowerCase()).toContain(item.word.toLowerCase());
    }
  });
});
