// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.0-beta",
  "date": "2026-12-21",
  "title": {
    "zh-TW": "本地快取秒開與連線狀態分級",
    "en": "Instant Offline Opening & Smart Sync"
  },
  "changes": {
    "zh-TW": [
      "開啟 App 立即顯示本機行程與花費，冷啟動與弱網免等待",
      "背景同步滿四秒才輕量提醒，僅送出變更時顯示喚醒畫面",
      "區分離線與無法連線伺服器，回前景或點重試後自動恢復"
    ],
    "en": [
      "Opens saved trips, itineraries, and expenses immediately without waiting on cold server starts",
      "Keeps background refreshes quiet for four seconds, locking the screen only during slow saves",
      "Distinguishes device offline from unreachable servers, unlocking edits automatically on retry or app return"
    ]
  }
};
