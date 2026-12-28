// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.9-beta",
  "date": "2026-12-29",
  "title": {
    "zh-TW": "AI 授權服務模組解耦與架構精進",
    "en": "OAuth Service Decoupling & Architecture Polish"
  },
  "changes": {
    "zh-TW": [
      "將 AI 授權服務重整為獨立模組架構，維持既有連線與金鑰完整相容"
    ],
    "en": [
      "Decouples the OAuth authorization server into a self-contained module while keeping existing connections fully compatible"
    ]
  }
};
