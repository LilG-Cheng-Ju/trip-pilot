// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.5-beta",
  "date": "2026-12-28",
  "title": {
    "zh-TW": "AI 連線設定改版與外掛圖示",
    "en": "AI Setup Redesign & Connector Icons"
  },
  "changes": {
    "zh-TW": [
      "補上品牌圖示，在各 AI 平台的外掛列表可正常顯示",
      "設定頁拆分為 MCP 伺服器與存取金鑰分頁，並附各平台直達連結",
      "將已授權連線整合至 MCP 伺服器分頁，隨時可查看並移除連線"
    ],
    "en": [
      "Adds Tripilot brand icons so Gemini, ChatGPT, and Claude display the app logo",
      "Splits AI settings into MCP Server and Access Tokens tabs with direct platform setup links",
      "Moves active OAuth connections into the MCP Server tab for easier review and revocation"
    ]
  }
};
