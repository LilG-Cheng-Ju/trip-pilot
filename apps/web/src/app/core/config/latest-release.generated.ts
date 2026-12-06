// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.12.1-beta",
  "date": "2026-12-07",
  "title": {
    "zh-TW": "編輯保護、載入體驗與系統穩定強化",
    "en": "Unsaved Edit Guard, Loading & Stability Polish"
  },
  "changes": {
    "zh-TW": [
      "編輯清單時誤點視窗外會先跳出提醒，避免未儲存內容遺失",
      "行程、摘要與公開分享頁改用骨架載入畫面，深色地圖縮放鈕更清晰",
      "強化登入離線載入與多操作同步穩定性，頁面回應更可靠"
    ],
    "en": [
      "Prompts before closing an unsaved editor so accidental taps never discard your draft",
      "Added layout placeholders while loading pages and refined dark mode map zoom controls",
      "Improved offline sign-in resilience and rapid edit syncing for steadier day-to-day use"
    ]
  }
};
