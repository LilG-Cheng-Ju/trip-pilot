// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.12.4-beta",
  "date": "2026-12-08",
  "title": {
    "zh-TW": "編輯防呆、地圖縮放與操作穩定優化",
    "en": "Unsaved Edit Guard & Map Zoom Polish"
  },
  "changes": {
    "zh-TW": [
      "旅程、行程、方案與記帳彈窗皆補齊未存檔確認，按取消也不怕資料遺失",
      "在同一天內切換備選景點時保留地圖縮放比例，不再自動拉遠打斷檢視",
      "金額格式改依介面語系顯示，並改善快速連續操作與錯誤提示體驗"
    ],
    "en": [
      "Added confirmation dialogs before discarding unsaved edits across trip, itinerary, and expense forms",
      "Preserves your current map zoom when switching alternative stops within the same day plan",
      "Aligned currency formatting with your chosen language and made rapid edits and errors clearer"
    ]
  }
};
