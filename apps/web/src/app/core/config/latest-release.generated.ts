// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.2-beta",
  "date": "2026-12-09",
  "title": {
    "zh-TW": "導航判定、大字卡與記帳輸入修正",
    "en": "Navigation, Showcard & Input Fixes"
  },
  "changes": {
    "zh-TW": [
      "修正九州行程誤判韓國導航，並改善桌機與手機開啟體驗",
      "手機地圖預覽卡新增當地名稱按鈕，可直接開啟大字卡",
      "補齊記帳與分帳欄位數字鍵盤，並加強滑動切天防誤觸"
    ],
    "en": [
      "Fixes Japan Kyushu Naver Map false positives and improves desktop and mobile link handling",
      "Adds local-name showcard access directly from the mobile map preview card",
      "Brings numeric keypads to all expense fields and reduces accidental day-swipe switches"
    ]
  }
};
