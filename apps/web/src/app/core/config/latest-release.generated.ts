// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.10.1-beta",
  "date": "2026-11-29",
  "title": {
    "zh-TW": "修復雲端花費與足跡載入問題",
    "en": "Cloud Expense & Logbook Loading Fix"
  },
  "changes": {
    "zh-TW": [
      "修復雲端服務更新後，進入花費頁與足跡頁無法載入資料的問題",
      "強化雲端資料庫結構自動同步機制，後續版本升級更穩定可靠"
    ],
    "en": [
      "Fixed a cloud server issue where Expenses and Logbook pages failed to load",
      "Automated database schema upgrades during cloud startup for smoother future releases"
    ]
  }
};
