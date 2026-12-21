import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRoundConfig,
  isValidRoundConfig,
  multiplierForSlot,
  settleSlot,
} from './round.js';

test('same seed creates the same round configuration', () => {
  const first = createRoundConfig({seed: 123456, roundId: 7});
  const second = createRoundConfig({seed: 123456, roundId: 7});
  assert.deepEqual(first, second);
});

test('round configuration selects 2 to 5 unique pockets and valid multipliers', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const round = createRoundConfig({seed});
    assert.ok(round.slots.length >= 2 && round.slots.length <= 5);
    assert.equal(new Set(round.slots.map(slot => slot.index)).size, round.slots.length);
    assert.ok(round.slots.every(slot => slot.index >= 0 && slot.index < 12));
    assert.ok(round.slots.every(slot => [2, 3, 5, 10].includes(slot.multiplier)));
    assert.equal(isValidRoundConfig(round), true);
  }
});

test('slot lookup returns multiplier for red pockets and zero for black pockets', () => {
  const round = createRoundConfig({seed: 98765});
  const redSlot = round.slots[0];
  const blackSlot = Array.from({length: 12}, (_, index) => index).find(index => !round.slots.some(slot => slot.index === index));
  assert.equal(multiplierForSlot(round, redSlot.index), redSlot.multiplier);
  assert.equal(multiplierForSlot(round, blackSlot), 0);
});

test('completed rounds remain valid and can be marked for regeneration', () => {
  const round = {...createRoundConfig({seed: 42}), needsNewRound: true};
  assert.equal(isValidRoundConfig(round), true);
});

test('settlement returns multiplier balls and a card only for 10x', () => {
  const round = {
    version: 1,
    roundId: 1,
    seed: 1,
    slots: [{index: 2, multiplier: 10}, {index: 8, multiplier: 3}],
    needsNewRound: false,
  };
  assert.deepEqual(settleSlot(round, 2), {multiplier: 10, reward: 10, card: true});
  assert.deepEqual(settleSlot(round, 8), {multiplier: 3, reward: 3, card: false});
  assert.deepEqual(settleSlot(round, 0), {multiplier: 0, reward: 0, card: false});
});
