export const ROUND_VERSION = 1;
export const DEFAULT_POCKET_COUNT = 12;
export const ROUND_MULTIPLIERS = Object.freeze([2, 3, 5, 10]);
export const ROUND_MULTIPLIER_WEIGHTS = Object.freeze([.50, .30, .15, .05]);

const UINT32_MAX = 0x100000000;

function normalizeSeed(seed) {
  const normalized = Number(seed) >>> 0;
  return normalized || 0x6d2b79f5;
}

export function createSeed() {
  const values = new Uint32Array(1);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(values);
    return normalizeSeed(values[0]);
  }
  return normalizeSeed(Date.now() ^ Math.floor(Math.random() * UINT32_MAX));
}

export function mulberry32(seed) {
  let value = normalizeSeed(seed);
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_MAX;
  };
}

export function weightedMultiplier(random) {
  const roll = random();
  let cursor = 0;
  for (let index = 0; index < ROUND_MULTIPLIERS.length; index++) {
    cursor += ROUND_MULTIPLIER_WEIGHTS[index];
    if (roll < cursor) return ROUND_MULTIPLIERS[index];
  }
  return ROUND_MULTIPLIERS[ROUND_MULTIPLIERS.length - 1];
}

export function createRoundConfig({seed = createSeed(), roundId = 1, pocketCount = DEFAULT_POCKET_COUNT} = {}) {
  const random = mulberry32(seed);
  const count = 2 + Math.floor(random() * 4);
  const indexes = Array.from({length: pocketCount}, (_, index) => index);
  for (let index = indexes.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [indexes[index], indexes[swapIndex]] = [indexes[swapIndex], indexes[index]];
  }
  const slots = indexes.slice(0, count).sort((a, b) => a - b).map(index => ({
    index,
    multiplier: weightedMultiplier(random),
  }));
  return {
    version: ROUND_VERSION,
    roundId: Math.max(1, Math.floor(Number(roundId) || 1)),
    seed: normalizeSeed(seed),
    slots,
    needsNewRound: false,
  };
}

export function multiplierForSlot(config, index) {
  if (!config || !Array.isArray(config.slots)) return 0;
  return config.slots.find(slot => slot.index === index)?.multiplier || 0;
}

export function settleSlot(config, index) {
  const multiplier = multiplierForSlot(config, index);
  return {
    multiplier,
    reward: multiplier,
    card: multiplier === 10,
  };
}

export function isValidRoundConfig(config, pocketCount = DEFAULT_POCKET_COUNT) {
  if (!config || config.version !== ROUND_VERSION || !Number.isInteger(config.roundId) || config.roundId < 1) return false;
  if (!Number.isInteger(config.seed) || config.seed < 0 || config.seed >= UINT32_MAX) return false;
  if (!Array.isArray(config.slots) || config.slots.length < 2 || config.slots.length > 5) return false;
  if (typeof config.needsNewRound !== 'boolean') return false;
  const seen = new Set();
  return config.slots.every(slot => {
    if (!slot || !Number.isInteger(slot.index) || slot.index < 0 || slot.index >= pocketCount) return false;
    if (seen.has(slot.index) || !ROUND_MULTIPLIERS.includes(slot.multiplier)) return false;
    seen.add(slot.index);
    return true;
  });
}
