import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../client/src/games.ts';
import { LETTERS } from '../client/src/letters.ts';

test('every game’s name can be painted as a title', () => {
  for (const { name } of Object.values(GAMES)) {
    for (const letter of name.toUpperCase().replaceAll(' ', '')) assert.ok(LETTERS[letter], `no ${letter} for ${name}`);
  }
});

test('every row of a letter is as wide as the others', () => {
  for (const [letter, rows] of Object.entries(LETTERS)) {
    assert.equal(rows.length, 6, letter);
    assert.equal(new Set(rows.map((row) => row.length)).size, 1, letter);
  }
});
