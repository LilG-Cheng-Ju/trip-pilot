// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.6-beta",
  "date": "2026-12-20",
  "title": {
    "zh-TW": "帳號金鑰防護與分享連結穩定性強化",
    "en": "Account Token Security & Share Reliability"
  },
  "changes": {
    "zh-TW": [
      "離開個人設定頁後自動清除一次性金鑰，並隱藏已過期的金鑰紀錄",
      "未登入開啟受保護頁面時保留原網址，登入成功後自動導回原頁面",
      "公開分享頁區分失效連結與網路異常並提供重試，避免快取舊資料"
    ],
    "en": [
      "Clears one-time API tokens when leaving Settings and hides expired access tokens",
      "Preserves your destination page across sign-in redirects so you land right back after login",
      "Distinguishes revoked share links from temporary network errors with one-tap retry and fresh responses"
    ]
  }
};
