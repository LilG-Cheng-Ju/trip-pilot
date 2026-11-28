// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.10.0-beta",
  "date": "2026-11-29",
  "title": {
    "zh-TW": "旅伴分帳來啦！多人記帳結算一次搞定",
    "en": "Group Expense Splitting Is Finally Here!"
  },
  "changes": {
    "zh-TW": [
      "支援加入同行旅伴，可記錄誰先代墊並切換平均分配或自訂分攤",
      "明細頁新增旅伴累積與最少轉帳結算建議，支援標記已付與複製結算單",
      "足跡頁統計僅計算屬於自己的實際分攤，代墊款項不再灌水個人總花費"
    ],
    "en": [
      "Add trip companions to track who paid and split bills equally or by custom amounts",
      "View per-companion spending bars, minimum-transfer settlement suggestions, and one-tap summary copy",
      "Count only your personal share in Logbook stats so group advances never inflate totals"
    ]
  }
};
