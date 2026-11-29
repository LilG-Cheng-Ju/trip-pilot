// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.10.2-beta",
  "date": "2026-11-29",
  "title": {
    "zh-TW": "全站系統公告橫幅與管理後台優化",
    "en": "Site-Wide Broadcast Banner & Admin Polish"
  },
  "changes": {
    "zh-TW": [
      "管理後台可發佈全站頂部公告橫幅，支援依訊息類型設定關閉記憶",
      "重新設計管理後台版面與手機排版，查詢帳號與篩選邀請碼更順手"
    ],
    "en": [
      "Added site-wide broadcast banners in Admin Console with smart dismissal rules by severity",
      "Refined the Admin Console visual header and mobile layout for cleaner filtering"
    ]
  }
};
