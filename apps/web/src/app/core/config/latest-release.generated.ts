// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.2-beta",
  "date": "2026-12-27",
  "title": {
    "zh-TW": "介面標題文案精簡優化",
    "en": "Cleaner Traditional Chinese UI Copy"
  },
  "changes": {
    "zh-TW": [
      "精簡足跡與花費頁的區塊標題，移除多餘的報表感用詞",
      "統一行程操作、分享視窗與後台確認對話框的標題語氣"
    ],
    "en": [
      "Tightens Traditional Chinese section headings across Logbook and Expenses for natural readability",
      "Aligns dialog titles across itinerary actions, sharing, and admin confirmations"
    ]
  }
};
