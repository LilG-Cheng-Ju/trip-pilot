// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.12.2-beta",
  "date": "2026-12-07",
  "title": {
    "zh-TW": "視覺對比、暗色地圖與輸入體驗優化",
    "en": "Contrast, Dark Map & Dialog Polish"
  },
  "changes": {
    "zh-TW": [
      "深色模式重整不再閃白，夜間路線與住宿標記更好辨識",
      "調深淺色次要文字並強化鍵盤焦點外框，閱讀與操作更清晰",
      "修正中文輸入按 Esc 誤關視窗的問題，多層彈窗關閉更準確"
    ],
    "en": [
      "Eliminated white flash on dark reload and separated night map routes from stays",
      "Improved light-mode text contrast and keyboard focus rings across light and dark surfaces",
      "Fixed Escape closing dialogs while typing Chinese and improved stacked dialog dismissal"
    ]
  }
};
