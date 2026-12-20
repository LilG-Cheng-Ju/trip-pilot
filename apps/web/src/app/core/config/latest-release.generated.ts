// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.7-beta",
  "date": "2026-12-20",
  "title": {
    "zh-TW": "分帳幣別精準度與匯率快取穩定性優化",
    "en": "Split Currency Precision & FX Reliability"
  },
  "changes": {
    "zh-TW": [
      "統一無小數幣別的分帳與金額顯示規則，均分帳目不再出現分差",
      "新增本機匯率快取時效並區分已儲存匯率標示，變更本國幣別後自動同步",
      "改善快速記帳、旅伴結清與統計頁的錯誤提示，儲存失敗時保留表單內容"
    ],
    "en": [
      "Unifies zero-decimal currency splitting and display formatting so equal shares match to the unit",
      "Expires stale local FX rates after six hours and keeps home-currency edits accurately synced",
      "Preserves quick-add drafts on save errors and surfaces companion settlement and stats alerts clearly"
    ]
  }
};
