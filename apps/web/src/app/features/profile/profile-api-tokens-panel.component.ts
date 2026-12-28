import {
  ChangeDetectionStrategy,
  Component,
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

export interface CopySnippetEvent {
  key: string;
  text: string;
}

export interface RevokeTokenRequestEvent {
  id: string;
  name: string;
}

/** Pure presentational AI Assistant Setup (MCP / ChatGPT) and Personal API Token panel. */
@Component({
  selector: 'app-profile-api-tokens-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="panel">
      <h3>{{ 'profile.aiConnectTitle' | t }}</h3>
      <p class="hint">{{ 'profile.aiConnectSubtitle' | t }}</p>

      <div class="mcp-block">
        <div class="ai-tabs" role="tablist" (keydown)="onTablistKeydown($event)">
          <button
            type="button"
            role="tab"
            class="ai-tab"
            [class.active]="aiSurfaceTab() === 'mcp'"
            [attr.aria-selected]="aiSurfaceTab() === 'mcp'"
            [attr.tabindex]="aiSurfaceTab() === 'mcp' ? 0 : -1"
            (click)="aiSurfaceTab.set('mcp')"
          >
            {{ 'profile.aiTabMcp' | t }}
          </button>
          <button
            type="button"
            role="tab"
            class="ai-tab"
            [class.active]="aiSurfaceTab() === 'chatgpt'"
            [attr.aria-selected]="aiSurfaceTab() === 'chatgpt'"
            [attr.tabindex]="aiSurfaceTab() === 'chatgpt' ? 0 : -1"
            (click)="aiSurfaceTab.set('chatgpt')"
          >
            {{ 'profile.aiTabChatgpt' | t }}
          </button>
        </div>

        @if (aiSurfaceTab() === 'mcp') {
          <p class="ai-support-line">{{ 'profile.aiMcpSupported' | t }}</p>

          <div class="connect-row">
            <div class="connect-info">
              <span class="connect-label">{{ 'profile.aiMcpLabel' | t }}</span>
              <code class="connect-url">{{ mcpEndpoint() }}</code>
            </div>
            <button
              type="button"
              class="copy-inline-btn"
              (click)="emitCopySnippet('mcp', mcpEndpoint())"
            >
              {{ copiedKey() === 'mcp' ? ('common.copied' | t) : ('common.copy' | t) }}
            </button>
          </div>

          <p class="ai-oauth-note">
            <span class="ms-icon sm" aria-hidden="true">verified_user</span>
            <span>{{ 'profile.aiMcpOAuthNote' | t }}</span>
          </p>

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
        } @else {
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
            <li>{{ 'profile.aiChatgptStep1' | t }}</li>
            <li>{{ 'profile.aiChatgptStep2' | t }}</li>
          </ol>

          <div class="ai-actions-row">
            <button
              type="button"
              class="ai-action-btn primary"
              (click)="emitCopySnippet('gptPrompt', customGptInstructions())"
            >
              {{ copiedKey() === 'gptPrompt' ? ('common.copied' | t) : ('profile.aiCopyGptPrompt' | t) }}
            </button>
          </div>
        }

        <p class="ai-footnote">{{ 'profile.aiWebLimitNote' | t }}</p>
      </div>

      <div class="mcp-divider"></div>

      <div class="tokens-subpanel">
        <div class="subpanel-head">
          <h4 class="mcp-subhead">{{ 'profile.tokensTitle' | t }}</h4>
          @if (activeTokens().length > 0) {
            <span class="token-count tabular-nums">{{ activeTokens().length }}</span>
          }
        </div>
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
      </div>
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
      margin: 0 0 8px;
      font-size: 1rem;
      color: var(--color-heading);
    }
    .hint {
      margin: 0 0 var(--space-3);
      font-size: 0.8rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .pill-btn {
      padding: 7px 12px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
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
    .token-form input.has-error {
      border-color: var(--color-danger);
      background: var(--color-danger-soft);
    }
    .err-msg {
      margin: -8px 0 var(--space-3);
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-danger);
    }
    .token-form {
      display: flex;
      flex-wrap: nowrap;
      align-items: stretch;
      gap: 8px;
      margin-bottom: var(--space-4);
    }
    .token-form input {
      flex: 1 1 0;
      min-width: 0;
      height: 40px;
      padding: 9px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      /* Prevent iOS Safari auto-zoom on <16px inputs; desktop scales down at 640px. */
      font-size: 1rem;
    }
    .pill-btn:focus-visible,
    .ai-tab:focus-visible,
    .copy-inline-btn:focus-visible,
    .ai-action-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .token-form .btn-primary {
      flex-shrink: 0;
      height: 40px;
      padding: 0 14px;
      border-radius: var(--radius-sm);
      white-space: nowrap;
    }
    .created-box {
      padding: var(--space-3);
      margin-bottom: var(--space-4);
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent);
    }
    .warn-text {
      margin: 0 0 6px;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .token-secret-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .token-secret-row code {
      padding: 4px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--color-border);
      background: var(--color-surface-alt);
      color: var(--color-heading);
      font-family: var(--font-mono);
      font-size: 0.75rem;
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
      gap: var(--space-3);
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-bg);
    }
    .token-info {
      min-width: 0;
    }
    .token-info strong {
      font-size: 0.85rem;
      color: var(--color-text-primary);
    }
    .token-meta {
      margin: 2px 0 0;
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }
    .mcp-divider {
      height: 1px;
      background: var(--color-border);
      margin: var(--space-5) 0 var(--space-4);
    }
    .tokens-subpanel {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .tokens-subpanel .token-form,
    .tokens-subpanel .created-box {
      margin-bottom: 0;
    }
    .subpanel-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .token-count {
      padding: 1px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent-border);
      color: var(--color-accent-ink);
      font-size: 0.72rem;
      font-weight: 600;
    }
    .subpanel-hint {
      margin: -4px 0 2px;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
      line-height: 1.45;
    }
    .mcp-block {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }
    .mcp-subhead {
      margin: 0;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .ai-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      border-bottom: 1px solid var(--color-border);
    }
    .ai-tab {
      padding: 6px 10px;
      margin-bottom: -1px;
      border: none;
      border-bottom: 2px solid transparent;
      border-radius: var(--radius-xs) var(--radius-xs) 0 0;
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: color 140ms ease, border-color 140ms ease;
    }
    .ai-tab:hover:not(.active) {
      color: var(--color-heading);
    }
    .ai-tab.active {
      color: var(--color-heading);
      border-bottom-color: var(--color-accent);
    }
    .ai-support-line {
      margin: 0;
      font-size: 0.75rem;
      color: var(--color-text-secondary);
      line-height: 1.45;
    }
    .ai-oauth-note {
      margin: 0;
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent-border);
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      line-height: 1.45;
    }
    .ai-oauth-note .ms-icon {
      margin-top: 1px;
      color: var(--color-accent-ink);
      flex-shrink: 0;
    }
    .connect-row {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border);
    }
    .connect-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .connect-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .connect-url {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      color: var(--color-heading);
      word-break: break-all;
    }
    .copy-inline-btn {
      padding: 5px 10px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-xs);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .copy-inline-btn:hover {
      border-color: var(--color-border-strong);
      background: var(--color-hover-wash);
    }
    .ai-steps {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 0.76rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .ai-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ai-action-btn {
      padding: 6px 10px;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .ai-action-btn:hover {
      border-color: var(--color-border-strong);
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
      margin: 2px 0 0;
      padding-top: 10px;
      border-top: 1px solid var(--color-border-soft);
      font-size: 0.72rem;
      line-height: 1.45;
      color: var(--color-text-muted);
    }
    @media (min-width: 640px) {
      .token-form input {
        font-size: 0.875rem;
      }
      .panel {
        padding: var(--space-5);
      }
      .hint {
        margin-bottom: var(--space-4);
        font-size: 0.85rem;
      }
      .ai-tab {
        padding: 7px 12px;
        font-size: 0.8125rem;
      }
      .ai-support-line,
      .ai-steps {
        font-size: 0.8rem;
      }
      .ai-action-btn {
        padding: 7px 13px;
        font-size: 0.79rem;
      }
      .ai-footnote {
        font-size: 0.75rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ai-tab,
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

  protected readonly readInputValue = readInputValue;
  protected readonly newTokenName = signal('');
  protected readonly tokenNameError = signal(false);
  protected readonly aiSurfaceTab = signal<'mcp' | 'chatgpt'>('mcp');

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
