// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.12.3-beta",
  "date": "2026-12-08",
  "title": {
    "zh-TW": "匯率防呆與帳號連線安全強化",
    "en": "Live FX Accuracy & Security Hardening"
  },
  "changes": {
    "zh-TW": [
      "查無即時匯率時改為提醒手動輸入，避免誤用過期或預設匯率記帳",
      "修改外幣金額或實付本幣時自動同步換算，確保帳目數字前後一致",
      "強化登入憑證傳送驗證與安全防護標頭，日常使用與跨裝置更安心"
    ],
    "en": [
      "Prompts for manual exchange rates when live lookup fails instead of using stale defaults",
      "Automatically keeps foreign amounts, home currency totals, and exchange rates in sync on edits",
      "Tightened authentication request checks and browser security policies across web and assistant endpoints"
    ]
  }
};
