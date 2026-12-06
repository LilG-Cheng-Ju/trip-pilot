// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.11.1-beta",
  "date": "2026-12-06",
  "title": {
    "zh-TW": "介面操作細節與無障礙體驗優化",
    "en": "Accessibility, Keyboard & Mobile Input Polish"
  },
  "changes": {
    "zh-TW": [
      "修正中文選字按 Enter 誤送出的問題，手機輸入不再自動放大畫面",
      "補齊視窗與選單的鍵盤方向鍵操作，焦點位置不被頂部列遮擋",
      "旅程、花費與足跡頁改用版面預覽載入畫面，離線提示更清楚"
    ],
    "en": [
      "Fixed premature Enter submission while typing Chinese and prevented mobile input zoom",
      "Added full keyboard navigation across dialogs, menus, and tabs with clear focus rings",
      "Added layout preview placeholders while loading pages and clearer offline status hints"
    ]
  }
};
