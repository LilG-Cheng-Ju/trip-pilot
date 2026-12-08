// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.3-beta",
  "date": "2026-12-09",
  "title": {
    "zh-TW": "今日進度視覺層次與大字卡質感優化",
    "en": "Today Highlight & Showcard Visual Polish"
  },
  "changes": {
    "zh-TW": [
      "強化當日進行中行程與今天天數標示，快速瀏覽更清楚",
      "調整當地名稱大字卡留白與操作列，出示時字體更醒目",
      "統一卡片與行前摘要的當地名稱標籤樣式與導航圖示"
    ],
    "en": [
      "Refines today's active stop styling and marks today's day chip for faster scanning",
      "Improves local-name showcard spacing and action bar layout so display text stands out",
      "Unifies local-name chip geometry with consistent navigation icons across cards and brief"
    ]
  }
};
