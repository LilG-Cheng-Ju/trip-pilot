// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.1-beta",
  "date": "2026-12-27",
  "title": {
    "zh-TW": "足跡飛行里程補算與神戶機場支援",
    "en": "Flight Mileage Fix & Kobe Airport"
  },
  "changes": {
    "zh-TW": [
      "修正舊航班未存里程時統計漏計的問題，足跡總里程自動補齊",
      "新增神戶機場（UKB）代碼與航線支援，進出關西更完整"
    ],
    "en": [
      "Automatically recalculates missing flight distances so annual and lifetime mileage stays accurate",
      "Adds Kobe Airport (UKB) to airport search, flight mileage, and route maps"
    ]
  }
};
