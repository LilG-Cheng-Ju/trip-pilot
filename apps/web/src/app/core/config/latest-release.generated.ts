// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.13.5-beta",
  "date": "2026-12-10",
  "title": {
    "zh-TW": "飛行航線僅顯示已落地航班",
    "en": "Landed Flights Only on Travel Map"
  },
  "changes": {
    "zh-TW": [
      "旅遊統計地圖改為航班落地後才繪製航線，未出發行程不再提前顯示",
      "無時間機票改於當天結束後繪製，並自動處理紅眼跨夜與機場時區",
      "移除無航班時的國家預設連線，陸路或搭船跨國行程不再誤畫航線"
    ],
    "en": [
      "Shows flight arcs on the travel map only after each flight has landed",
      "Handles red-eye flights by airport timezone and plots untimed flights after day's end",
      "Removes country fallback arcs so overland and ferry trips never draw flight lines"
    ]
  }
};
