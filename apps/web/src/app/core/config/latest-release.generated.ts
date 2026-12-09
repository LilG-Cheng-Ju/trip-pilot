// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.4-beta",
  "date": "2026-12-09",
  "title": {
    "zh-TW": "分享行程一鍵複製與備註連結優化",
    "en": "One-Click Shared Trip Copy & Note Links"
  },
  "changes": {
    "zh-TW": [
      "公開分享頁支援一鍵複製行程到自己的帳號，自動沿用隱私設定",
      "分享設定彈窗新增隱私標籤與預覽按鈕，管理既有連結更清楚",
      "行程備註內的網址可直接點擊開啟，手機窄螢幕也不再超出卡片"
    ],
    "en": [
      "Copy shared itineraries into your own account in one tap while respecting share privacy settings",
      "Refreshes the share modal with privacy badges and preview links for easier link management",
      "Makes URLs inside itinerary notes clickable and wraps long strings cleanly on narrow mobile screens"
    ]
  }
};
