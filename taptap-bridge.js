import {TAPTAP_CONSTANTS} from './taptap-constants.js';

// The native bridge can be injected after the page starts, or be absent in a local preview.
let leaderboard,
  achievements,
  cloudBusy = false,
  lastCloudUpload = 0;
function optional(fn, fail = () => {}) {
  try {
    const result = fn();
    if (result && typeof result.catch === 'function') result.catch(fail);
    return result;
  } catch {
    fail();
  }
}

function uploadCloudSnapshot(snapshot) {
  const tap = window.tap;
  const root = tap?.env?.USER_DATA_PATH;
  if (!root || cloudBusy || Date.now() - lastCloudUpload < 60000) return;
  const fs = tap.getFileSystemManager?.(),
    cloud = tap.getCloudSaveManager?.();
  if (!fs || !cloud) return;
  cloudBusy = true;
  const filePath = root + '/lastball-save.json';
  const fail = () => {
    cloudBusy = false;
  };
  const success = () => {
    lastCloudUpload = Date.now();
    cloudBusy = false;
  };
  const archive = (result) =>
    optional(() => {
      const current = result?.saves?.find((item) => item.name === 'lastball_save');
      const options = {
        archiveMetaData: {name: 'lastball_save', summary: '弹珠机大师主进度'},
        archiveFilePath: filePath,
        success,
        fail,
      };
      return current?.uuid
        ? cloud.updateArchive({archiveUUID: current.uuid, ...options})
        : cloud.createArchive(options);
    }, fail);
  optional(
    () =>
      fs.writeFile({
        filePath,
        data: JSON.stringify(snapshot),
        encoding: 'utf8',
        fail,
        success: () => optional(() => cloud.getArchiveList({success: archive, fail}), fail),
      }),
    fail,
  );
}
export function syncProgress(snapshot) {
  try {
    localStorage.setItem('lastball-cloud-snapshot', JSON.stringify(snapshot));
  } catch {}
  optional(() => uploadCloudSnapshot(snapshot));
}

function callService(service, method, ...args) {
  const manager = optional(() => {
    if (service === 'rank') return (leaderboard ??= window.tap?.getLeaderboardManager?.());
    return (achievements ??= window.tap?.createAchievementManager?.({toastEnable: true}));
  });
  return optional(() => {
    if (typeof manager?.[method] !== 'function') return false;
    const result = manager[method](...args);
    if (result && typeof result.catch === 'function') result.catch(() => {});
    return true;
  });
}
const {leaderboardId} = TAPTAP_CONSTANTS;
export function submitScore(score) {
  if (leaderboardId)
    callService('rank', 'submitScores', {
      scores: [{leaderboardId, score: Math.trunc(score)}],
      callback: {onSuccess() {}, onFailure() {}},
    });
}
export function openLeaderboard() {
  return (
    leaderboardId &&
    callService('rank', 'openLeaderboard', {
      leaderboardId,
      collection: 'public',
      callback: {onSuccess() {}, onFailure() {}},
    })
  );
}
export function unlockAchievement(name) {
  const achievementId = TAPTAP_CONSTANTS.achievements[name];
  if (achievementId) callService('achievement', 'unlockAchievement', {achievementId});
}
export function incrementAchievement(name, steps = 1) {
  const achievementId = TAPTAP_CONSTANTS.achievements[name];
  if (achievementId)
    callService('achievement', 'incrementAchievement', {achievementId, steps: Math.max(1, Math.trunc(steps))});
}
export function showAchievements() {
  return callService('achievement', 'showAchievements');
}

export function hasRewardedVideo() {
  return !!optional(() => typeof window.tap?.createRewardedVideoAd === 'function');
}

// H5 uses the app's TapTap placement. The SDK reuses a single video instance.
let rewardedVideo, pendingVideo;
export function cancelRewardedVideoLoad() {
  if (pendingVideo && !pendingVideo.showing) pendingVideo.finish('cancelled');
}

export function watchRewardedVideo(canShow) {
  if (pendingVideo || !hasRewardedVideo()) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    const finish = (result) => {
      if (pendingVideo !== request) return;
      clearTimeout(request.timer);
      pendingVideo = null;
      resolve(result);
    };
    const fail = () => finish('unavailable');
    const request = {finish, showing: false, timer: setTimeout(fail, 15000)};
    pendingVideo = request;
    try {
      if (!rewardedVideo) {
        const ad = window.tap.createRewardedVideoAd({orientation: 'portrait'});
        ad.onError(() => pendingVideo?.finish('unavailable'));
        ad.onClose((result) => {
          if (pendingVideo?.showing) pendingVideo.finish(result?.isEnded === true ? 'completed' : 'skipped');
        });
        rewardedVideo = ad;
      }
      // Loading or successfully opening the video never grants a reward.
      Promise.resolve(rewardedVideo.load()).then(() => {
        if (pendingVideo !== request) return;
        if (!canShow() || document.hidden) return finish('cancelled');
        clearTimeout(request.timer);
        request.timer = setTimeout(fail, 180000);
        request.showing = true;
        return rewardedVideo.show();
      }).catch(fail);
    } catch {
      fail();
    }
  });
}
