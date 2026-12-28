import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ApiTokenCreated, ApiTokenItem } from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import {
  AI_MCP_PLATFORMS,
  AiMcpPlatformGuide,
  AiMcpPlatformId,
} from './ai-mcp-platforms.config';

export interface CopySnippetEvent {
  key: string;
  text: string;
}

export interface RevokeTokenRequestEvent {
  id: string;
  name: string;
}

/** Pure presentational AI Connections panel (MCP Server platform guides + Access Tokens). */
@Component({
  selector: 'app-profile-api-tokens-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="panel">
      <h3>{{ 'profile.aiConnectTitle' | t }}</h3>
      <p class="hint">{{ 'profile.aiConnectSubtitle' | t }}</p>

      <div class="connect-row shared-endpoint">
        <div class="connect-info">
          <span class="connect-label">{{ 'profile.aiMcpLabel' | t }}</span>
          <code class="connect-url" [title]="mcpEndpoint()">{{ mcpEndpoint() }}</code>
        </div>
        <button
          type="button"
          class="copy-inline-btn"
          (click)="emitCopySnippet('mcp', mcpEndpoint())"
        >
          {{ copiedKey() === 'mcp' ? ('common.copied' | t) : ('common.copy' | t) }}
        </button>
      </div>

      <div class="ai-tabs" role="tablist" (keydown)="onTablistKeydown($event)">
        <button
          type="button"
          role="tab"
          class="ai-tab"
          [class.active]="activeSectionTab() === 'mcp'"
          [attr.aria-selected]="activeSectionTab() === 'mcp'"
          [attr.tabindex]="activeSectionTab() === 'mcp' ? 0 : -1"
          (click)="activeSectionTab.set('mcp')"
        >
          {{ 'profile.aiTabMcp' | t }}
        </button>
        <button
          type="button"
          role="tab"
          class="ai-tab"
          [class.active]="activeSectionTab() === 'tokens'"
          [attr.aria-selected]="activeSectionTab() === 'tokens'"
          [attr.tabindex]="activeSectionTab() === 'tokens' ? 0 : -1"
          (click)="activeSectionTab.set('tokens')"
        >
          <span>{{ 'profile.aiTabTokens' | t }}</span>
          @if (activeTokens().length > 0) {
            <span class="tab-count tabular-nums">{{ activeTokens().length }}</span>
          }
        </button>
      </div>

      @if (activeSectionTab() === 'mcp') {
        <div class="mcp-section">
          <div class="platform-tabs-wrap">
            <div
              class="platform-tabs"
              role="tablist"
              [attr.aria-label]="'profile.aiPlatformSwitchAria' | t"
              (keydown)="onTablistKeydown($event)"
            >
              @for (platform of platforms; track platform.id) {
                <button
                  type="button"
                  role="tab"
                  class="platform-tab"
                  [class.active]="activePlatformId() === platform.id"
                  [attr.aria-selected]="activePlatformId() === platform.id"
                  [attr.tabindex]="activePlatformId() === platform.id ? 0 : -1"
                  (click)="activePlatformId.set(platform.id)"
                >
                  @if (platform.iconSrc; as src) {
                    <img class="brand-icon" [src]="src" alt="" aria-hidden="true" />
                  } @else if (platform.id === 'chatgpt') {
                    <svg class="brand-icon" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
                      <path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z" />
                    </svg>
                  } @else {
                    <span class="ms-icon xs" aria-hidden="true">terminal</span>
                  }
                  <span>{{ platform.labelKey | t }}</span>
                </button>
              }
            </div>
          </div>

          @if (activePlatform(); as platform) {
            <div class="platform-card" role="tabpanel">
              @if (platform.introKey; as introKey) {
                <p class="platform-intro">{{ introKey | t }}</p>
              }
              <ol class="ai-steps">
                @if (platform.setupUrl && platform.linkLabelKey && platform.step1SuffixKey) {
                  <li>
                    <span>{{ 'profile.aiStepOpenPrefix' | t }}</span>
                    <a
                      class="inline-ext-link"
                      [href]="platform.setupUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>{{ platform.linkLabelKey | t }}</span>
                      <span class="ms-icon ext-icon" aria-hidden="true">open_in_new</span>
                    </a>
                    <span>{{ platform.step1SuffixKey | t }}</span>
                  </li>
                }
                @for (stepKey of platform.extraStepKeys; track $index) {
                  <li>{{ stepKey | t }}</li>
                }
              </ol>

              @if (!platform.setupUrl) {
                <div class="ai-actions-row">
                  <button
                    type="button"
                    class="ai-action-btn primary"
                    (click)="emitCopySnippet('mcpOAuthJson', mcpOAuthConfigSnippet())"
                  >
                    {{ copiedKey() === 'mcpOAuthJson' ? ('common.copied' | t) : ('profile.aiCopyMcpJson' | t) }}
                  </button>
                </div>
              }
            </div>
          }

          <ng-content select="[mcp-grants]" />
        </div>
      } @else {
        <div class="tokens-subpanel">
          <p class="subpanel-hint">{{ 'profile.tokensHint' | t }}</p>

          <form class="token-form" (submit)="$event.preventDefault(); submitNewToken()" novalidate>
            <label class="sr-only" for="new-token-name">
              {{ 'profile.tokenNameLabel' | t }}
            </label>
            <input
              id="new-token-name"
              type="text"
              [class.has-error]="tokenNameError()"
              [value]="newTokenName()"
              (input)="newTokenName.set(readInputValue($event)); tokenNameError.set(false)"
              name="newTokenName"
              [attr.aria-label]="'profile.tokenNameLabel' | t"
              [placeholder]="'profile.tokenNamePlaceholder' | t"
            />
            <button type="submit" class="btn-primary" [disabled]="generatingToken()">
              {{ 'profile.tokenGenerate' | t }}
            </button>
          </form>
          @if (tokenNameError()) {
            <p class="err-msg">{{ 'profile.tokenNameRequired' | t }}</p>
          }
          @if (tokenApiError()) {
            <p class="err-msg">{{ tokenApiError() }}</p>
          }

          @if (lastCreatedToken(); as created) {
            <div class="created-box">
              <p class="warn-text">{{ 'profile.tokenOnceWarning' | t }}</p>
              <div class="token-secret-row">
                <code>{{ created.plaintext_token }}</code>
                <button
                  type="button"
                  class="copy-inline-btn"
                  (click)="tokenCopyRequested.emit(created.plaintext_token)"
                >
                  {{ copied() ? ('common.copied' | t) : ('common.copy' | t) }}
                </button>
              </div>
            </div>
          }

          @if (activeTokens().length > 0) {
            <div class="token-list">
              @for (tok of activeTokens(); track tok.id) {
                <div class="token-row">
                  <div class="token-info">
                    <strong>{{ tok.name }}</strong>
                    <p class="token-meta tabular-nums">
                      {{ tok.token_prefix }}… · {{ tok.created_at.slice(0, 10) }}
                    </p>
                  </div>
                  <button
                    type="button"
                    class="pill-btn danger"
                    (click)="tokenRevokeRequested.emit({ id: tok.id, name: tok.name })"
                  >
                    {{ 'share.revoke' | t }}
                  </button>
                </div>
              }
            </div>
          }

          <details class="openapi-details">
            <summary class="openapi-summary">
              <span>{{ 'profile.aiTokenUsageTitle' | t }}</span>
              <span class="ms-icon sm chevron" aria-hidden="true">expand_more</span>
            </summary>

            <div class="openapi-body">
              <ol class="ai-steps">
                <li>{{ 'profile.aiTokenUsageStep1' | t }}</li>
                <li>{{ 'profile.aiTokenUsageStep2' | t }}</li>
              </ol>
              <div class="ai-actions-row">
                <button
                  type="button"
                  class="ai-action-btn primary"
                  (click)="emitCopySnippet('mcpJson', mcpConfigSnippet())"
                >
                  {{ copiedKey() === 'mcpJson' ? ('common.copied' | t) : ('profile.aiCopyMcpJson' | t) }}
                </button>
                <button
                  type="button"
                  class="ai-action-btn"
                  (click)="emitCopySnippet('prompt', quickStartPrompt())"
                >
                  {{ copiedKey() === 'prompt' ? ('common.copied' | t) : ('profile.aiCopyPrompt' | t) }}
                </button>
              </div>
            </div>
          </details>

          <details class="openapi-details">
            <summary class="openapi-summary">
              <span>{{ 'profile.aiOpenApiSectionTitle' | t }}</span>
              <span class="ms-icon sm chevron" aria-hidden="true">expand_more</span>
            </summary>

            <div class="openapi-body">
              <div class="connect-row">
                <div class="connect-info">
                  <span class="connect-label">{{ 'profile.aiOpenApiLabel' | t }}</span>
                  <code class="connect-url">{{ gptOpenApiUrl() }}</code>
                </div>
                <button
                  type="button"
                  class="copy-inline-btn"
                  (click)="emitCopySnippet('openapi', gptOpenApiUrl())"
                >
                  {{ copiedKey() === 'openapi' ? ('common.copied' | t) : ('common.copy' | t) }}
                </button>
              </div>

              <ol class="ai-steps">
                <li>{{ 'profile.aiOpenApiStep1' | t }}</li>
                <li>{{ 'profile.aiOpenApiStep2' | t }}</li>
              </ol>

              <div class="ai-actions-row">
                <button
                  type="button"
                  class="ai-action-btn"
                  (click)="emitCopySnippet('gptPrompt', customGptInstructions())"
                >
                  {{ copiedKey() === 'gptPrompt' ? ('common.copied' | t) : ('profile.aiCopyGptPrompt' | t) }}
                </button>
              </div>
            </div>
          </details>
        </div>
      }
    </section>
  `,
  styles: `
    .panel {
      padding: var(--space-4);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
    }
    .panel h3 {
      margin: 0 0 6px;
      font-size: 1rem;
      color: var(--color-heading);
    }
    .hint {
      margin: 0 0 var(--space-3);
      font-size: 0.8rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .ai-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 3px;
      margin-bottom: var(--space-3);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-sm);
    }
    .ai-tab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 7px 10px;
      border: 0;
      border-radius: calc(var(--radius-sm) - 2px);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
    }
    .ai-tab:hover {
      color: var(--color-heading);
    }
    .ai-tab.active {
      background: var(--color-surface);
      color: var(--color-heading);
      box-shadow: var(--shadow-thumb);
    }
    .ai-tab:focus-visible,
    .platform-tab:focus-visible,
    .inline-ext-link:focus-visible,
    .copy-inline-btn:focus-visible,
    .ai-action-btn:focus-visible,
    .pill-btn:focus-visible,
    .openapi-summary:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .tab-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
      font-size: 0.68rem;
      font-weight: 600;
    }
    .mcp-section {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .connect-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 12px;
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
    }
    .connect-row.shared-endpoint {
      margin-bottom: var(--space-3);
    }
    .connect-info {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .connect-label {
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }
    .connect-url {
      display: block;
      font-family: var(--font-mono);
      font-size: 0.78rem;
      color: var(--color-heading);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .copy-inline-btn {
      padding: 5px 10px;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-xs);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .copy-inline-btn:hover {
      background: var(--color-hover-wash);
    }
    .platform-tabs-wrap {
      position: relative;
      border-bottom: 1px solid var(--color-border-soft);
    }
    .platform-tabs-wrap::after {
      content: '';
      position: absolute;
      top: 0;
      right: 0;
      bottom: 1px;
      width: 28px;
      pointer-events: none;
      background: linear-gradient(to right, transparent, var(--color-surface));
    }
    .platform-tabs {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 2px;
      padding-right: 24px;
    }
    .platform-tabs::-webkit-scrollbar {
      display: none;
    }
    .platform-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      white-space: nowrap;
      padding: 8px 9px;
      border: 0;
      border-bottom: 2px solid transparent;
      border-radius: var(--radius-xs) var(--radius-xs) 0 0;
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
    }
    .platform-tab:hover {
      color: var(--color-heading);
      background: var(--color-hover-wash);
    }
    .platform-tab.active {
      color: var(--color-heading);
      background: var(--color-accent-tint);
      border-bottom-color: var(--color-accent);
    }
    .brand-icon {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }
    .ms-icon.xs {
      font-size: 14px;
    }
    .platform-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px;
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
    }
    .platform-intro {
      margin: 0;
      font-size: 0.76rem;
      color: var(--color-text-muted);
    }
    .ai-steps {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 0.8rem;
      line-height: 1.48;
      color: var(--color-text-secondary);
    }
    .inline-ext-link {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      margin: 0 3px;
      color: var(--color-accent-ink);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .inline-ext-link:hover {
      color: var(--color-heading);
    }
    .ms-icon.ext-icon {
      font-size: 13px;
    }
    .ai-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ai-action-btn {
      padding: 6px 11px;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .ai-action-btn:hover {
      background: var(--color-hover-wash);
    }
    .ai-action-btn.primary {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    .ai-action-btn.primary:hover {
      border-color: var(--color-accent);
      background: var(--color-accent);
      color: var(--color-on-primary);
    }
    .ai-footnote {
      margin: 0;
      font-size: 0.74rem;
      line-height: 1.45;
      color: var(--color-text-muted);
    }
    .tokens-subpanel {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .subpanel-hint {
      margin: 0;
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .token-form {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .token-form input {
      flex: 1 1 180px;
      min-width: 0;
      height: var(--control-height);
      padding: 0 12px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.84rem;
    }
    .token-form input:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 1px;
    }
    .token-form input.has-error {
      border-color: var(--color-danger);
    }
    .err-msg {
      margin: 0;
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--color-danger);
    }
    .created-box {
      padding: 10px 12px;
      border: 1px solid var(--color-accent-border);
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .warn-text {
      margin: 0;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }
    .token-secret-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .token-secret-row code {
      min-width: 0;
      font-family: var(--font-mono);
      font-size: 0.76rem;
      color: var(--color-heading);
      word-break: break-all;
    }
    .token-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .token-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 12px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
    }
    .token-info {
      min-width: 0;
    }
    .token-info strong {
      display: block;
      font-size: 0.84rem;
      color: var(--color-heading);
    }
    .token-meta {
      margin: 2px 0 0;
      font-family: var(--font-mono);
      font-size: 0.72rem;
      color: var(--color-text-muted);
    }
    .pill-btn {
      padding: 6px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .pill-btn.danger {
      border-color: rgba(217, 107, 82, 0.45);
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }
    .pill-btn.danger:hover {
      background: var(--color-danger);
      border-color: var(--color-danger);
      color: var(--color-on-danger);
    }
    .openapi-details {
      margin-top: 4px;
      padding-top: 12px;
      border-top: 1px solid var(--color-border-soft);
    }
    .openapi-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      list-style: none;
      cursor: pointer;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .openapi-summary::-webkit-details-marker {
      display: none;
    }
    .openapi-summary:hover {
      color: var(--color-heading);
    }
    .openapi-details[open] .chevron {
      transform: rotate(180deg);
    }
    .openapi-body {
      margin-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    @media (min-width: 640px) {
      .panel {
        padding: var(--space-5);
      }
      .hint {
        margin-bottom: var(--space-4);
        font-size: 0.85rem;
      }
      .platform-tabs-wrap::after {
        display: none;
      }
      .platform-tabs {
        gap: 4px;
        padding-right: 0;
      }
      .platform-tab {
        padding: 8px 11px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ai-tab,
      .platform-tab,
      .platform-link-btn,
      .ai-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ai-action-btn {
        transition: none;
      }
    }
  `,
})
export class ProfileApiTokensPanelComponent {
  readonly mcpEndpoint = input.required<string>();
  readonly llmsTxtUrl = input.required<string>();
  readonly gptOpenApiUrl = input.required<string>();
  readonly activeTokens = input<readonly ApiTokenItem[]>([]);
  readonly lastCreatedToken = input<ApiTokenCreated | null>(null);
  readonly generatingToken = input<boolean>(false);
  readonly tokenApiError = input<string | null>(null);
  /** Bumped by the parent after a token is created so the draft name clears only on success. */
  readonly tokenCreatedSeq = input<number>(0);
  readonly copied = input<boolean>(false);
  readonly copiedKey = input<string | null>(null);

  readonly tokenCreateRequested = output<string>();
  readonly tokenRevokeRequested = output<RevokeTokenRequestEvent>();
  readonly tokenCopyRequested = output<string>();
  readonly snippetCopyRequested = output<CopySnippetEvent>();

  protected readonly platforms = AI_MCP_PLATFORMS;
  protected readonly readInputValue = readInputValue;
  protected readonly newTokenName = signal('');
  protected readonly tokenNameError = signal(false);
  protected readonly activeSectionTab = signal<'mcp' | 'tokens'>('mcp');
  protected readonly activePlatformId = signal<AiMcpPlatformId>('gemini');

  protected readonly activePlatform = computed<AiMcpPlatformGuide>(
    () =>
      this.platforms.find((p) => p.id === this.activePlatformId()) ??
      this.platforms[0],
  );

  private lastTokenCreatedSeq: number | null = null;

  constructor() {
    effect(() => {
      const seq = this.tokenCreatedSeq();
      if (this.lastTokenCreatedSeq === null) {
        this.lastTokenCreatedSeq = seq;
        return;
      }
      if (seq === this.lastTokenCreatedSeq) {
        return;
      }
      this.lastTokenCreatedSeq = seq;
      untracked(() => this.newTokenName.set(''));
    });
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected submitNewToken(): void {
    const tokenName = this.newTokenName().trim();
    if (!tokenName) {
      this.tokenNameError.set(true);
      return;
    }
    this.tokenNameError.set(false);
    this.tokenCreateRequested.emit(tokenName);
  }

  protected emitCopySnippet(key: string, text: string): void {
    this.snippetCopyRequested.emit({ key, text });
  }

  protected quickStartPrompt(): string {
    return (
      `Please read the Tripilot API & MCP guide at ${this.llmsTxtUrl()} ` +
      `(Remote MCP endpoint: ${this.mcpEndpoint()}). ` +
      `I will provide my Personal API Token (tp_pat_...) so you can help me plan and update my trips.`
    );
  }

  /** Pure OAuth MCP config snippet without static Bearer token headers. */
  protected mcpOAuthConfigSnippet(): string {
    return JSON.stringify(
      {
        mcpServers: {
          tripilot: {
            url: this.mcpEndpoint(),
          },
        },
      },
      null,
      2,
    );
  }

  /** PAT-authenticated MCP config snippet for the Access Tokens tab. */
  protected mcpConfigSnippet(): string {
    const token = this.lastCreatedToken()?.plaintext_token ?? '<YOUR_TRIPILOT_TOKEN>';
    return JSON.stringify(
      {
        mcpServers: {
          tripilot: {
            url: this.mcpEndpoint(),
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    );
  }

  protected customGptInstructions(): string {
    return [
      "You are the user's Tripilot travel planner.",
      '1. Call search_places or resolve_place_url before adding STAY, SPOT, FOOD, or RESERVED_TRANSIT items so map coordinates render.',
      '2. For non-English destinations (e.g. Japan, Korea, Europe), set details.local_name to the native venue name for taxi copy.',
      '3. When logging expenses, omit exchange_rate unless overriding so Tripilot resolves the live FX rate automatically.',
      '4. Keep Day Themes (TripDay.title) concise and scannable.',
    ].join('\n');
  }
}
