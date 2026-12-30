// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.11-beta",
  "date": "2026-12-30",
  "title": {
    "zh-TW": "後端安全防護與核心升級",
    "en": "Security Hardening & Core Upgrade"
  },
  "changes": {
    "zh-TW": [
      "強化帳號停權防護，停用帳號時同步撤銷既有連線授權與金鑰",
      "升級後端共用核心並強化日誌金鑰遮罩與連線安全標頭"
    ],
    "en": [
      "Automatically revokes active API tokens and AI connections whenever an account is suspended",
      "Upgrades the shared backend core with stricter security headers and automatic token redaction in logs"
    ]
  }
};
