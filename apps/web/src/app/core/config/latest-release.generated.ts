// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.10-beta",
  "date": "2026-12-29",
  "title": {
    "zh-TW": "後端共用核心模組升級",
    "en": "Shared Core Backend Upgrade"
  },
  "changes": {
    "zh-TW": [
      "整合獨立共用安全與連線核心套件，簡化後端架構並維持既有功能完整相容"
    ],
    "en": [
      "Adopts the shared security and connectivity core library while keeping all existing features compatible"
    ]
  }
};
