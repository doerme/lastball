import {cancelRewardedVideoLoad, hasRewardedVideo, watchRewardedVideo} from './taptap-bridge.js';
import {playUI} from './audio.js';

const amount = 100;
const today = () => new Date().toLocaleDateString('en-CA');
const key = (day) => 'standard-daily-' + day;

export function bindDailyRewards(button, {read, save, grant, canShow}) {
  const title = button.querySelector('span');
  const detail = button.querySelector('small');
  // Retain the limit for this session even when the WebView denies storage.
  const session = new Map();
  let busy = false;
  let justClaimed = false;
  let feedback = '';
  let displayedDay;
  let displayedTotal;
  // TapTap's first-launch grace period also applies to optional videos.
  const now = Date.now();
  const firstOpen = read('standard-first-open');
  const started = firstOpen > 0 && firstOpen <= now ? firstOpen : now;
  if (started !== firstOpen) save('standard-first-open', started);
  const unlockAt = started + 60000;
  if (unlockAt > now) setTimeout(refresh, unlockAt - now);

  function claimed(day) {
    const saved = read(key(day));
    // Older releases stored 1 after granting the entire 200 in one step.
    return Math.max(session.get(day) || 0, saved === 1 ? 2 * amount : saved);
  }

  function award(day, previous) {
    if (claimed(day) !== previous) return;
    const total = previous + amount;
    session.set(day, total);
    save(key(day), total);
    grant(amount);
  }

  function display(label, text, disabled) {
    button.disabled = disabled;
    title.textContent = label;
    detail.textContent = text;
  }

  function refresh() {
    const day = today();
    if (day !== displayedDay) feedback = '';
    displayedDay = day;
    const total = claimed(day);
    displayedTotal = total;
    if (busy) return display('广告准备中', '看完再领 100 颗', true);
    if (!total) return display('每日领取', '免费 +100 钢珠', false);
    if (total !== amount) return display('今日已领', '共 200 颗钢珠', true);
    if (justClaimed) return display('已领 100 颗', '免费奖励已到账', true);
    if (!hasRewardedVideo()) return display('已领 100 颗', '广告暂不可用', true);
    if (Date.now() < unlockAt) return display('已领 100 颗', '首次满 1 分钟可加领', true);
    if (!canShow()) return display('已领 100 颗', '本球结束后可加领', true);
    display(feedback || '看广告再领', '看完 +100 钢珠', false);
  }

  button.addEventListener('click', async () => {
    if (busy || button.disabled) return;
    const day = today();
    const total = claimed(day);
    if (displayedDay !== day || displayedTotal !== total) return refresh();
    if (!total) {
      // A rapid double tap on the free reward must not launch a video.
      justClaimed = true;
      award(day, 0);
      setTimeout(() => {
        justClaimed = false;
        refresh();
      }, 900);
      return;
    }
    if (total !== amount || Date.now() < unlockAt || !canShow() || !hasRewardedVideo()) return refresh();
    playUI('select');
    busy = true;
    refresh();
    const result = await watchRewardedVideo(() => canShow() && claimed(day) === amount && today() === day);
    busy = false;
    // An ad that spans midnight belongs to the day it was started.
    if (result === 'completed') award(day, amount);
    feedback = result === 'skipped' ? '广告未看完' : result === 'unavailable' ? '重试加载广告' : '';
    refresh();
  });

  window.addEventListener('storage', (event) => {
    if (event.key === key(today())) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelRewardedVideoLoad();
    else refresh();
  });
  function midnight() {
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    setTimeout(() => {
      refresh();
      midnight();
    }, Math.max(1, next.getTime() - Date.now()));
  }
  midnight();
  return {
    refresh,
    cancelLoad: cancelRewardedVideoLoad,
    snapshot() {
      const day = today();
      return {day, total: claimed(day)};
    },
  };
}
