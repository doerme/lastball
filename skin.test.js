import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSkinState,
  equipSkin,
  purchaseSkin,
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
