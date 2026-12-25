import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSkinState,
  equipSkin,
  purchaseSkin,
  SKIN_CATALOG,
  THEME_CATALOG,
  SUPPLIES,
  readWallet,
  transact,
} from './skins.js';

test('skin state always owns and equips the default silver marble', () => {
  assert.deepEqual(createSkinState(), {ownedIds: ['silver'], equippedId: 'silver'});
  assert.deepEqual(createSkinState({ownedIds: ['unknown'], equippedId: 'unknown'}), {
    ownedIds: ['silver'],
    equippedId: 'silver',
  });
});

test('purchasing gold requires 100 points and does not equip it', () => {
  const initial = createSkinState();
  const blocked = purchaseSkin(initial, 'gold', 99);
  assert.equal(blocked.changed, false);
  assert.equal(blocked.reason, 'insufficient-points');
  assert.equal(blocked.points, 99);

  const purchased = purchaseSkin(initial, 'gold', 100);
  assert.equal(purchased.changed, true);
  assert.equal(purchased.points, 0);
  assert.deepEqual(purchased.state, {ownedIds: ['silver', 'gold'], equippedId: 'silver'});
});

test('owned skins cannot be purchased twice and can be equipped', () => {
  const purchased = purchaseSkin(createSkinState(), 'gold', 125);
  const repeated = purchaseSkin(purchased.state, 'gold', purchased.points);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.reason, 'owned');
  assert.equal(repeated.points, 25);

  const equipped = equipSkin(purchased.state, 'gold');
  assert.equal(equipped.changed, true);
  assert.equal(equipped.state.equippedId, 'gold');
  assert.equal(equipSkin(equipped.state, 'silver').changed, true);
});

test('unknown and unowned skins do not mutate state', () => {
  const state = createSkinState();
  const unknownPurchase = purchaseSkin(state, 'rainbow', 500);
  assert.equal(unknownPurchase.changed, false);
  assert.equal(unknownPurchase.reason, 'unknown-skin');
  const unownedEquip = equipSkin(state, 'gold');
  assert.equal(unownedEquip.changed, false);
  assert.equal(unownedEquip.reason, 'not-owned');
});

test('old gold purchases are recovered once and supply packs never add earned points', () => {
  const wallet = readWallet(null, {balance: 0, score: 240, skinState: {ownedIds: ['gold'], equippedId: 'gold'}});
  assert.equal(wallet.earned, 340);
  assert.deepEqual(readWallet(wallet), wallet);
  assert.equal(wallet.themeState.equippedId, 'classic');
  for (const pack of SUPPLIES) {
    const buy = score => transact({...wallet, score}, 'supplies', pack.id, 'purchase');
    assert.equal(buy(pack.price - 1), null);
    assert.deepEqual(buy(pack.price), {...wallet, score: 0, balance: pack.amount});
  }
  assert.equal(transact(wallet, 'supplies', 'bogus', 'purchase'), null);
  const first = transact(wallet, 'supplies', 'bag', 'purchase');
  assert.deepEqual(transact(first, 'supplies', 'bag', 'purchase'), {...wallet, score: 60, balance: 10});
});

test('all permanent purchases cost 18550 points and the two collections equip independently', () => {
  let wallet = readWallet(null, {balance: 200, score: 18550});
  for (const catalog of [SKIN_CATALOG, THEME_CATALOG]) {
    assert.equal(catalog.length, 8);
    for (const item of catalog.slice(1)) {
      assert.equal(transact(wallet, item.type, item.id, 'equip'), null);
      assert.equal(transact({...wallet, score: item.price - 1}, item.type, item.id, 'purchase'), null);
      wallet = transact(wallet, item.type, item.id, 'purchase');
      assert.equal(transact(wallet, item.type, item.id, 'purchase'), null);
    }
  }
  assert.equal(wallet.score, 0);
  assert.equal(wallet.earned, 18550);
  assert.equal(wallet.balance, 200);
  for (const theme of THEME_CATALOG) {
    wallet = transact(wallet, 'theme', theme.id, 'equip') ?? wallet;
    for (const skin of SKIN_CATALOG) {
      wallet = transact(wallet, 'marble', skin.id, 'equip') ?? wallet;
      const restored = readWallet(JSON.parse(JSON.stringify(wallet)));
      assert.equal(restored.skinState.equippedId, skin.id);
      assert.equal(restored.themeState.equippedId, theme.id);
    }
  }
});
