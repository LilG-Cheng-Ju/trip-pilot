// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.8-beta",
  "date": "2026-12-29",
  "title": {
    "zh-TW": "AI 平台分頁提示與連線清單微調",
    "en": "AI Platform Tabs & Connections Polish"
  },
  "changes": {
    "zh-TW": [
      "修正平台分頁選中底線與手機版右緣滑動提示，並精簡已授權連線的圖示與日期排版"
    ],
    "en": [
      "Fixes the active platform underline, adds a mobile scroll hint, and tightens active connection rows"
    ]
  }
};
