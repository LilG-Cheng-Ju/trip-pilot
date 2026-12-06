// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.12.0-beta",
  "date": "2026-12-06",
  "title": {
    "zh-TW": "深色模式登場與夜間閱讀體驗優化",
    "en": "Dark Mode, Night Maps & Reading Polish"
  },
  "changes": {
    "zh-TW": [
      "右上角選單與設定頁新增外觀切換，支援淺色、深色與跟隨系統",
      "深色模式下路線地圖與足跡圖表自動切換深海暗色主題",
      "優化行程天數列邊緣視覺與全站夜間配色，長時間瀏覽更舒適"
    ],
    "en": [
      "Switch between Light, Dark, and System appearance from the account menu or Settings",
      "Route maps and Logbook visuals automatically adapt to a calm night-blue palette",
      "Refined the day switcher edge fade and contrast across cards for comfortable night reading"
    ]
  }
};
