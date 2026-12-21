import {TAPTAP_CONSTANTS} from './taptap-constants.js';

const tap = globalThis.tap;
const leaderboard = typeof tap?.getLeaderboardManager === 'function' ? tap.getLeaderboardManager() : null;
const achievements = typeof tap?.createAchievementManager === 'function'
  ? tap.createAchievementManager({toastEnable: true}) : null;
let cloudBusy = false;
let lastCloudUpload = 0;

function saveLocalSnapshot(snapshot) {
  try { localStorage.setItem('lastball-cloud-snapshot', JSON.stringify(snapshot)); } catch {}
}

function uploadCloudSnapshot(snapshot) {
  if (!tap || typeof tap.getCloudSaveManager !== 'function' || typeof tap.getFileSystemManager !== 'function') return;
  const userDataPath = tap.env?.USER_DATA_PATH;
  if (!userDataPath || cloudBusy || Date.now() - lastCloudUpload < 60000) return;
  cloudBusy = true;
  const filePath = `${userDataPath}/lastball-save.json`;
  const fs = tap.getFileSystemManager();
  const cloud = tap.getCloudSaveManager();
  fs.writeFile({filePath, data: JSON.stringify(snapshot), encoding: 'utf8', success: () => {
    cloud.getArchiveList({success: result => {
      const current = result?.saves?.find(item => item.name === 'lastball_save');
      const options = {
        archiveMetaData: {name: 'lastball_save', summary: '弹珠机大师主进度'}, archiveFilePath: filePath,
        success: () => { lastCloudUpload = Date.now(); cloudBusy = false; }, fail: () => { cloudBusy = false; },
      };
      if (current?.uuid) cloud.updateArchive({archiveUUID: current.uuid, ...options}); else cloud.createArchive(options);
    }, fail: () => { cloudBusy = false; }});
  }, fail: () => { cloudBusy = false; }});
}

export function syncProgress(snapshot) { saveLocalSnapshot(snapshot); uploadCloudSnapshot(snapshot); }
export function submitScore(score) {
  if (!leaderboard || !TAPTAP_CONSTANTS.leaderboardId) return;
  leaderboard.submitScores({scores: [{leaderboardId: TAPTAP_CONSTANTS.leaderboardId, score: Math.trunc(score)}], callback: {onSuccess() {}, onFailure() {}}});
}
export function openLeaderboard() {
  if (!leaderboard || !TAPTAP_CONSTANTS.leaderboardId) return;
  leaderboard.openLeaderboard({leaderboardId: TAPTAP_CONSTANTS.leaderboardId, collection: 'public', callback: {onSuccess() {}, onFailure() {}}});
}
export function unlockAchievement(name) {
  const id = TAPTAP_CONSTANTS.achievements[name];
  if (achievements && id) achievements.unlockAchievement({achievementId: id});
}
export function incrementAchievement(name, steps = 1) {
  const id = TAPTAP_CONSTANTS.achievements[name];
  if (achievements && id) achievements.incrementAchievement({achievementId: id, steps: Math.max(1, Math.trunc(steps))});
}
export function showAchievements() { achievements?.showAchievements(); }
