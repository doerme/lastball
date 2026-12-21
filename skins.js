export const SKIN_CATALOG = Object.freeze([
  Object.freeze({
    id: 'silver',
    type: 'marble',
    name: '银钢',
    price: 0,
    material: Object.freeze({color: 0xe2f4ff}),
  }),
  Object.freeze({
    id: 'gold',
    type: 'marble',
    name: '金色',
    price: 100,
    material: Object.freeze({color: 0xe9b651}),
  }),
]);

const DEFAULT_SKIN_ID = 'silver';
const catalogById = new Map(SKIN_CATALOG.map(skin => [skin.id, skin]));

function normalizePoints(points) {
  const value = Number(points);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function isKnownSkinId(id) {
  return typeof id === 'string' && catalogById.has(id);
}

export function getSkin(skinId) {
  return catalogById.get(skinId) ?? null;
}

export function createSkinState(storedState = null) {
  const stored = storedState && typeof storedState === 'object' ? storedState : {};
  const storedIds = Array.isArray(stored.ownedIds) ? stored.ownedIds : [];
  const ownedIds = [...new Set([
    DEFAULT_SKIN_ID,
    ...storedIds.filter(isKnownSkinId),
  ])];
  const equippedId = ownedIds.includes(stored.equippedId)
    ? stored.equippedId
    : DEFAULT_SKIN_ID;
  return {ownedIds, equippedId};
}

export function purchaseSkin(state, skinId, points) {
  const normalized = createSkinState(state);
  const availablePoints = normalizePoints(points);
  const skin = getSkin(skinId);
  if (!skin) {
    return {state: normalized, points: availablePoints, changed: false, reason: 'unknown-skin'};
  }
  if (normalized.ownedIds.includes(skin.id)) {
    return {state: normalized, points: availablePoints, changed: false, reason: 'owned'};
  }
  if (availablePoints < skin.price) {
    return {
      state: normalized,
      points: availablePoints,
      changed: false,
      reason: 'insufficient-points',
      required: skin.price,
    };
  }
  return {
    state: {
      ...normalized,
      ownedIds: [...normalized.ownedIds, skin.id],
    },
    points: availablePoints - skin.price,
    changed: true,
    reason: 'purchased',
  };
}

export function equipSkin(state, skinId) {
  const normalized = createSkinState(state);
  const skin = getSkin(skinId);
  if (!skin) {
    return {state: normalized, changed: false, reason: 'unknown-skin'};
  }
  if (!normalized.ownedIds.includes(skin.id)) {
    return {state: normalized, changed: false, reason: 'not-owned'};
  }
  if (normalized.equippedId === skin.id) {
    return {state: normalized, changed: false, reason: 'equipped'};
  }
  return {
    state: {...normalized, equippedId: skin.id},
    changed: true,
    reason: 'equipped',
  };
}
