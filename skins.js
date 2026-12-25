function marble(id, name, price, effect, color, emissive, trail, highlight, shade) {
  const ink = '#' + color.toString(16).padStart(6, '0');
  return Object.freeze({
    id, type: 'marble', name, price, effect, trail, highlight, shade, ink,
    material: Object.freeze({color, emissive}),
  });
}

export const SKIN_CATALOG = Object.freeze([
  marble('silver', '银钢', 0, '冰蓝光轨', 0xd4edff, 0x05142b, '#25eafd', '#e4ffff', '#253756'),
  marble('gold', '金色', 100, '琥珀光轨', 0xffab20, 0x341100, '#ff9a1b', '#fff6b0', '#753007'),
  marble('jade', '翡翠', 200, '碧绿光轨', 0x0fea96, 0x004223, '#19ff99', '#caffed', '#034e37'),
  marble('flame', '烈焰', 350, '火焰拖尾', 0xff451a, 0x7c1104, '#ff500b', '#ffdf59', '#780615'),
  marble('frost', '极冰', 500, '冰晶光轨', 0x54baff, 0x103880, '#66c7ff', '#fafcff', '#143b9f'),
  marble('violet', '幻紫', 800, '紫电光轨', 0xb032ff, 0x3e006e, '#c550ff', '#f8c3ff', '#3a0562'),
  marble('void', '暗物质', 1500, '紫红能量环', 0x170a2d, 0x0f0014, '#ff2494', '#fa91ff', '#060113'),
  marble('galaxy', '星河', 3000, '星光彩虹拖尾', 0x566aff, 0x221373, '#6a70ff', '#92fff9', '#361477'),
]);

export const THEME_CATALOG = Object.freeze([
  {id: 'classic', name: '经典街机', price: 0, metal: '#e7ad54', light: '#47ffff', base: '#0d2442'},
  {id: 'sakura', name: '樱花物语', price: 300, metal: '#ffe7d8', light: '#ff93c9', base: '#602547'},
  {id: 'ocean', name: '深海秘境', price: 500, metal: '#6cdbd6', light: '#4dffdc', base: '#033959'},
  {id: 'lava', name: '熔岩地狱', price: 800, metal: '#cd5121', light: '#ff972e', base: '#420e16'},
  {id: 'cyber', name: '赛博都市', price: 1200, metal: '#da69ff', light: '#33edff', base: '#36116d'},
  {id: 'ice', name: '极光冰境', price: 1800, metal: '#d2eeff', light: '#87ffed', base: '#215290'},
  {id: 'empire', name: '黄金帝国', price: 2500, metal: '#ffb61e', light: '#ffe798', base: '#392110'},
  {id: 'cosmos', name: '星海神域', price: 5000, metal: '#949aff', light: '#ff88ec', base: '#211455'},
].map(theme => Object.freeze({
  ...theme, type: 'theme',
  image: theme.id === 'classic' ? './arcade-hall.webp' : './themes/' + theme.id + '.webp',
  thumbnail: './themes/' + theme.id + '-thumb.webp',
})));

export const SUPPLIES = Object.freeze([
  {id: 'single', name: '应急补给', price: 20, amount: 1},
  {id: 'bag', name: '小袋钢珠', price: 90, amount: 5, discount: '9 折'},
  {id: 'case', name: '豪华补给箱', price: 240, amount: 15, discount: '8 折'},
]);

export const categories = {marble: SKIN_CATALOG, theme: THEME_CATALOG, supplies: SUPPLIES};

function normalizePoints(points) {
  const value = Number(points);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function getSkin(id, catalog = SKIN_CATALOG) {
  return catalog.find(item => item.id === id) ?? null;
}

export function createSkinState(storedState = null, catalog = SKIN_CATALOG) {
  const defaultId = catalog[0].id;
  const stored = storedState && typeof storedState === 'object' ? storedState : {};
  const storedIds = Array.isArray(stored.ownedIds) ? stored.ownedIds : [];
  const ownedIds = [...new Set([
    defaultId,
    ...storedIds.filter(id => getSkin(id, catalog)),
  ])];
  const equippedId = ownedIds.includes(stored.equippedId)
    ? stored.equippedId
    : defaultId;
  return {ownedIds, equippedId};
}

export function purchaseSkin(state, skinId, points, catalog = SKIN_CATALOG) {
  const normalized = createSkinState(state, catalog);
  const availablePoints = normalizePoints(points);
  const skin = getSkin(skinId, catalog);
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

export function equipSkin(state, skinId, catalog = SKIN_CATALOG) {
  const normalized = createSkinState(state, catalog);
  const skin = getSkin(skinId, catalog);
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

export function readWallet(saved, legacy) {
  const source = saved ?? legacy;
  const skinState = createSkinState(source.skinState);
  const themeState = createSkinState(source.themeState, THEME_CATALOG);
  const score = normalizePoints(source.score);
  const spent = !saved && skinState.ownedIds.includes('gold') ? 100 : 0;
  const earned = Math.max(score + spent, normalizePoints(source.earned));
  return {score, earned, skinState, themeState, balance: normalizePoints(source.balance)};
}

export function transact(wallet, category, id, action) {
  if (category === 'supplies') {
    const pack = getSkin(id, SUPPLIES);
    if (action !== 'purchase' || !pack || wallet.score < pack.price) return null;
    return {...wallet, score: wallet.score - pack.price, balance: wallet.balance + pack.amount};
  }
  if (category !== 'theme' && category !== 'marble') return null;
  const key = category === 'theme' ? 'themeState' : 'skinState';
  const catalog = categories[category];
  if (action === 'equip') {
    const result = equipSkin(wallet[key], id, catalog);
    return result.changed ? {...wallet, [key]: result.state} : null;
  }
  if (action !== 'purchase') return null;
  const result = purchaseSkin(wallet[key], id, wallet.score, catalog);
  return result.changed ? {...wallet, score: result.points, [key]: result.state} : null;
}
