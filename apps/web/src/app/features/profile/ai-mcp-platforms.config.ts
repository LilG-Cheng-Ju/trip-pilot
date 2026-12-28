import { TranslationKey } from '../../core/i18n/messages.en';

export type AiMcpPlatformId = 'gemini' | 'chatgpt' | 'claude' | 'cli';

export interface AiMcpPlatformGuide {
  readonly id: AiMcpPlatformId;
  readonly labelKey: TranslationKey;
  /** Optional static color brand icon in public/icons/brands/. */
  readonly iconSrc: string | null;
  /** Optional plain lead-in caption above numbered steps (not a step itself). */
  readonly introKey?: TranslationKey;
  /** Optional inline link rendered inside step 1. */
  readonly setupUrl: string | null;
  readonly linkLabelKey: TranslationKey | null;
  readonly step1SuffixKey: TranslationKey | null;
  readonly extraStepKeys: readonly TranslationKey[];
}

/**
 * Extensible catalog of AI platforms supporting Tripilot Remote MCP.
 * Add a new entry here and in i18n messages to expose another platform tab.
 */
export const AI_MCP_PLATFORMS: readonly AiMcpPlatformGuide[] = [
  {
    id: 'gemini',
    labelKey: 'profile.aiPlatformGemini',
    iconSrc: 'icons/brands/gemini.svg',
    setupUrl: 'https://gemini.google.com/customize/connectors',
    linkLabelKey: 'profile.aiLinkGemini',
    step1SuffixKey: 'profile.aiGeminiStep1Suffix',
    extraStepKeys: ['profile.aiGeminiStep2', 'profile.aiCommonAuthStep'],
  },
  {
    id: 'chatgpt',
    labelKey: 'profile.aiPlatformChatgpt',
    iconSrc: null,
    setupUrl: 'https://chatgpt.com/plugins',
    linkLabelKey: 'profile.aiLinkChatgpt',
    step1SuffixKey: 'profile.aiChatgptStep1Suffix',
    extraStepKeys: ['profile.aiChatgptStep2', 'profile.aiCommonAuthStep'],
  },
  {
    id: 'claude',
    labelKey: 'profile.aiPlatformClaude',
    iconSrc: 'icons/brands/claude.svg',
    setupUrl: 'https://claude.ai/plugins',
    linkLabelKey: 'profile.aiLinkClaude',
    step1SuffixKey: 'profile.aiClaudeStep1Suffix',
    extraStepKeys: ['profile.aiClaudeStep2', 'profile.aiCommonAuthStep'],
  },
  {
    id: 'cli',
    labelKey: 'profile.aiPlatformCli',
    iconSrc: null,
    introKey: 'profile.aiCliIntro',
    setupUrl: null,
    linkLabelKey: null,
    step1SuffixKey: null,
    extraStepKeys: ['profile.aiCliStep1', 'profile.aiCliStep2'],
  },
];
