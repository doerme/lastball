import {categories, getSkin, THEME_CATALOG} from './skins.js';
import {playImpact, playUI} from './audio.js';

const el = id => document.getElementById(id);

export function paintMarble(element, skin) {
  element.className = 'part ' + skin.id;
  element.style.setProperty('--ink', skin.trail);
  element.style.setProperty('--glint', skin.highlight);
  element.style.setProperty('--shade', skin.shade);
  element.style.setProperty('--ball', skin.ink);
}

export function bindShop({read, commit, applyTheme, leave}) {
  const panel = el('skin-shop');
  const list = el('skin-list');
  const preview = el('try-on');
  const confirm = el('confirm-pack');
  const shade = el('shade');
  const tabs = el('categories');
  let category, trying, pack, returnTo, feedbackTimer;
  let lastPurchase, lockedUntil = 0;

  function inventory() {
    if (category === 'theme') return read().themeState;
    if (category === 'marble') return read().skinState;
    return null;
  }

  function displayAction(button, item, status) {
    const state = inventory();
    const equipped = state?.equippedId === item.id;
    const owned = state?.ownedIds.includes(item.id);
    const missing = item.price - read().score;
    button.dataset.id = item.id;
    button.dataset.action = owned ? 'equip' : 'purchase';
    button.disabled = equipped || (!owned && missing > 0);
    button.textContent = owned ? (equipped ? '使用中' : '使用') : '兑换 ' + item.price;
    button.setAttribute('aria-label', item.name + ' ' + button.textContent + (owned ? '' : ' 积分'));
    if (!owned && missing > 0) {
      const gap = '还差 ' + missing + ' 积分';
      if (category === 'theme') status.textContent = gap;
      else status.append(document.createElement('br'), gap);
    } else if (owned && category === 'theme') status.textContent = equipped ? '当前机台' : '已拥有';
  }

  function card(item) {
    const row = document.createElement('div');
    row.className = 'skin-option';
    if (inventory()?.equippedId === item.id) row.setAttribute('aria-current', 'true');
    const art = document.createElement(category === 'theme' ? 'button' : 'div');
    art.className = 'skin-preview';
    const copy = document.createElement('div');
    copy.className = 'skin-option-copy';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const status = document.createElement('small');
    if (category === 'theme') {
      art.dataset.preview = item.id;
      art.setAttribute('aria-label', '预览' + item.name);
      const img = new Image();
      img.alt = '';
      img.onerror = () => img.remove();
      img.src = item.thumbnail;
      art.style.backgroundColor = item.base;
      art.append(img);
      status.textContent = '永久解锁';
    } else if (category === 'marble') {
      const ball = document.createElement('i');
      paintMarble(ball, item);
      art.style.setProperty('--ink', item.trail);
      art.append(ball);
      status.textContent = item.effect;
    } else {
      const icon = document.createElement('i');
      paintMarble(icon, getSkin(read().skinState.equippedId));
      art.append(icon, '×' + item.amount);
      status.textContent = '钢珠 +' + item.amount + (item.discount ? ' · ' + item.discount : '');
    }
    const action = document.createElement('button');
    action.className = 'deal';
    displayAction(action, item, status);
    copy.append(name, status);
    row.append(art, copy, action);
    return row;
  }

  function render() {
    const wallet = read();
    el('skin-points').textContent = wallet.score;
    el('earned').textContent = wallet.earned;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', tab.dataset.category === category);
    list.dataset.category = category;
    const offset = list.scrollTop;
    const focused = document.activeElement.dataset.id;
    list.textContent = '';
    list.append(...categories[category].map(card));
    list.scrollTop = offset;
    const state = inventory();
    el('collection').textContent = state ? '已收集 ' + state.ownedIds.length + ' / ' + categories[category].length : '剩余钢珠 ' + wallet.balance + ' 颗';
    if (focused && !panel.hidden) {
      const button = list.querySelector('[data-id="' + focused + '"]');
      (button && !button.disabled ? button : tabs.querySelector('[aria-pressed=true]')).focus({preventScroll:true});
    }
  }

  function feedback(message) {
    clearTimeout(feedbackTimer);
    el('shop-feedback').textContent = message;
    feedbackTimer = setTimeout(() => el('shop-feedback').textContent = '', 2400);
  }

  function select(next) {
    category = next;
    feedback('');
    render();
    list.scrollTop = 0;
  }

  function open(initial) {
    panel.hidden = false;
    shade.hidden = false;
    select(initial);
    el('skin-shop-close').focus();
  }

  function hide() {
    if (trying) applyTheme(read().themeState.equippedId);
    trying = pack = null;
    panel.hidden = preview.hidden = confirm.hidden = true;
    shade.classList.remove('transparent');
  }

  function back() {
    if (!trying && !pack) return leave();
    playUI('close');
    restoreList();
  }

  function restoreList() {
    hide();
    panel.hidden = false;
    render();
    const target = list.querySelector(returnTo);
    (target && !target.disabled ? target : el('skin-shop-close')).focus({preventScroll:true});
  }

  async function tryOn(item) {
    playUI('select');
    trying = item;
    returnTo = '[data-preview="' + item.id + '"]';
    panel.hidden = true;
    preview.hidden = false;
    shade.classList.add('transparent');
    el('return-shop').focus();
    el('preview-name').textContent = item.name;
    const status = el('preview-status');
    const button = el('preview-action');
    displayAction(button, item, status);
    button.disabled = true;
    status.textContent = '加载中…';
    const loaded = await applyTheme(item.id);
    if (trying !== item || loaded == null) return;
    if (!loaded) {
      status.textContent = '加载失败，请返回重试';
      return;
    }
    status.textContent = '预览中';
    displayAction(button, item, status);
  }

  function act(button) {
    if (button.disabled) return;
    const item = getSkin(button.dataset.id, categories[category]);
    if (!item || (item === lastPurchase && performance.now() < lockedUntil)) return;
    if (category === 'supplies' && !pack) {
      playUI('open');
      pack = item;
      returnTo = '[data-id="' + item.id + '"]';
      panel.hidden = true;
      confirm.hidden = false;
      el('pack-title').textContent = '兑换' + item.name;
      el('pack-detail').textContent = '消耗 ' + item.price + ' 积分，获得 ' + item.amount + ' 颗钢珠。兑换后剩余 ' + (read().score - item.price) + ' 积分。';
      el('cancel-pack').focus();
      return;
    }
    const action = button.dataset.action;
    const result = commit(category, item.id, action);
    if (result === true && category === 'marble' && action === 'equip') {
      playImpact(item.id, false, 5);
    } else {
      playUI(result === true ? 'confirm' : 'error');
    }
    lastPurchase = item;
    lockedUntil = performance.now() + 350;
    if (pack) {
      restoreList();
      feedback(result === true ? '钢珠 +' + item.amount + ' 已到账' : result);
      return;
    }
    if (result !== true) {
      if (trying) el('preview-status').textContent = result;
      else feedback(result);
      return;
    }
    const message = (action === 'equip' ? '已使用' : '已解锁') + item.name;
    if (trying && action === 'purchase') {
      displayAction(button, item, el('preview-status'));
      el('preview-status').textContent = '已解锁';
    } else {
      if (trying) restoreList();
      else render();
      feedback(message);
    }
  }

  tabs.addEventListener('click', event => {
    if (!event.target.dataset.category) return;
    playUI('select');
    select(event.target.dataset.category);
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || panel.hidden) return;
    if (button.dataset.preview) tryOn(getSkin(button.dataset.preview, THEME_CATALOG));
    else act(button);
  });
  el('return-shop').onclick = back;
  el('preview-action').onclick = event => act(event.currentTarget);
  el('cancel-pack').onclick = back;
  el('buy-pack').onclick = () => {
    if (pack) act(list.querySelector(returnTo));
  };
  el('skin-shop-close').onclick = back;
  return {open, hide, back, feedback};
}
