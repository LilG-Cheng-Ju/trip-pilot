// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.4-beta",
  "date": "2026-12-28",
  "title": {
    "zh-TW": "修正 Gemini OAuth 授權連線相容性",
    "en": "Gemini OAuth Connection Fix"
  },
  "changes": {
    "zh-TW": [
      "放寬 OAuth 授權狀態參數長度上限，修正 Gemini 等平台長參數授權失敗問題"
    ],
    "en": [
      "Expands OAuth state parameter capacity so Gemini and Google connectors authorize smoothly"
    ]
  }
};
