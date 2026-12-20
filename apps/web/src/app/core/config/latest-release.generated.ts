// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.9-beta",
  "date": "2026-12-20",
  "title": {
    "zh-TW": "AI 助理工具對齊與安全防護強化",
    "en": "AI Assistant Parity & Security Hardening"
  },
  "changes": {
    "zh-TW": [
      "透過 AI 助理查詢匯率時，自動預設轉換為你設定的本國幣別",
      "支援由 AI 助理直接補充每日備選方案的摘要備註，並強化方案檢核",
      "補齊公開操作指南的 48 項工具與雲端連結清單，串接助理更一致"
    ],
    "en": [
      "Defaults AI assistant exchange-rate lookups directly to your configured home currency",
      "Lets AI assistants update day-plan summary notes while validating cloned plan targets",
      "Aligns public AI guides across all 48 assistant tools and supported cloud link hosts"
    ]
  }
};
