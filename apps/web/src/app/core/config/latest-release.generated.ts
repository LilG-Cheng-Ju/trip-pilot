// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.1-beta",
  "date": "2026-12-08",
  "title": {
    "zh-TW": "行程滑動切天與今日進度標示",
    "en": "Swipe Day Switching & Today Focus"
  },
  "changes": {
    "zh-TW": [
      "手機檢視行程時可左右滑動切換天數，並避開邊緣與拖曳誤觸",
      "當日行程自動標示進行中或下一站，初次進入即捲動至目前進度",
      "依目的地時區判斷今日日期與時間，跨時差行程也能準確對時"
    ],
    "en": [
      "Swipe left or right on mobile itineraries to switch days without accidental triggers",
      "Highlights your current or upcoming stop on today's schedule and scrolls there once on open",
      "Uses the destination timezone to detect today's date and active stop across time zones"
    ]
  }
};
