// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.8-beta",
  "date": "2026-12-20",
  "title": {
    "zh-TW": "行程細節同步與行前清單提醒強化",
    "en": "Itinerary Sync & Prep Alert Polish"
  },
  "changes": {
    "zh-TW": [
      "編輯行程時完整保留進階欄位，修改航班代碼後自動重新定位機場座標",
      "切換住宿方案或刪除天數後自動更新跨日路線，地圖連線保持即時同步",
      "行前清單為空時仍顯示飯店免費取消期限提醒，編輯衝突時保留原輸入"
    ],
    "en": [
      "Preserves extra itinerary fields on edits and refreshes airport pins when flight codes change",
      "Refreshes multi-day map routes automatically after switching hotel plans or deleting itinerary days",
      "Shows hotel cancellation deadlines on empty prep checklists and keeps inline edits on conflicts"
    ]
  }
};
