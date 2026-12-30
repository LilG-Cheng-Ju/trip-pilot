// Auto-generated from root releases.json via `node scripts/sync-releases.mjs`.
// Do not edit manually.

export interface LocalizedText {
  readonly 'zh-TW': string;
  readonly en: string;
}

export interface LocalizedChanges {
  readonly 'zh-TW': readonly string[];
  readonly en: readonly string[];
}

export interface ReleaseNoteEntry {
  readonly version: string;
  readonly date: string;
  readonly title: LocalizedText;
  readonly changes: LocalizedChanges;
}

export const RELEASE_NOTES: readonly ReleaseNoteEntry[] = [
  {
    "version": "0.14.11-beta",
    "date": "2026-12-30",
    "title": {
      "zh-TW": "後端安全防護與核心升級",
      "en": "Security Hardening & Core Upgrade"
    },
    "changes": {
      "zh-TW": [
        "強化帳號停權防護，停用帳號時同步撤銷既有連線授權與金鑰",
        "升級後端共用核心並強化日誌金鑰遮罩與連線安全標頭"
      ],
      "en": [
        "Automatically revokes active API tokens and AI connections whenever an account is suspended",
        "Upgrades the shared backend core with stricter security headers and automatic token redaction in logs"
      ]
    }
  },
  {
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
  },
  {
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
  },
  {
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
  },
  {
    "version": "0.14.7-beta",
    "date": "2026-12-28",
    "title": {
      "zh-TW": "AI 連線設定手機版排版優化",
      "en": "Mobile AI Setup Layout Polish"
    },
    "changes": {
      "zh-TW": [
        "調整設定頁平台分頁列為單行滑動樣式，並修正手機版網址與授權清單換行"
      ],
      "en": [
        "Refines the AI platform switcher to a single-row underline bar and cleans up mobile line wrapping"
      ]
    }
  },
  {
    "version": "0.14.6-beta",
    "date": "2026-12-28",
    "title": {
      "zh-TW": "已授權連線清單視覺精簡",
      "en": "Cleaner Active Connections List"
    },
    "changes": {
      "zh-TW": [
        "已授權連線清單補上各 AI 平台圖示，並精簡權限顯示為單行摘要"
      ],
      "en": [
        "Adds platform brand icons and concise single-line permission summaries to Active Connections"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.14.4-beta",
    "date": "2026-12-28",
    "title": {
      "zh-TW": "修正 Gemini OAuth 授權連線相容性",
      "en": "Gemini OAuth Connection Fix"
    },
    "changes": {
      "zh-TW": [
        "放寬 OAuth 授權狀態參數長度上限，修正 Gemini 等平台長參數授權失敗問題"
      ],
      "en": [
        "Expands OAuth state parameter capacity so Gemini and Google connectors authorize smoothly"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.14.2-beta",
    "date": "2026-12-27",
    "title": {
      "zh-TW": "介面標題文案精簡優化",
      "en": "Cleaner Traditional Chinese UI Copy"
    },
    "changes": {
      "zh-TW": [
        "精簡足跡與花費頁的區塊標題，移除多餘的報表感用詞",
        "統一行程操作、分享視窗與後台確認對話框的標題語氣"
      ],
      "en": [
        "Tightens Traditional Chinese section headings across Logbook and Expenses for natural readability",
        "Aligns dialog titles across itinerary actions, sharing, and admin confirmations"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.14.0-beta",
    "date": "2026-12-21",
    "title": {
      "zh-TW": "本地快取秒開與連線狀態分級",
      "en": "Instant Offline Opening & Smart Sync"
    },
    "changes": {
      "zh-TW": [
        "開啟 App 立即顯示本機行程與花費，冷啟動與弱網免等待",
        "背景同步滿四秒才輕量提醒，僅送出變更時顯示喚醒畫面",
        "區分離線與無法連線伺服器，回前景或點重試後自動恢復"
      ],
      "en": [
        "Opens saved trips, itineraries, and expenses immediately without waiting on cold server starts",
        "Keeps background refreshes quiet for four seconds, locking the screen only during slow saves",
        "Distinguishes device offline from unreachable servers, unlocking edits automatically on retry or app return"
      ]
    }
  },
  {
    "version": "0.13.9-beta",
    "date": "2026-12-20",
    "title": {
      "zh-TW": "AI 助理工具對齊與安全防護強化",
      "en": "AI Assistant Parity & Security Hardening"
    },
    "changes": {
      "zh-TW": [
        "透過 AI 助理查詢匯率時，自動預設轉換為你設定的本國幣別",
        "支援由 AI 助理直接補充每日備選方案的摘要備註，並強化方案檢核",
        "補齊公開操作指南的 48 項工具與雲端連結清單，串接助理更一致"
      ],
      "en": [
        "Defaults AI assistant exchange-rate lookups directly to your configured home currency",
        "Lets AI assistants update day-plan summary notes while validating cloned plan targets",
        "Aligns public AI guides across all 48 assistant tools and supported cloud link hosts"
      ]
    }
  },
  {
    "version": "0.13.8-beta",
    "date": "2026-12-20",
    "title": {
      "zh-TW": "行程細節同步與行前清單提醒強化",
      "en": "Itinerary Sync & Prep Alert Polish"
    },
    "changes": {
      "zh-TW": [
        "編輯行程時完整保留進階欄位，修改航班代碼後自動重新定位機場座標",
        "切換住宿方案或刪除天數後自動更新跨日路線，地圖連線保持即時同步",
        "行前清單為空時仍顯示飯店免費取消期限提醒，編輯衝突時保留原輸入"
      ],
      "en": [
        "Preserves extra itinerary fields on edits and refreshes airport pins when flight codes change",
        "Refreshes multi-day map routes automatically after switching hotel plans or deleting itinerary days",
        "Shows hotel cancellation deadlines on empty prep checklists and keeps inline edits on conflicts"
      ]
    }
  },
  {
    "version": "0.13.7-beta",
    "date": "2026-12-20",
    "title": {
      "zh-TW": "分帳幣別精準度與匯率快取穩定性優化",
      "en": "Split Currency Precision & FX Reliability"
    },
    "changes": {
      "zh-TW": [
        "統一無小數幣別的分帳與金額顯示規則，均分帳目不再出現分差",
        "新增本機匯率快取時效並區分已儲存匯率標示，變更本國幣別後自動同步",
        "改善快速記帳、旅伴結清與統計頁的錯誤提示，儲存失敗時保留表單內容"
      ],
      "en": [
        "Unifies zero-decimal currency splitting and display formatting so equal shares match to the unit",
        "Expires stale local FX rates after six hours and keeps home-currency edits accurately synced",
        "Preserves quick-add drafts on save errors and surfaces companion settlement and stats alerts clearly"
      ]
    }
  },
  {
    "version": "0.13.6-beta",
    "date": "2026-12-20",
    "title": {
      "zh-TW": "帳號金鑰防護與分享連結穩定性強化",
      "en": "Account Token Security & Share Reliability"
    },
    "changes": {
      "zh-TW": [
        "離開個人設定頁後自動清除一次性金鑰，並隱藏已過期的金鑰紀錄",
        "未登入開啟受保護頁面時保留原網址，登入成功後自動導回原頁面",
        "公開分享頁區分失效連結與網路異常並提供重試，避免快取舊資料"
      ],
      "en": [
        "Clears one-time API tokens when leaving Settings and hides expired access tokens",
        "Preserves your destination page across sign-in redirects so you land right back after login",
        "Distinguishes revoked share links from temporary network errors with one-tap retry and fresh responses"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.13.4-beta",
    "date": "2026-12-09",
    "title": {
      "zh-TW": "分享行程一鍵複製與備註連結優化",
      "en": "One-Click Shared Trip Copy & Note Links"
    },
    "changes": {
      "zh-TW": [
        "公開分享頁支援一鍵複製行程到自己的帳號，自動沿用隱私設定",
        "分享設定彈窗新增隱私標籤與預覽按鈕，管理既有連結更清楚",
        "行程備註內的網址可直接點擊開啟，手機窄螢幕也不再超出卡片"
      ],
      "en": [
        "Copy shared itineraries into your own account in one tap while respecting share privacy settings",
        "Refreshes the share modal with privacy badges and preview links for easier link management",
        "Makes URLs inside itinerary notes clickable and wraps long strings cleanly on narrow mobile screens"
      ]
    }
  },
  {
    "version": "0.13.3-beta",
    "date": "2026-12-09",
    "title": {
      "zh-TW": "今日進度視覺層次與大字卡質感優化",
      "en": "Today Highlight & Showcard Visual Polish"
    },
    "changes": {
      "zh-TW": [
        "強化當日進行中行程與今天天數標示，快速瀏覽更清楚",
        "調整當地名稱大字卡留白與操作列，出示時字體更醒目",
        "統一卡片與行前摘要的當地名稱標籤樣式與導航圖示"
      ],
      "en": [
        "Refines today's active stop styling and marks today's day chip for faster scanning",
        "Improves local-name showcard spacing and action bar layout so display text stands out",
        "Unifies local-name chip geometry with consistent navigation icons across cards and brief"
      ]
    }
  },
  {
    "version": "0.13.2-beta",
    "date": "2026-12-09",
    "title": {
      "zh-TW": "導航判定、大字卡與記帳輸入修正",
      "en": "Navigation, Showcard & Input Fixes"
    },
    "changes": {
      "zh-TW": [
        "修正九州行程誤判韓國導航，並改善桌機與手機開啟體驗",
        "手機地圖預覽卡新增當地名稱按鈕，可直接開啟大字卡",
        "補齊記帳與分帳欄位數字鍵盤，並加強滑動切天防誤觸"
      ],
      "en": [
        "Fixes Japan Kyushu Naver Map false positives and improves desktop and mobile link handling",
        "Adds local-name showcard access directly from the mobile map preview card",
        "Brings numeric keypads to all expense fields and reduces accidental day-swipe switches"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.13.0-beta",
    "date": "2026-12-08",
    "title": {
      "zh-TW": "韓國導航地圖與當地名稱大字卡",
      "en": "Korea Naver Map & Local Name Card"
    },
    "changes": {
      "zh-TW": [
        "韓國行程可一鍵改用 Naver Map 導航，也能在設定頁自由切換",
        "點擊當地名稱可展開高對比大字卡，方便搭車或報到時直接出示",
        "手機記帳輸入金額與匯率時直接跳出數字鍵盤，填寫花費更省時"
      ],
      "en": [
        "Korea stops now open directly in Naver Map, with a toggle in profile settings",
        "Tap any local place name to open a high-contrast card for drivers or staff",
        "Mobile expense amount and exchange rate fields now open the numeric keypad directly"
      ]
    }
  },
  {
    "version": "0.12.4-beta",
    "date": "2026-12-08",
    "title": {
      "zh-TW": "編輯防呆、地圖縮放與操作穩定優化",
      "en": "Unsaved Edit Guard & Map Zoom Polish"
    },
    "changes": {
      "zh-TW": [
        "旅程、行程、方案與記帳彈窗皆補齊未存檔確認，按取消也不怕資料遺失",
        "在同一天內切換備選景點時保留地圖縮放比例，不再自動拉遠打斷檢視",
        "金額格式改依介面語系顯示，並改善快速連續操作與錯誤提示體驗"
      ],
      "en": [
        "Added confirmation dialogs before discarding unsaved edits across trip, itinerary, and expense forms",
        "Preserves your current map zoom when switching alternative stops within the same day plan",
        "Aligned currency formatting with your chosen language and made rapid edits and errors clearer"
      ]
    }
  },
  {
    "version": "0.12.3-beta",
    "date": "2026-12-08",
    "title": {
      "zh-TW": "匯率防呆與帳號連線安全強化",
      "en": "Live FX Accuracy & Security Hardening"
    },
    "changes": {
      "zh-TW": [
        "查無即時匯率時改為提醒手動輸入，避免誤用過期或預設匯率記帳",
        "修改外幣金額或實付本幣時自動同步換算，確保帳目數字前後一致",
        "強化登入憑證傳送驗證與安全防護標頭，日常使用與跨裝置更安心"
      ],
      "en": [
        "Prompts for manual exchange rates when live lookup fails instead of using stale defaults",
        "Automatically keeps foreign amounts, home currency totals, and exchange rates in sync on edits",
        "Tightened authentication request checks and browser security policies across web and assistant endpoints"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.12.1-beta",
    "date": "2026-12-07",
    "title": {
      "zh-TW": "編輯保護、載入體驗與系統穩定強化",
      "en": "Unsaved Edit Guard, Loading & Stability Polish"
    },
    "changes": {
      "zh-TW": [
        "編輯清單時誤點視窗外會先跳出提醒，避免未儲存內容遺失",
        "行程、摘要與公開分享頁改用骨架載入畫面，深色地圖縮放鈕更清晰",
        "強化登入離線載入與多操作同步穩定性，頁面回應更可靠"
      ],
      "en": [
        "Prompts before closing an unsaved editor so accidental taps never discard your draft",
        "Added layout placeholders while loading pages and refined dark mode map zoom controls",
        "Improved offline sign-in resilience and rapid edit syncing for steadier day-to-day use"
      ]
    }
  },
  {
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
  },
  {
    "version": "0.11.1-beta",
    "date": "2026-12-06",
    "title": {
      "zh-TW": "介面操作細節與無障礙體驗優化",
      "en": "Accessibility, Keyboard & Mobile Input Polish"
    },
    "changes": {
      "zh-TW": [
        "修正中文選字按 Enter 誤送出的問題，手機輸入不再自動放大畫面",
        "補齊視窗與選單的鍵盤方向鍵操作，焦點位置不被頂部列遮擋",
        "旅程、花費與足跡頁改用版面預覽載入畫面，離線提示更清楚"
      ],
      "en": [
        "Fixed premature Enter submission while typing Chinese and prevented mobile input zoom",
        "Added full keyboard navigation across dialogs, menus, and tabs with clear focus rings",
        "Added layout preview placeholders while loading pages and clearer offline status hints"
      ]
    }
  },
  {
    "version": "0.11.0-beta",
    "date": "2026-12-05",
    "title": {
      "zh-TW": "行前待辦與行李打包清單",
      "en": "Pre-Trip Checklists & Reusable Saved Lists"
    },
    "changes": {
      "zh-TW": [
        "行前摘要新增準備清單，集中管理待辦事項與打包物品",
        "可建立常用清單或套用內建範本，也能從其他旅程直接匯入",
        "支援設定截止日與住宿取消提醒，AI 助理也可協助管理清單"
      ],
      "en": [
        "Added a Pre-Trip Checklist in Brief to track tasks and packing items",
        "Save reusable personal lists, apply built-in templates, or copy items from other trips",
        "Track due dates and hotel cancellation reminders, with full AI assistant support"
      ]
    }
  },
  {
    "version": "0.10.2-beta",
    "date": "2026-11-29",
    "title": {
      "zh-TW": "全站系統公告橫幅與管理後台優化",
      "en": "Site-Wide Broadcast Banner & Admin Polish"
    },
    "changes": {
      "zh-TW": [
        "管理後台可發佈全站頂部公告橫幅，支援依訊息類型設定關閉記憶",
        "重新設計管理後台版面與手機排版，查詢帳號與篩選邀請碼更順手"
      ],
      "en": [
        "Added site-wide broadcast banners in Admin Console with smart dismissal rules by severity",
        "Refined the Admin Console visual header and mobile layout for cleaner filtering"
      ]
    }
  },
  {
    "version": "0.10.1-beta",
    "date": "2026-11-29",
    "title": {
      "zh-TW": "修復雲端花費與足跡載入問題",
      "en": "Cloud Expense & Logbook Loading Fix"
    },
    "changes": {
      "zh-TW": [
        "修復雲端服務更新後，進入花費頁與足跡頁無法載入資料的問題",
        "強化雲端資料庫結構自動同步機制，後續版本升級更穩定可靠"
      ],
      "en": [
        "Fixed a cloud server issue where Expenses and Logbook pages failed to load",
        "Automated database schema upgrades during cloud startup for smoother future releases"
      ]
    }
  },
  {
    "version": "0.10.0-beta",
    "date": "2026-11-29",
    "title": {
      "zh-TW": "旅伴分帳來啦！多人記帳結算一次搞定",
      "en": "Group Expense Splitting Is Finally Here!"
    },
    "changes": {
      "zh-TW": [
        "支援加入同行旅伴，可記錄誰先代墊並切換平均分配或自訂分攤",
        "明細頁新增旅伴累積與最少轉帳結算建議，支援標記已付與複製結算單",
        "足跡頁統計僅計算屬於自己的實際分攤，代墊款項不再灌水個人總花費"
      ],
      "en": [
        "Add trip companions to track who paid and split bills equally or by custom amounts",
        "View per-companion spending bars, minimum-transfer settlement suggestions, and one-tap summary copy",
        "Count only your personal share in Logbook stats so group advances never inflate totals"
      ]
    }
  },
  {
    "version": "0.9.19-beta",
    "date": "2026-11-29",
    "title": {
      "zh-TW": "真實航線地圖、介面減噪與登入預覽",
      "en": "Real Flight Map & Visual Polish"
    },
    "changes": {
      "zh-TW": [
        "足跡頁升級為雙欄寬幅版面，依真實航班繪製單一世界地圖航線",
        "登入頁新增多國行程預覽卡，每次開啟皆隨機輪播不同目的地",
        "統一全站按鈕與標籤圓角並減少邊框雜訊，切換分頁版面更穩定"
      ],
      "en": [
        "Redesigned the Logbook hero with a real-flight single-Earth map beside distance stats",
        "Added randomized multi-country itinerary previews to the login screen across six destinations",
        "Unified control corners, reduced nested card borders, and aligned brief and expense spacing"
      ]
    }
  },
  {
    "version": "0.9.18-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "介面視覺與字型載入優化",
      "en": "Visual Polish & Faster Font Loads"
    },
    "changes": {
      "zh-TW": [
        "更新登入頁航圖視覺與品牌文案，新手空狀態改為精簡引導",
        "足跡主視覺航線改依真實飛行與旅程資料呈現，並統一卡片標籤樣式",
        "精簡中文字型下載並縮小首屏檔案，行動漫遊開啟更省流量"
      ],
      "en": [
        "Refined the login artwork, brand copy, and empty-state onboarding across the app",
        "Updated the Logbook route graphic to reflect real travel records and unified card chips",
        "Reduced font downloads and initial bundle size for quicker loading on mobile roaming"
      ]
    }
  },
  {
    "version": "0.9.17-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "快速新增行程與選單體驗優化",
      "en": "Faster Item Entry & Menu Polish"
    },
    "changes": {
      "zh-TW": [
        "點新增項目可直接選擇類別開啟表單，並支援儲存後連續新增下一筆",
        "貼上 Google Maps 連結會自動解析定位，不用再多點一次解析",
        "行動版滑動頁面時會自動收起已展開的浮動選單，瀏覽行程更俐落"
      ],
      "en": [
        "Added a category dropdown to Add Item and Save & Add Another for rapid planning",
        "Auto-resolved pasted Google Maps links into map pins without clicking a separate button",
        "Dismissed open action menus automatically when scrolling so mobile browsing stays unobstructed"
      ]
    }
  },
  {
    "version": "0.9.16-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "支援跨天與跨方案移動行程項目",
      "en": "Move Stops Across Days & Plans"
    },
    "changes": {
      "zh-TW": [
        "行程卡片選單新增「移至其他天」，可一鍵將景點、餐廳或交通搬到不同日期或備案",
        "搬移項目時自動依時間排序、重算路線，並同步更新關聯花費所屬天數",
        "AI 助理同步支援跨天搬移行程指令，對話調整旅程天數更省力"
      ],
      "en": [
        "Added a Move to another day action on itinerary cards to relocate stops across days or plans",
        "Automatically re-sorted moved stops by time, updated routes, and synced linked expense days",
        "Enabled AI assistants to move itinerary stops across dates directly through conversation"
      ]
    }
  },
  {
    "version": "0.9.15-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "介面元件一致性與系統架構精進",
      "en": "Form Consistency & Architecture Polish"
    },
    "changes": {
      "zh-TW": [
        "統一全站下拉選單與色彩系統設定，各頁面表單操作與視覺表現更一致",
        "重整行程管理與 AI 助理後端模組結構，提升系統維護性與長期穩定度"
      ],
      "en": [
        "Unified dropdown controls and theme colors for more consistent forms across every page",
        "Reorganized itinerary and AI assistant backend modules to improve long-term maintainability and stability"
      ]
    }
  },
  {
    "version": "0.9.14-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "離線瀏覽強化與載入體驗優化",
      "en": "Offline Access & Faster Page Loads"
    },
    "changes": {
      "zh-TW": [
        "修正斷網重開網頁時被導向登入頁的問題，離線也能直接檢視已快取行程",
        "大幅縮減網頁首屏檔案大小，開啟應用程式反應更迅速",
        "地圖載入時顯示進度提示與離線錯誤恢復按鈕，慢網速操作更安心"
      ],
      "en": [
        "Kept signed-in sessions available offline so cached trips open without returning to login",
        "Trimmed initial page size for noticeably faster startup across mobile and desktop",
        "Added loading and recovery states when opening maps on slow or offline connections"
      ]
    }
  },
  {
    "version": "0.9.13-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "手機地圖按需載入與快取優化",
      "en": "On-Demand Mobile Maps & Caching"
    },
    "changes": {
      "zh-TW": [
        "手機進入行程頁與公開分享頁不再預載地圖，點開地圖才即時下載",
        "手機地圖開啟過後保留畫面狀態，同趟行程再次開啟免重載秒顯示"
      ],
      "en": [
        "Deferred map downloads on mobile itinerary and share pages until you open the map",
        "Kept the mobile map cached per trip so reopening it is instant without reloading"
      ]
    }
  },
  {
    "version": "0.9.12-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "載入速度與系統優化",
      "en": "Faster Loads & System Polish"
    },
    "changes": {
      "zh-TW": [
        "大幅縮減網頁初次載入體積，開啟與切換頁面更輕快",
        "補齊行程頁自動化測試並清理底層警告，提升系統穩定度"
      ],
      "en": [
        "Trimmed initial web bundle size by over 40% for faster page loads",
        "Added itinerary page automated tests and resolved internal framework warnings"
      ]
    }
  },
  {
    "version": "0.9.11-beta",
    "date": "2026-11-28",
    "title": {
      "zh-TW": "行程操作列、足跡清單與設定體驗優化",
      "en": "Itinerary Actions, Logbook & Settings Polish"
    },
    "changes": {
      "zh-TW": [
        "行程頁整合新增方案與新增項目按鈕，切換預覽方案改為行內設為採用",
        "重整足跡期間旅程清單，手機完整顯示長標題與國名並對齊電腦版欄位",
        "設定頁旅遊偏好改為選完自動儲存，同步精簡手機版字級、分頁與按鈕比例"
      ],
      "en": [
        "Unified itinerary Add Plan and Add Item actions and moved plan activation inline",
        "Redesigned Logbook period trips with full mobile titles and an aligned desktop ledger",
        "Enabled instant auto-save for Settings preferences and tightened mobile tabs, typography, and buttons"
      ]
    }
  },
  {
    "version": "0.9.10-beta",
    "date": "2026-11-27",
    "title": {
      "zh-TW": "後端冷啟動喚醒畫面與趣味提示",
      "en": "Server Wake Screen & Travel Tips"
    },
    "changes": {
      "zh-TW": [
        "後端冷啟動期間自動鎖定操作並顯示航線進度，快速回應時不干擾",
        "喚醒等待時隨機輪播中英文功能小撇步與作者冷笑話，支援手動切換",
        "等待期間仍可透過右上角頭像切換語言、查閱更新日誌或登出"
      ],
      "en": [
        "Locked actions behind an aviation wake overlay during slow cold starts while skipping fast responses",
        "Added rotating bilingual travel tips and dev jokes with manual skip while waiting",
        "Kept the account menu available to switch languages, read release notes, or sign out"
      ]
    }
  },
  {
    "version": "0.9.9-beta",
    "date": "2026-11-27",
    "title": {
      "zh-TW": "卡片底部降噪、導覽與表單文案精簡",
      "en": "Cleaner Card Footers & Form Copy"
    },
    "changes": {
      "zh-TW": [
        "將行程卡底部的車次、座位與確認碼改為純文字顯示，僅保留附件與記帳標籤",
        "移除桌面版旅程分頁籤的裝飾圖示，讓版面焦點回歸文字",
        "精簡各處表單提示與選填標註，去除多餘的括號說明"
      ],
      "en": [
        "Rendered transit, seat, and booking codes as plain footer text while keeping interactive chips",
        "Removed decorative icons from desktop trip tabs for a calmer header",
        "Simplified form labels and placeholders by removing redundant parenthetical hints"
      ]
    }
  },
  {
    "version": "0.9.8-beta",
    "date": "2026-11-27",
    "title": {
      "zh-TW": "ChatGPT 助理串接與行程章節調整",
      "en": "ChatGPT Integration & Day Header Polish"
    },
    "changes": {
      "zh-TW": [
        "支援串接 ChatGPT 專屬助理，可直接讀寫行程與記帳",
        "重整設定頁 AI 串接指引，分流桌面工具與 ChatGPT 設定步驟",
        "行程天數標題補上星期顯示，未填當日主題時自動收合"
      ],
      "en": [
        "Added ChatGPT Custom GPT support for reading and updating trips and expenses",
        "Reorganized AI setup in Settings into separate MCP and ChatGPT guides",
        "Added weekdays to day headers and collapsed empty day themes"
      ]
    }
  },
  {
    "version": "0.9.7-beta",
    "date": "2026-11-27",
    "title": {
      "zh-TW": "手機底部導覽、花費分頁與行程預設優化",
      "en": "Mobile Bottom Nav & Expenses Tabs"
    },
    "changes": {
      "zh-TW": [
        "手機版旅程內改用底部導覽切換頁面，向下捲動時自動收合頂部標題",
        "手機版花費頁新增快速記帳與明細分頁，並改善明細卡片排版",
        "進行中旅程自動定位至今日天數，並調整新增景點與卡片編號顯示"
      ],
      "en": [
        "Added in-trip mobile bottom navigation and auto-hid the header on scroll",
        "Split mobile Expenses into Quick Add and Ledger tabs with cleaner category badges",
        "Opened active trips directly on today's day and streamlined item cards"
      ]
    }
  },
  {
    "version": "0.9.6-beta",
    "date": "2026-11-26",
    "title": {
      "zh-TW": "行程欄位驗證、AI 連線整併與金額格式",
      "en": "Detail Validation, Remote AI & Number Formatting"
    },
    "changes": {
      "zh-TW": [
        "補齊航班、住宿時間與轉乘耗時等明細欄位的格式驗證",
        "統一 AI 助理連線至遠端端點，並補齊旅程、排序、分享與花費編修工具",
        "花費金額全面套用千分位與幣別小數格式"
      ],
      "en": [
        "Added format validation for flight, hotel check-in/out, and transit details",
        "Unified AI integration on the remote endpoint with full trip and expense editing",
        "Formatted expense totals and rows with thousand separators and currency decimals"
      ]
    }
  },
  {
    "version": "0.9.5-beta",
    "date": "2026-11-26",
    "title": {
      "zh-TW": "離線唯讀防呆、地圖下拉關閉與鍵盤操作",
      "en": "Offline Guards, Map Swipe & Keyboard Support"
    },
    "changes": {
      "zh-TW": [
        "離線或檢視快取時自動停用編輯與記帳按鈕，保留導航與檢視功能",
        "手機地圖抽屜支援下滑關閉，無座標天數自動隱藏地圖按鈕",
        "補齊國家選擇器與行程卡片的鍵盤操作，並改善新旅程預設國別"
      ],
      "en": [
        "Disabled editing controls while offline while keeping navigation and viewing active",
        "Added swipe-to-close on the mobile map sheet and hid empty-day map buttons",
        "Added keyboard navigation for country pickers and cards with smarter country defaults"
      ]
    }
  },
  {
    "version": "0.9.4-beta",
    "date": "2026-11-26",
    "title": {
      "zh-TW": "足跡頁面改版、方案分頁籤與表單統整",
      "en": "Travel Logbook, Plan Tabs & Form Styling"
    },
    "changes": {
      "zh-TW": [
        "將儀表板改版為「足跡」，整合飛行與陸路總里程及歷年統計",
        "將每日多方案切換改為底線分頁籤，精簡時段候選按鈕樣式",
        "統一全站輸入框高度、底色與主要按鈕外觀"
      ],
      "en": [
        "Redesigned Dashboard into Travel Logbook with combined air and ground distance stats",
        "Switched Plan A/B controls to underline tabs and simplified slot-choice buttons",
        "Standardized input heights, surfaces, and primary button styles across pages"
      ]
    }
  },
  {
    "version": "0.9.3-beta",
    "date": "2026-11-26",
    "title": {
      "zh-TW": "全站表單下拉選單、日期選擇器與自動發布機制更新",
      "en": "Unified Form Dropdowns, Calendar Date Pickers & Release Retries"
    },
    "changes": {
      "zh-TW": [
        "將旅程管理、行程表單、花費記帳與個人設定的所有下拉選單統一改為一致的懸浮選單元件",
        "旅程開始與結束日期及花費日期欄位支援直接輸入 YYYY-MM-DD 與點擊開啟月曆點選",
        "為 GitHub Release 自動發布流程加入失敗重試與手動重跑支援"
      ],
      "en": [
        "Unified all remaining dropdown menus across Trips, Itinerary, Expenses, Quick Expense, and Profile",
        "Upgraded trip and expense date fields to support both manual YYYY-MM-DD entry and interactive calendar selection",
        "Added automatic retries and manual workflow dispatch support to GitHub Release publishing"
      ]
    }
  },
  {
    "version": "0.9.2-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "行程時間輸入升級、下拉選單與按鈕修正",
      "en": "Time Input Picker, Dropdown Styling & Onboarding Button Fix"
    },
    "changes": {
      "zh-TW": [
        "行程項目表單的開始與結束時間支援直接鍵盤輸入 24 小時制時間，也可點擊開啟時間選項清單點選",
        "統一管理後台與各頁面表單下拉選單的外觀樣式與焦點框",
        "移除新手引導「前往設定」按鈕多餘的連結底線"
      ],
      "en": [
        "Upgraded itinerary item start and end time inputs to support both manual 24-hour typing and preset slot selection",
        "Unified dropdown menu borders, chevrons, and focus states across Admin Console and app forms",
        "Removed the unintended link underline on the empty-state Settings button"
      ]
    }
  },
  {
    "version": "0.9.1-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "邀請連結自動開通、新手引導與轉乘卡片修正",
      "en": "Direct Invite Links, Empty-State Guide & Transit Card Fix"
    },
    "changes": {
      "zh-TW": [
        "管理後台的邀請碼新增「複製連結」，朋友點擊連結登入後會自動帶入並兌換邀請碼，免手動輸入",
        "新帳號首次進入空的旅程總覽時，顯示三步驟快速上手引導與建立旅程按鈕",
        "移除在地轉乘卡片重複的排序箭頭，避免壓縮標題空間",
        "修正正式環境因嚴格 CSP 阻擋內嵌樣式切換腳本導致全站樣式未套用的問題"
      ],
      "en": [
        "Added a Copy Link button for invite codes in Admin Console so friends auto-redeem after sign-in",
        "Added a 3-step onboarding card on the empty Trips overview for new accounts",
        "Removed duplicate inline reorder arrows from local transit pills so titles no longer get compressed",
        "Fixed production stylesheet loading blocked by strict CSP inline-script enforcement"
      ]
    }
  },
  {
    "version": "0.9.0-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "親友邀請制、邀請碼兌換與管理後台",
      "en": "Invite-Only Access, Invite Codes & Admin Console"
    },
    "changes": {
      "zh-TW": [
        "改為親友邀請制：未經開通的帳號登入後會導向邀請碼兌換頁，輸入邀請碼即可啟用功能",
        "新增角色分級（OWNER / ADMIN / FRIEND / USER）與停權機制，停權後同步阻擋網頁與 API Token",
        "新增管理後台，支援帳號權限管理、撤銷金鑰與批次產生邀請碼"
      ],
      "en": [
        "Added invite-only onboarding: unapproved accounts are routed to an invite-code redemption page before accessing trips",
        "Added 4-tier account roles (OWNER / ADMIN / FRIEND / USER) and account suspension blocking both web sessions and API tokens",
        "Added an Admin Console in the account menu for user role management, token revocation, account deletion, and batch invite codes"
      ]
    }
  },
  {
    "version": "0.8.4-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "站內更新紀錄與版本同步",
      "en": "In-App Changelog & Version Sync"
    },
    "changes": {
      "zh-TW": [
        "點擊頭像選單底部的版本號即可查看各版本更新紀錄",
        "有新版本時會在頭像與版本號旁顯示未讀小點，點開後清除",
        "站內更新紀錄與 GitHub CHANGELOG.md 改由同一份來源自動產生"
      ],
      "en": [
        "Click the version badge in the account menu to view release history",
        "Show an unread dot on the avatar and version badge for new versions, cleared on open",
        "Generate the in-app changelog and GitHub CHANGELOG.md from one source file"
      ]
    }
  },
  {
    "version": "0.8.3-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "AI 助手工具統一與自動帶入匯率",
      "en": "Unified AI Tools & Auto-FX Expenses"
    },
    "changes": {
      "zh-TW": [
        "AI 助手記帳若未指定匯率，會自動帶入即時匯率換算",
        "統一本機與遠端 AI 助手的工具參數與行為"
      ],
      "en": [
        "Auto-fill live exchange rates when logging expenses without an explicit rate",
        "Aligned tool parameters and behavior across local and remote AI assistants"
      ]
    }
  },
  {
    "version": "0.8.2-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "存取防護與手機地圖資源最佳化",
      "en": "Access Guards & Mobile Map Optimization"
    },
    "changes": {
      "zh-TW": [
        "加入 API 呼叫頻率限制、外部連結檢查與登入存取控管",
        "手機版切換清單與地圖時只保留單一地圖實例，降低記憶體佔用"
      ],
      "en": [
        "Added rate limiting, external link checks, and login access controls",
        "Mounted a single map instance on mobile to reduce memory usage when switching views"
      ]
    }
  },
  {
    "version": "0.8.1-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "跨日住宿路線更新與計算效率改善",
      "en": "Multi-Day Stay Routing & FX Performance"
    },
    "changes": {
      "zh-TW": [
        "調整跨日續住飯店或景點後，自動更新後續天數的路線與距離",
        "改善多幣別花費換算速度與資料寫入穩定度"
      ],
      "en": [
        "Recalculate downstream day routes automatically when multi-night stays or stops change",
        "Improved multi-currency expense conversion speed and write reliability"
      ]
    }
  },
  {
    "version": "0.8.0-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "行程頁、行前總覽與登入頁版面調整",
      "en": "Itinerary, Trip Brief & Login Layout Update"
    },
    "changes": {
      "zh-TW": [
        "調整每日行程章節、行前總覽（Trip Brief）與儀表板卡片排版",
        "儀表板數據加入數字遞增動畫，登入頁改為地圖背景樣式"
      ],
      "en": [
        "Updated layout for daily itinerary chapters, Trip Brief, and dashboard cards",
        "Added count-up numbers on the dashboard and a map-styled login screen"
      ]
    }
  },
  {
    "version": "0.7.3-beta",
    "date": "2026-11-25",
    "title": {
      "zh-TW": "自訂 Logo、時間排序與編輯流程補齊",
      "en": "Custom Logo, Time Sorting & Complete Editing"
    },
    "changes": {
      "zh-TW": [
        "換上 Tripilot 自訂 Logo、瀏覽器圖示與手機主畫面圖示",
        "新增依時間自動排序、拖曳調整順序、卡片與地圖連動，以及機場搜尋",
        "補齊旅程與花費的編輯／刪除確認視窗，並統一幣別選項"
      ],
      "en": [
        "Added custom Tripilot logo, favicon, and mobile home-screen icons",
        "Added chronological insert, drag-and-drop reordering, map sync, and airport search",
        "Completed trip and expense edit/delete confirmations and unified currency options"
      ]
    }
  },
  {
    "version": "0.6.7-beta",
    "date": "2026-11-24",
    "title": {
      "zh-TW": "離線快取、曲線路線與公開分享頁調整",
      "en": "Offline Cache, Curved Routes & Share View"
    },
    "changes": {
      "zh-TW": [
        "支援加入手機主畫面（PWA）與離線快取，無網路時可查閱已載入行程",
        "地圖預設顯示曲線路線並可切換行車路線，涵蓋機場接送與續住飯店",
        "精簡公開分享頁上方導覽與手機天數切換版面"
      ],
      "en": [
        "Added PWA install and offline caching to view loaded trips without signal",
        "Defaulted to curved route lines with a driving-route toggle covering airports and stays",
        "Compacted the public share header and mobile day-switching layout"
      ]
    }
  },
  {
    "version": "0.5.3-beta",
    "date": "2026-11-24",
    "title": {
      "zh-TW": "中文地標地圖與 Plan A/B 備案管理",
      "en": "CJK Map Labels & Plan A/B Management"
    },
    "changes": {
      "zh-TW": [
        "更換為支援中文地標顯示的地圖樣式",
        "補強每日 Plan A / Plan B 備案建立、複製、更名與切換，並改善手機地圖載入速度"
      ],
      "en": [
        "Switched map tiles to display localized CJK place labels",
        "Expanded Plan A/B creation, cloning, renaming, and switching, and improved mobile map load time"
      ]
    }
  },
  {
    "version": "0.4.3-beta",
    "date": "2026-11-24",
    "title": {
      "zh-TW": "AI 助手連線設定與手機地圖預覽卡",
      "en": "AI Connect Settings & Mobile Map Preview"
    },
    "changes": {
      "zh-TW": [
        "設定頁新增 AI 助手連線說明與個人 API Token 管理",
        "手機版地圖點擊地標後，於底部顯示地點與時間預覽卡"
      ],
      "en": [
        "Added AI Connect setup instructions and Personal API Token management in Settings",
        "Added a bottom preview card on mobile when tapping map pins"
      ]
    }
  },
  {
    "version": "0.3.1-beta",
    "date": "2026-11-24",
    "title": {
      "zh-TW": "帳號登入與單一時段多選切換",
      "en": "Account Sign-In & Slot Choice Switching"
    },
    "changes": {
      "zh-TW": [
        "支援 Google 與 Email 帳號登入，可跨裝置同步行程",
        "固定行程頁頂部天數列、加入手機版滑動地圖，以及同一時段多候選項目即時切換"
      ],
      "en": [
        "Added Google and Email/Password sign-in for cross-device sync",
        "Pinned the itinerary day header, added a mobile map drawer, and added instant slot-choice switching"
      ]
    }
  },
  {
    "version": "0.2.3-beta",
    "date": "2026-11-23",
    "title": {
      "zh-TW": "旅遊統計儀表板與手機版版面修正",
      "en": "Travel Stats Dashboard & Mobile Layout Fixes"
    },
    "changes": {
      "zh-TW": [
        "改版旅遊儀表板：新增全部／國際／國內篩選、花費分類統計與國家排行",
        "修正手機版頁面水平溢出問題與右上角地圖開關"
      ],
      "en": [
        "Updated the travel dashboard with scope filters, spend breakdown, and country rankings",
        "Fixed horizontal overflow on mobile pages and wired the top-right map toggle"
      ]
    }
  },
  {
    "version": "0.1.5-beta",
    "date": "2026-11-23",
    "title": {
      "zh-TW": "初期版本：行程規劃、行前總覽與即時匯率記帳",
      "en": "Initial Beta: Itinerary, Trip Brief & Live FX"
    },
    "changes": {
      "zh-TW": [
        "提供行程規劃、卡片快速記帳與即時匯率自動帶入",
        "新增行前總覽（Trip Brief）分頁，彙整住宿日期、交通訂位與雲端附件"
      ],
      "en": [
        "Added core itinerary planning, quick card expense entry, and live FX rate lookup",
        "Added Trip Brief to list hotel spans, transit bookings, and cloud attachments"
      ]
    }
  }
];
