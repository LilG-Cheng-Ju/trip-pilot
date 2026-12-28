// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Keeps the initial bundle lean by importing only the newest release entry.
// Do not edit manually.

import { ReleaseNoteEntry } from './release-notes.generated';

export const LATEST_RELEASE_NOTE: ReleaseNoteEntry = {
  "version": "0.14.3-beta",
  "date": "2026-12-28",
  "title": {
    "zh-TW": "AI 工具 OAuth 一鍵授權連線",
    "en": "One-Click OAuth Sign-In for AI Assistants"
  },
  "changes": {
    "zh-TW": [
      "支援 AI 工具透過 OAuth 直接授權連線，免手動複製金鑰",
      "新增授權確認頁，連線前可自由勾選要開放的行程與記帳權限",
      "設定頁新增已連線 AI 工具清單，隨時可查看上次使用並一鍵移除"
    ],
    "en": [
      "Connect Claude, ChatGPT, and compatible AI tools directly with one-click OAuth sign-in",
      "Adds a consent screen so you can choose which trip and expense permissions to share",
      "Manage connected AI apps in Settings with last-used timestamps and instant access revocation"
    ]
  }
};
