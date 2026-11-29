import {
  LocalFheCoprocessor,
  MYSTERY_BOX_ODDS,
  MYSTERY_VAULT_CARDS,
  SECRET_MISSION_CATALOG,
  SEPOLIA_CHAIN_ID,
  ZAMA_DISCLAIMER,
  ZAMA_SEPOLIA_INFRA,
  ZERO_ADDRESS,
  connectSepoliaWallet,
  getDefaultSepoliaAddresses,
  getSepoliaAddressUrl,
  getSepoliaTxUrl,
  isValidEthAddress,
  probeSepoliaZamaInfra,
  readSepoliaNextMatchId,
  sendSepoliaDrawCardTx,
  sendSepoliaFaucetMintTx,
  sendSepoliaOpenMysteryBoxTx,
  sendSepoliaRollDiceTx,
  sendSepoliaSetOperatorTx,
  sendSepoliaStartSoloMatchTx,
  type EncryptedTrapState,
  type FheOperationRecord,
  type SealedAuctionSettlement,
  type SepoliaInfraStatus,
  type SepoliaWalletState,
} from '@dodmono/fhe';
import { ZAMA_VAULT_TILE_LABELS, getPropertyAt } from '@doodle-dash/shared';
import type { BoardThemeId } from '../scene/palette.js';
import type { AppLanguage } from '../i18n/translations.js';

const THEME_STORAGE_KEY = 'dodmono_zama_theme_v1';
const DEPLOY_STORAGE_KEY = 'dodmono_zama_sepolia_addrs_v1';

export type ZamaModalTab = 'vickrey' | 'traps_vault' | 'sepolia_erc7984';

export interface ZamaControllerHooks {
  getLanguage: () => AppLanguage;
  onToggleLanguage: () => void;
  onThemeChange: (theme: BoardThemeId) => void;
  onFheOperation: (op: FheOperationRecord) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'fail' | 'gold') => void;
  onPracticeChallenge: (archetype: 'cipher_auction' | 'acl_keymaster') => void;
  getCurrentPlayerContext: () => {
    playerId: string;
    playerName: string;
    money: number;
    inMatch: boolean;
  };
  playClick: () => void;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function shortHex(hex: string, head = 10, tail = 6): string {
  if (!hex || hex.length <= head + tail + 2) return hex;
  return `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

export function renderZamaIconSvg(
  name: 'lock' | 'shield' | 'lab' | 'wallet' | 'eye' | 'trap' | 'spark' | 'theme' | 'download',
  size = 14,
): string {
  let body = '';
  switch (name) {
    case 'lock':
      body = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>';
      break;
    case 'shield':
      body = '<path d="M12 2l7 3v6c0 5-3 8.5-7 11-4-2.5-7-6-7-11V5l7-3z"/><path d="M9.5 12.2l1.8 1.8 3.4-3.6"/>';
      break;
    case 'lab':
      body = '<path d="M9 3h6M10 3v6l-5 8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3"/>';
      break;
    case 'wallet':
      body = '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h5v3h-5a1.5 1.5 0 0 1 0-3z"/>';
      break;
    case 'eye':
      body = '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>';
      break;
    case 'trap':
      body = '<polygon points="12 2 22 12 12 22 2 12 12 2"/><circle cx="12" cy="12" r="3"/>';
      break;
    case 'spark':
      body = '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>';
      break;
    case 'theme':
      body = '<path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z"/><path d="M4 12l8 4.5 8-4.5M4 16.5L12 21l8-4.5"/>';
      break;
    case 'download':
      body = '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>';
      break;
  }
  return `<svg class="zama-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/**
 * Modular Zama FHEVM UI Controller for DodMono X.
 * Manages the Live Status Bar, FHE Proof Inspector Drawer, Interactive FHE Lab Modal
 * (Sealed-Bid Vickrey Simulator, Shadow Traps & Private Mystery Vault, ERC-7984 Sepolia Bridge),
 * and exposes `coprocessor` hooks for active Monopoly matches.
 */
export class ZamaUiController {
  public readonly coprocessor = new LocalFheCoprocessor('local-coprocessor');

  private readonly topbarEl: HTMLElement;
  private readonly drawerEl: HTMLElement;
  private readonly modalEl: HTMLElement;
  private readonly disclaimerEl: HTMLElement;
  private readonly hooks: ZamaControllerHooks;

  private theme: BoardThemeId;
  private drawerOpen = false;
  private modalOpen = false;
  private activeTab: ZamaModalTab = 'vickrey';

  private infraStatus: SepoliaInfraStatus | null = null;
  private infraLoading = false;
  private wallet: SepoliaWalletState;
  private walletBusy = false;
  private walletMessage: { text: string; tone: 'ok' | 'err' | 'gold'; txHash?: string } | null = null;
  private sepoliaMatchId = 1;

  // Tab 1: Interactive Sealed-Bid Vickrey FHE Lab State
  private labTileId = 38;
  private labReserve = 2000;
  private labAliceBid = 5000;
  private labBobBid = 3200;
  private labCharlieBluff = 50000;
  private labAliceHandle: string | null = null;
  private labSettlement: SealedAuctionSettlement | null = null;
  private labAclTestResult: { text: string; denied: boolean } | null = null;

  // Tab 2: Shadow Trap & Mystery Vault State
  private trapTileInput = 14;
  private trapBountyInput = 1200;
  private probeTileInput = 8;
  private lastProbeFeedback: { text: string; hit: boolean } | null = null;
  private revealedBalanceSelf = true;
  private decryptedMissionBanner: string | null = null;

  constructor(rootHost: HTMLElement, hooks: ZamaControllerHooks) {
    this.hooks = hooks;
    this.theme = this.loadTheme();

    const defaults = this.loadContractAddresses();
    this.wallet = {
      connected: false,
      address: null,
      chainId: null,
      isSepolia: false,
      providerName: null,
      arenaAddress: defaults.arenaAddress,
      tokenAddress: defaults.tokenAddress,
      relayerUrl: ZAMA_SEPOLIA_INFRA.relayerUrl,
    };

    this.topbarEl = document.createElement('header');
    this.topbarEl.id = 'zama-topbar';
    this.topbarEl.setAttribute('aria-label', 'Zama FHEVM Status Bar');

    this.drawerEl = document.createElement('aside');
    this.drawerEl.id = 'zama-drawer-slot';

    this.modalEl = document.createElement('div');
    this.modalEl.id = 'zama-modal-slot';

    this.disclaimerEl = document.createElement('div');
    this.disclaimerEl.id = 'zama-disclaimer-bar';
    this.disclaimerEl.setAttribute('role', 'note');
    this.disclaimerEl.textContent = ZAMA_DISCLAIMER;

    rootHost.appendChild(this.topbarEl);
    rootHost.appendChild(this.drawerEl);
    rootHost.appendChild(this.modalEl);
    rootHost.appendChild(this.disclaimerEl);

    document.body.dataset.theme = this.theme;
    this.hooks.onThemeChange(this.theme);

    this.coprocessor.onOperation((op) => {
      this.hooks.onFheOperation(op);
      this.renderTopbar();
      if (this.drawerOpen) this.renderDrawer();
    });

    this.renderAll();
    void this.refreshSepoliaInfra();
  }

  public getTheme(): BoardThemeId {
    return this.theme;
  }

  public isSelfBalanceRevealed(): boolean {
    return this.revealedBalanceSelf;
  }

  public toggleTheme(): void {
    this.theme = this.theme === 'zama' ? 'classic' : 'zama';
    document.body.dataset.theme = this.theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, this.theme);
    } catch {
      // Ignore storage errors
    }
    this.hooks.onThemeChange(this.theme);
    this.renderTopbar();
  }

  public openLab(tab: ZamaModalTab = 'vickrey'): void {
    this.activeTab = tab;
    this.modalOpen = true;
    this.renderModal();
  }

  public closeModal(): void {
    this.modalOpen = false;
    this.renderModal();
  }

  public toggleDrawer(force?: boolean): void {
    this.drawerOpen = force !== undefined ? force : !this.drawerOpen;
    this.renderDrawer();
    this.renderTopbar();
  }

  public getProofCount(): number {
    return this.coprocessor.getOperations().length;
  }

  public getArmedTrapsCount(): number {
    return this.coprocessor.getActiveTraps().filter((t) => t.armed).length;
  }

  public syncAllViews(): void {
    this.renderAll();
  }

  public async refreshSepoliaInfra(): Promise<void> {
    if (this.infraLoading) return;
    this.infraLoading = true;
    this.renderTopbar();
    try {
      this.infraStatus = await probeSepoliaZamaInfra(this.wallet.arenaAddress, this.wallet.tokenAddress);
    } finally {
      this.infraLoading = false;
      this.renderTopbar();
      if (this.modalOpen && this.activeTab === 'sepolia_erc7984') {
        this.renderModal();
      }
    }
  }

  private loadTheme(): BoardThemeId {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'classic' || saved === 'zama') return saved;
    } catch {
      // Ignore
    }
    return 'zama';
  }

  private loadContractAddresses(): { arenaAddress: string; tokenAddress: string } {
    const def = getDefaultSepoliaAddresses();
    const envArena = (import.meta as { env?: Record<string, string> }).env?.VITE_ZAMA_ARENA_ADDRESS;
    const envToken = (import.meta as { env?: Record<string, string> }).env?.VITE_CDOD_TOKEN_ADDRESS;
    let stored: { arenaAddress?: string; tokenAddress?: string } = {};
    try {
      const raw = localStorage.getItem(DEPLOY_STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch {
      // Ignore
    }
    return {
      arenaAddress:
        (stored.arenaAddress && isValidEthAddress(stored.arenaAddress) && stored.arenaAddress) ||
        (envArena && isValidEthAddress(envArena) && envArena) ||
        def.arenaAddress,
      tokenAddress:
        (stored.tokenAddress && isValidEthAddress(stored.tokenAddress) && stored.tokenAddress) ||
        (envToken && isValidEthAddress(envToken) && envToken) ||
        def.tokenAddress,
    };
  }

  private renderAll(): void {
    this.renderTopbar();
    this.renderDrawer();
    this.renderModal();
  }

  private renderTopbar(): void {
    const en = this.hooks.getLanguage() === 'en';
    const opsCount = this.coprocessor.getOperations().length;
    const armedTraps = this.getArmedTrapsCount();

    const sepoliaLive = this.infraStatus?.reachable && this.infraStatus.aclDeployed;
    const statusDotCls = sepoliaLive ? '' : 'is-local';
    const statusText = sepoliaLive
      ? `Sepolia #${this.infraStatus!.blockNumber?.toLocaleString()} • Zama ACL ✓`
      : 'Zama FHE Coprocessor • Sepolia Ready';

    const walletLabel = this.wallet.connected && this.wallet.address
      ? `${shortHex(this.wallet.address, 6, 4)}`
      : en
        ? 'Sepolia Wallet'
        : 'Dompet Sepolia';

    this.topbarEl.innerHTML = `
      <div class="zama-topbar-left">
        <span class="zama-status-pill" title="Zama Protocol FHEVM Infrastructure (Ethereum Sepolia 11155111)">
          <span class="zama-dot ${statusDotCls}"></span>
          <span>${escapeHtml(statusText)}</span>
        </span>
        <span class="zama-badge-chip">ERC-7984 cDOD</span>
        ${armedTraps > 0 ? `<span class="zama-badge-chip" style="border-color:rgba(255,210,8,0.5);color:#ffd208;background:rgba(255,210,8,0.12);">${renderZamaIconSvg('trap', 12)} ${armedTraps} ${en ? 'Traps' : 'Jebakan'}</span>` : ''}
      </div>
      <div class="zama-topbar-right">
        <button class="zama-top-btn is-gold" id="btn-zama-open-lab">
          ${renderZamaIconSvg('lab', 13)} <span>FHE Lab</span>
        </button>
        <button class="zama-top-btn" id="btn-zama-open-traps">
          ${renderZamaIconSvg('trap', 13)} <span>${en ? 'Vault & Traps' : 'Brankas & Jebakan'}</span>
        </button>
        <button class="zama-top-btn is-cyan" id="btn-zama-toggle-drawer">
          ${renderZamaIconSvg('shield', 13)} <span>${en ? 'FHE Proofs' : 'Bukti FHE'} (${opsCount})</span>
        </button>
        <button class="zama-top-btn" id="btn-zama-theme" title="Switch 3D Board Theme">
          ${renderZamaIconSvg('theme', 13)} <span>${this.theme === 'zama' ? 'Cipher Vault' : 'Classic'}</span>
        </button>
        <button class="zama-top-btn ${this.wallet.connected ? 'is-gold' : ''}" id="btn-zama-wallet">
          ${renderZamaIconSvg('wallet', 13)} <span>${escapeHtml(walletLabel)}</span>
        </button>
        <button class="zama-top-btn" id="btn-zama-lang">${en ? 'EN' : 'ID'}</button>
      </div>
    `;

    this.topbarEl.querySelector('#btn-zama-open-lab')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.openLab('vickrey');
    });
    this.topbarEl.querySelector('#btn-zama-open-traps')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.openLab('traps_vault');
    });
    this.topbarEl.querySelector('#btn-zama-toggle-drawer')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.toggleDrawer();
    });
    this.topbarEl.querySelector('#btn-zama-theme')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.toggleTheme();
    });
    this.topbarEl.querySelector('#btn-zama-wallet')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.openLab('sepolia_erc7984');
    });
    this.topbarEl.querySelector('#btn-zama-lang')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.hooks.onToggleLanguage();
      this.renderAll();
    });
  }

  private renderDrawer(): void {
    if (!this.drawerOpen) {
      this.drawerEl.innerHTML = '';
      return;
    }
    const en = this.hooks.getLanguage() === 'en';
    const ops = this.coprocessor.getOperations();
    const handlesCount = this.coprocessor.getHandles().length;

    this.drawerEl.innerHTML = `
      <div class="zama-drawer" role="region" aria-label="Live Zama FHEVM Ciphertext Proof Inspector">
        <div class="zama-drawer-head">
          <div>
            <div class="zama-drawer-title">${renderZamaIconSvg('shield', 16)} ${en ? 'Live FHE Proof Inspector' : 'Inspektor Bukti FHE'} (${ops.length})</div>
            <div class="zama-drawer-sub">${handlesCount} ciphertext handles • Zama FHEVM (Sepolia 11155111)</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="zama-top-btn is-gold" id="btn-zama-export-json" title="Export JSON Audit">${renderZamaIconSvg('download', 12)} JSON</button>
            <button class="zama-top-btn" id="btn-zama-close-drawer">✕</button>
          </div>
        </div>
        <div class="zama-drawer-body">
          ${
            ops.length === 0
              ? `<div class="zama-alert is-gold">${
                  en
                    ? 'Start a match or run an experiment in FHE Lab to watch live encrypted ciphertext handles, ACL rules, and KMS decryption proofs stream here.'
                    : 'Mulai permainan atau jalankan simulasi di FHE Lab untuk melihat aliran handle ciphertext, aturan ACL, dan bukti KMS secara langsung.'
                }</div>`
              : ops
                  .map((op) => {
                    const cls = op.kmsVerified ? 'is-kms' : 'is-private';
                    const privacyBadge = op.publiclyDecryptable
                      ? `<span class="zama-privacy-tag is-public">KMS PUBLIC PROOF ✓</span>`
                      : `<span class="zama-privacy-tag is-secret">ACL PRIVATE ONLY 🔒</span>`;
                    const handlesHtml =
                      op.ciphertextHandles.length > 0
                        ? `<div class="zama-handle-box">${op.ciphertextHandles
                            .map((h) => `handle: ${escapeHtml(shortHex(h, 16, 8))}`)
                            .join('<br/>')}<br/>acl: [${escapeHtml(op.aclPrincipals.join(', '))}]</div>`
                        : '';
                    return `
                      <div class="zama-proof-card ${cls}">
                        <div class="zama-proof-row">
                          <span class="zama-op-tag">${escapeHtml(op.op)}</span>
                          ${privacyBadge}
                        </div>
                        <div class="zama-proof-summary">${escapeHtml(op.summary)}</div>
                        ${handlesHtml}
                        <div class="zama-proof-row" style="font-size:0.68rem;color:#64748b;font-family:var(--zama-mono);">
                          <span>${escapeHtml(op.contract)}.${escapeHtml(op.functionName)}</span>
                          <span>${op.latencyMs}ms</span>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    this.drawerEl.querySelector('#btn-zama-close-drawer')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.toggleDrawer(false);
    });
    this.drawerEl.querySelector('#btn-zama-export-json')?.addEventListener('click', () => {
      this.hooks.playClick();
      const blob = new Blob([this.coprocessor.exportAuditJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dodmono-x-zama-fhe-audit-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.hooks.onToast(en ? 'Exported Zama FHEVM cryptographic audit JSON!' : 'Audit JSON Zama FHEVM diekspor!', 'gold');
    });
  }

  private renderModal(): void {
    if (!this.modalOpen) {
      this.modalEl.innerHTML = '';
      return;
    }
    const en = this.hooks.getLanguage() === 'en';
    const bodyHtml =
      this.activeTab === 'vickrey'
        ? this.renderVickreyTab(en)
        : this.activeTab === 'traps_vault'
          ? this.renderTrapsVaultTab(en)
          : this.renderSepoliaTab(en);

    this.modalEl.innerHTML = `
      <div class="zama-modal-backdrop" id="zama-modal-backdrop">
        <div class="zama-modal" role="dialog" aria-modal="true" aria-label="Zama FHEVM Interactive Lab">
          <div class="zama-modal-header">
            <h3 class="zama-modal-title">${renderZamaIconSvg('lock', 18)} DodMono X • FHEVM Confidential Lab</h3>
            <button class="zama-top-btn" id="btn-zama-modal-close">✕ ${en ? 'Close' : 'Tutup'}</button>
          </div>
          <div class="zama-modal-tabs">
            <button class="zama-tab-btn ${this.activeTab === 'vickrey' ? 'is-active' : ''}" data-zama-tab="vickrey">
              1. ${en ? 'Sealed-Bid Vickrey FHE Auction' : 'Lelang Tertutup Vickrey FHE'}
            </button>
            <button class="zama-tab-btn ${this.activeTab === 'traps_vault' ? 'is-active' : ''}" data-zama-tab="traps_vault">
              2. ${en ? 'Shadow Traps & Mystery Vault' : 'Jebakan Rahasia & Brankas'}
            </button>
            <button class="zama-tab-btn ${this.activeTab === 'sepolia_erc7984' ? 'is-active' : ''}" data-zama-tab="sepolia_erc7984">
              3. ${en ? 'ERC-7984 cDOD & Sepolia Bridge' : 'ERC-7984 cDOD & Sepolia'}
            </button>
          </div>
          <div class="zama-modal-body">${bodyHtml}</div>
          <div class="zama-modal-disclaimer">${escapeHtml(ZAMA_DISCLAIMER)}</div>
        </div>
      </div>
    `;

    this.modalEl.querySelector('#btn-zama-modal-close')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.closeModal();
    });
    this.modalEl.querySelector('#zama-modal-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'zama-modal-backdrop') {
        this.closeModal();
      }
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-zama-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hooks.playClick();
        this.activeTab = btn.dataset.zamaTab as ZamaModalTab;
        this.renderModal();
      });
    });

    this.bindModalTabEvents(en);
  }

  private renderVickreyTab(en: boolean): string {
    const prop = getPropertyAt(this.labTileId);
    const zamaLabel = ZAMA_VAULT_TILE_LABELS[this.labTileId]?.name ?? prop?.name ?? `Tile #${this.labTileId}`;

    return `
      <div class="zama-alert is-gold">
        <b>${en ? 'Why this is impossible on a public blockchain:' : 'Mengapa ini mustahil di blockchain publik:'}</b>
        ${
          en
            ? 'All bids are encrypted as externalEuint64. Unaffordable bluffs are silently clamped to $0 via FHE.select (zero revert-oracle!). Only the winner & Vickrey 2nd-price clearing cost are decrypted via KMS FHE.checkSignatures — losing bids & the winner’s max bid stay encrypted FOREVER.'
            : 'Semua bid dienkripsi sebagai externalEuint64. Bluff melebihi saldo otomatis di-clamp ke $0 lewat FHE.select (tanpa revert-oracle!). Hanya pemenang & harga kliring Vickrey (harga ke-2 tertinggi) yang didekripsi lewat KMS — bid kalah & batas maks pemenang tetap terenkripsi SELAMANYA.'
        }
      </div>

      <div class="zama-grid-2">
        <div class="zama-panel">
          <h4>${renderZamaIconSvg('lock', 15)} ${en ? 'Configure Encrypted Bids ($15,000 cDOD each)' : 'Atur Bid Terenkripsi (Saldo $15.000 cDOD)'}</h4>
          <div class="zama-field-row">
            <label>${en ? 'Property Tile' : 'Petak Properti'}</label>
            <select class="zama-input" id="inp-lab-tile">
              <option value="38" ${this.labTileId === 38 ? 'selected' : ''}>#38 Cipher Citadel (Tokyo) — $3,200</option>
              <option value="40" ${this.labTileId === 40 ? 'selected' : ''}>#40 Mainnet Heights (Singapore) — $3,200</option>
              <option value="32" ${this.labTileId === 32 ? 'selected' : ''}>#32 cDOD Mint Spire (New York) — $2,800</option>
              <option value="12" ${this.labTileId === 12 ? 'selected' : ''}>#12 AllowThis Court (Jakarta) — $1,400</option>
            </select>
          </div>
          <div class="zama-field-row">
            <label>${en ? 'Reserve Price' : 'Harga Reservasi'}</label>
            <input class="zama-input" id="inp-lab-reserve" type="number" min="100" step="100" value="${this.labReserve}" />
          </div>
          <div class="zama-field-row">
            <label>Alice (${en ? 'Your Bid' : 'Bid Kamu'})</label>
            <input class="zama-input" id="inp-lab-alice" type="number" min="0" step="100" value="${this.labAliceBid}" />
          </div>
          <div class="zama-field-row">
            <label>Bob (Rival #1)</label>
            <input class="zama-input" id="inp-lab-bob" type="number" min="0" step="100" value="${this.labBobBid}" />
          </div>
          <div class="zama-field-row">
            <label>Charlie (Bluff &gt; $15K)</label>
            <input class="zama-input" id="inp-lab-charlie" type="number" min="0" step="500" value="${this.labCharlieBluff}" />
          </div>
          <div class="zama-field-row" style="margin-top:4px;">
            <button class="zama-btn zama-btn-gold" id="btn-run-vickrey" style="flex:1;">
              ${renderZamaIconSvg('spark', 14)} ${en ? 'Seal & Settle Homomorphically' : 'Enkripsi & Selesaikan Homomorfik'}
            </button>
          </div>
        </div>

        <div class="zama-panel">
          <h4>${renderZamaIconSvg('shield', 15)} ${en ? 'KMS Settlement & ACL Privacy Proof' : 'Hasil KMS & Bukti Privasi ACL'}</h4>
          ${
            this.labSettlement
              ? `
                <div class="zama-kv-table">
                  <span>Property</span><span>#${this.labSettlement.tileId} ${escapeHtml(zamaLabel)}</span>
                  <span>Winner</span><span style="color:#ffd208;font-weight:800;">${this.labSettlement.hasWinner ? escapeHtml(this.labSettlement.winnerName) : 'No Valid Bids'}</span>
                  <span>Vickrey Price</span><span style="color:#34d399;font-weight:800;">$${this.labSettlement.clearingPrice.toLocaleString()} cDOD (2nd Price!)</span>
                  <span>Losing Bids</span><span style="color:#ddd6fe;">PERMANENTLY ENCRYPTED 🔒</span>
                  <span>KMS Proof</span><span>${escapeHtml(shortHex(this.labSettlement.kmsProofHash, 14, 8))}</span>
                </div>
                <div class="zama-field-row" style="margin-top:6px;">
                  <button class="zama-btn zama-btn-danger" id="btn-test-acl-attack" style="flex:1;">
                    ${renderZamaIconSvg('lock', 13)} ${en ? 'Simulate Bob Attacking Alice’s Bid (ACL Test)' : 'Simulasi Serangan ACL oleh Bob'}
                  </button>
                </div>
                ${
                  this.labAclTestResult
                    ? `<div class="zama-alert ${this.labAclTestResult.denied ? 'is-denied' : ''}">${escapeHtml(this.labAclTestResult.text)}</div>`
                    : ''
                }
              `
              : `<div class="zama-code-block">// DodMonoConfidentialArena.sol
euint64 validBid = dodToken.clampAffordableBid(msg.sender, rawBid, reserve);
ebool beatsTop = FHE.and(FHE.gt(validBid, 0), FHE.gt(validBid, highestBid));
secondHighestBid = FHE.select(beatsTop, highestBid, ...);
highestBid = FHE.select(beatsTop, validBid, highestBid);
// ONLY (hasValidBid, winnerIndex, clearingPrice) made public!</div>`
          }
          <div class="zama-field-row" style="margin-top:auto;">
            <button class="zama-btn zama-btn-cyan" id="btn-practice-cipher-auction" style="flex:1;">
              ${en ? 'Play Cipher Auction Mini-Game' : 'Latihan Mini-Game Lelang Cipher'}
            </button>
            <button class="zama-btn" id="btn-practice-acl-keymaster" style="flex:1;">
              ${en ? 'Play ACL Keymaster Quiz' : 'Latihan Kuis ACL Keymaster'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderTrapsVaultTab(en: boolean): string {
    const ctx = this.hooks.getCurrentPlayerContext();
    const traps = this.coprocessor.getActiveTraps();
    const myCards = this.coprocessor.getPlayerVaultCards(ctx.playerId);
    const myBoxes = this.coprocessor.getPlayerMysteryBoxes(ctx.playerId);
    const myMission = this.coprocessor.getPlayerMission(ctx.playerId);
    const oddsLabel = MYSTERY_BOX_ODDS.map((o) => `${o.label} ${o.probabilityPct}% (+$${o.prizeCdod.toLocaleString()})`).join(' • ');

    return `
      <div class="zama-grid-2">
        <div class="zama-panel">
          <h4>${renderZamaIconSvg('trap', 15)} ${en ? 'Fog-of-War Encrypted Shadow Traps (euint8)' : 'Jebakan Bayangan Terenkripsi (euint8)'}</h4>
          <p style="margin:0;font-size:0.78rem;color:var(--zama-muted);">
            ${
              en
                ? 'Hide a secret trap on any Monopoly tile (1–40). Rivals only learn a 1-bit FHE.eq hit/miss when landing — misses NEVER expose your tile coordinate!'
                : 'Sembunyikan jebakan rahasia di petak Monopoly mana pun (1–40). Lawan hanya tahu 1-bit kena/meleset — meleset TIDAK membocorkan lokasi petakmu!'
            }
          </p>
          <div class="zama-field-row">
            <label>${en ? 'Secret Tile (1–40)' : 'Petak Rahasia (1–40)'}</label>
            <input class="zama-input" id="inp-trap-tile" type="number" min="2" max="40" value="${this.trapTileInput}" />
          </div>
          <div class="zama-field-row">
            <label>${en ? 'Hidden Bounty' : 'Bounty Rahasia'}</label>
            <input class="zama-input" id="inp-trap-bounty" type="number" min="500" max="2500" step="100" value="${this.trapBountyInput}" />
          </div>
          <button class="zama-btn zama-btn-gold" id="btn-arm-trap">
            ${renderZamaIconSvg('lock', 14)} ${en ? 'Encrypt & Arm Shadow Trap' : 'Enkripsi & Pasang Jebakan'}
          </button>

          <div style="border-top:1px solid rgba(148,163,184,0.16);padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:8px;">
            <div class="zama-field-row">
              <label>${en ? 'Test Rival Landing' : 'Uji Lawan Mendarat'}</label>
              <input class="zama-input" id="inp-probe-tile" type="number" min="1" max="40" value="${this.probeTileInput}" />
              <button class="zama-btn zama-btn-cyan" id="btn-probe-trap">FHE.eq Probe</button>
            </div>
            ${
              this.lastProbeFeedback
                ? `<div class="zama-alert ${this.lastProbeFeedback.hit ? 'is-denied' : ''}">${escapeHtml(this.lastProbeFeedback.text)}</div>`
                : ''
            }
            <div style="font-size:0.74rem;color:var(--zama-muted);font-family:var(--zama-mono);">
              ${
                traps.length === 0
                  ? 'No traps armed yet.'
                  : traps
                      .slice(0, 4)
                      .map(
                        (t: EncryptedTrapState) =>
                          `Trap #${t.trapId} (${escapeHtml(t.ownerName)}) • ${t.armed ? 'ARMED 🔒' : `SPRUNG on #${t.revealedTile}`} • ${shortHex(t.tileHandle, 10, 4)}`,
                      )
                      .join('<br/>')
              }
            </div>
          </div>
        </div>

        <div class="zama-panel">
          <h4>${renderZamaIconSvg('eye', 15)} ${en ? 'Private Mystery Vault Cards & Secret Mission' : 'Kartu Brankas Privat & Misi Rahasia'}</h4>
          <p style="margin:0;font-size:0.78rem;color:var(--zama-muted);">
            ${
              en
                ? 'Dealt via on-chain FHE.randEuint8() with owner-only ACL (FHE.allow). Decrypt privately via EIP-712 userDecrypt without revealing to opponents!'
                : 'Dibagikan via FHE.randEuint8() on-chain dengan ACL khusus pemilik (FHE.allow). Dekripsi secara privat lewat EIP-712 tanpa diketahui lawan!'
            }
          </p>
          <div class="zama-field-row">
            <button class="zama-btn zama-btn-cyan" id="btn-draw-vault-card" style="flex:1;">
              ${renderZamaIconSvg('spark', 14)} ${en ? 'Draw Private Card' : 'Tarik Kartu Privat'}
            </button>
            <button class="zama-btn zama-btn-gold" id="btn-open-mystery-box" style="flex:1;">
              ${renderZamaIconSvg('lock', 14)} ${en ? 'Open Mystery Box' : 'Buka Kotak Misteri'}
            </button>
            <button class="zama-btn" id="btn-decrypt-mission" style="flex:1;">
              ${renderZamaIconSvg('eye', 14)} ${en ? 'Secret Mission' : 'Misi Rahasia'}
            </button>
          </div>
          <div style="font-size:0.7rem;color:var(--zama-muted);font-family:var(--zama-mono);">
            Provable Odds: ${escapeHtml(oddsLabel)} — Result strictly private (owner ACL only)!
          </div>
          ${
            myBoxes.length > 0
              ? myBoxes
                  .slice(-2)
                  .reverse()
                  .map((b) => {
                    const tierInfo =
                      b.decryptedTier !== undefined
                        ? MYSTERY_BOX_ODDS.find((o) => o.tier === b.decryptedTier)
                        : null;
                    return `
                      <div class="zama-proof-card is-private">
                        <div class="zama-proof-row">
                          <span class="zama-op-tag">Mystery Box #${b.boxId}</span>
                          <span class="zama-privacy-tag is-secret">PROVABLE ODDS · PRIVATE RESULT 🔒</span>
                        </div>
                        ${
                          tierInfo && b.decryptedPayout !== undefined
                            ? `<div class="zama-proof-summary">🔓 <b style="color:${tierInfo.color};">${tierInfo.label} (${tierInfo.probabilityPct}%)</b> — Obliviously minted <b>+$${b.decryptedPayout.toLocaleString()} cDOD</b> (rivals denied ACL!)</div>`
                            : `<div class="zama-handle-box">payout: ${escapeHtml(shortHex(b.payoutHandle, 16, 6))}</div>
                               <button class="zama-btn zama-btn-gold" data-decrypt-box="${b.boxId}" style="padding:5px 10px;font-size:0.74rem;align-self:flex-start;">EIP-712 userDecrypt Prize</button>`
                        }
                      </div>
                    `;
                  })
                  .join('')
              : ''
          }
          ${
            this.decryptedMissionBanner
              ? `<div class="zama-alert is-gold">${escapeHtml(this.decryptedMissionBanner)}</div>`
              : myMission
                ? `<div class="zama-handle-box">Mission Cipher Handle: ${escapeHtml(shortHex(myMission.missionHandle, 18, 8))} (ACL: owner-only 🔒)</div>`
                : ''
          }
          <div style="display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;">
            ${
              myCards.length === 0
                ? `<div style="font-size:0.78rem;color:var(--zama-muted);">${en ? 'Draw a confidential euint8 Mystery Vault card to test owner-only userDecrypt.' : 'Tarik kartu Mystery Vault euint8 untuk menguji dekripsi privat.'}</div>`
                : myCards
                    .map((c) => {
                      const spec = c.decryptedCardId !== undefined ? MYSTERY_VAULT_CARDS[c.decryptedCardId] : null;
                      return `
                        <div class="zama-proof-card is-private">
                          <div class="zama-proof-row">
                            <span class="zama-op-tag">Vault Card #${c.holdId}</span>
                            <span class="zama-privacy-tag ${c.revealed ? 'is-public' : 'is-secret'}">${c.revealed ? 'REVEALED & CLAIMED ✓' : 'OWNER ACL 🔒'}</span>
                          </div>
                          ${
                            spec
                              ? `<div class="zama-proof-summary"><b>${escapeHtml(en ? spec.nameEn : spec.nameId)}</b> — ${escapeHtml(en ? spec.descEn : spec.descId)}</div>`
                              : `<div class="zama-handle-box">${escapeHtml(shortHex(c.cardHandle, 18, 8))}</div>`
                          }
                          <div class="zama-field-row">
                            ${
                              !spec
                                ? `<button class="zama-btn zama-btn-cyan" data-decrypt-card="${c.holdId}" style="padding:5px 10px;font-size:0.74rem;">EIP-712 userDecrypt</button>`
                                : !c.revealed
                                  ? `<button class="zama-btn zama-btn-gold" data-claim-card="${c.holdId}" style="padding:5px 10px;font-size:0.74rem;">KMS Reveal & Claim</button>`
                                  : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;
  }

  private renderSepoliaTab(en: boolean): string {
    const ctx = this.hooks.getCurrentPlayerContext();
    const balView = this.coprocessor.getBalanceView(ctx.playerId, ctx.playerId);

    return `
      <div class="zama-grid-2">
        <div class="zama-panel">
          <h4>${renderZamaIconSvg('wallet', 15)} ${en ? 'Ethereum Sepolia Wallet & ERC-7984 cDOD' : 'Dompet Sepolia & Token ERC-7984 cDOD'}</h4>
          <div class="zama-kv-table">
            <span>Network</span><span>Ethereum Sepolia (Chain ID ${SEPOLIA_CHAIN_ID})</span>
            <span>Wallet</span><span>${this.wallet.connected && this.wallet.address ? escapeHtml(shortHex(this.wallet.address, 10, 6)) : 'Not Connected (Sandbox Mode Active)'}</span>
            <span>cDOD Handle</span><span>${balView ? escapeHtml(shortHex(balView.balanceHandle, 14, 6)) : 'Start match to mint'}</span>
            <span>Your Balance</span><span style="color:#ffd208;font-weight:800;">${this.revealedBalanceSelf ? `$${ctx.money.toLocaleString()} cDOD 🔓` : '🔒 •••• cDOD (Masked)'}</span>
          </div>
          <div class="zama-field-row" style="margin-top:4px;">
            <button class="zama-btn zama-btn-gold" id="btn-connect-sepolia" ${this.walletBusy ? 'disabled' : ''}>
              ${renderZamaIconSvg('wallet', 14)} ${this.wallet.connected ? (en ? 'Reconnect Sepolia' : 'Hubungkan Ulang') : (en ? 'Connect Wallet (Sepolia)' : 'Hubungkan Dompet')}
            </button>
            <button class="zama-btn" id="btn-toggle-self-bal">
              ${renderZamaIconSvg('eye', 14)} ${this.revealedBalanceSelf ? (en ? 'Mask My cDOD' : 'Sembunyikan Saldo') : (en ? 'userDecrypt My cDOD' : 'Dekripsi Saldo')}
            </button>
          </div>
          <div class="zama-field-row">
            <button class="zama-btn zama-btn-cyan" id="btn-sepolia-faucet" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
              cDOD.faucetMint()
            </button>
            <button class="zama-btn" id="btn-sepolia-operator" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
              ERC7984.setOperator(Arena)
            </button>
          </div>
          <div style="border-top:1px solid rgba(148,163,184,0.16);padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:6px;">
            <div style="font-size:0.74rem;color:var(--zama-gold);font-weight:700;">
              ${en ? `Live Sepolia On-Chain Round (Match #${this.sepoliaMatchId})` : `Ronde On-Chain Sepolia (Match #${this.sepoliaMatchId})`}
            </div>
            <div class="zama-field-row">
              <button class="zama-btn zama-btn-gold" id="btn-sepolia-solo-match" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
                1. startSoloMatch()
              </button>
              <button class="zama-btn zama-btn-cyan" id="btn-sepolia-roll" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
                2. rollEncryptedDice()
              </button>
            </div>
            <div class="zama-field-row">
              <button class="zama-btn" id="btn-sepolia-mystery-box" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
                3. openMysteryBox()
              </button>
              <button class="zama-btn" id="btn-sepolia-draw-card" ${!this.wallet.connected || this.walletBusy ? 'disabled' : ''}>
                4. drawVaultCard()
              </button>
            </div>
          </div>
          ${
            this.walletMessage
              ? `<div class="zama-alert ${this.walletMessage.tone === 'err' ? 'is-denied' : this.walletMessage.tone === 'gold' ? 'is-gold' : ''}">
                  ${escapeHtml(this.walletMessage.text)}
                  ${
                    this.walletMessage.txHash
                      ? `<br/><a href="${escapeHtml(getSepoliaTxUrl(this.walletMessage.txHash))}" target="_blank" rel="noopener noreferrer" style="color:#ffd208;text-decoration:underline;font-family:var(--zama-mono);font-size:0.72rem;">View on Sepolia Etherscan ↗</a>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>

        <div class="zama-panel">
          <h4>${renderZamaIconSvg('shield', 15)} ${en ? 'Verified Zama Protocol Sepolia Infrastructure' : 'Infrastruktur Zama FHEVM Sepolia'}</h4>
          <div class="zama-kv-table">
            <span>Sepolia RPC</span><span>${this.infraStatus?.reachable ? `Block #${this.infraStatus.blockNumber?.toLocaleString()} ✓` : 'Offline / Fallback'}</span>
            <span>Zama ACL</span><span>${shortHex(ZAMA_SEPOLIA_INFRA.contracts.acl, 10, 6)} ${this.infraStatus?.aclDeployed ? '✓' : ''}</span>
            <span>FHEVM Executor</span><span>${shortHex(ZAMA_SEPOLIA_INFRA.contracts.fhevmExecutor, 10, 6)} ${this.infraStatus?.executorDeployed ? '✓' : ''}</span>
            <span>KMS Verifier</span><span>${shortHex(ZAMA_SEPOLIA_INFRA.contracts.kmsVerifier, 10, 6)} ${this.infraStatus?.kmsVerifierDeployed ? '✓' : ''}</span>
            <span>Relayer</span><span>${ZAMA_SEPOLIA_INFRA.relayerUrl}</span>
          </div>
          <div class="zama-field-row" style="margin-top:4px;">
            <label>cDOD Address</label>
            <input class="zama-input" id="inp-token-addr" value="${escapeHtml(this.wallet.tokenAddress)}" placeholder="0x..." />
          </div>
          <div class="zama-field-row">
            <label>Arena Address</label>
            <input class="zama-input" id="inp-arena-addr" value="${escapeHtml(this.wallet.arenaAddress)}" placeholder="0x..." />
          </div>
          <div class="zama-field-row">
            <button class="zama-btn" id="btn-save-addrs">${en ? 'Save & Verify Bytecode' : 'Simpan & Verifikasi'}</button>
            <button class="zama-btn zama-btn-cyan" id="btn-refresh-sepolia">${en ? 'Re-Probe Sepolia' : 'Cek Ulang Sepolia'}</button>
            ${
              this.wallet.arenaAddress !== ZERO_ADDRESS
                ? `<a class="zama-btn" href="${escapeHtml(getSepoliaAddressUrl(this.wallet.arenaAddress))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Etherscan ↗</a>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  private bindModalTabEvents(en: boolean): void {
    // Tab 1: Vickrey Simulator
    this.modalEl.querySelector('#btn-run-vickrey')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.labTileId = Number((this.modalEl.querySelector('#inp-lab-tile') as HTMLSelectElement)?.value || 38);
      this.labReserve = Math.max(100, Number((this.modalEl.querySelector('#inp-lab-reserve') as HTMLInputElement)?.value || 2000));
      this.labAliceBid = Math.max(0, Number((this.modalEl.querySelector('#inp-lab-alice') as HTMLInputElement)?.value || 5000));
      this.labBobBid = Math.max(0, Number((this.modalEl.querySelector('#inp-lab-bob') as HTMLInputElement)?.value || 3200));
      this.labCharlieBluff = Math.max(0, Number((this.modalEl.querySelector('#inp-lab-charlie') as HTMLInputElement)?.value || 50000));

      const zamaLabel = ZAMA_VAULT_TILE_LABELS[this.labTileId]?.name ?? `Tile #${this.labTileId}`;
      const aid = this.coprocessor.openSealedAuction(this.labTileId, zamaLabel, this.labReserve);
      const rAlice = this.coprocessor.submitSealedBid(aid, 'lab_alice', 'Alice', this.labAliceBid, 15000);
      this.coprocessor.submitSealedBid(aid, 'lab_bob', 'Bob', this.labBobBid, 15000);
      this.coprocessor.submitSealedBid(aid, 'lab_charlie', 'Charlie (Bluff)', this.labCharlieBluff, 15000);

      this.labAliceHandle = rAlice.bidHandle;
      this.labSettlement = this.coprocessor.finalizeAndSettleAuction(aid);
      this.labAclTestResult = null;
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-test-acl-attack')?.addEventListener('click', () => {
      this.hooks.playClick();
      if (!this.labAliceHandle) return;
      try {
        this.coprocessor.userDecrypt(this.labAliceHandle, 'lab_bob');
        this.labAclTestResult = { text: 'Unexpected leak!', denied: false };
      } catch (err) {
        this.labAclTestResult = {
          text: `BLOCKED BY ZAMA ACL ✓ — ${err instanceof Error ? err.message : String(err)}`,
          denied: true,
        };
      }
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-practice-cipher-auction')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.closeModal();
      this.hooks.onPracticeChallenge('cipher_auction');
    });
    this.modalEl.querySelector('#btn-practice-acl-keymaster')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.closeModal();
      this.hooks.onPracticeChallenge('acl_keymaster');
    });

    // Tab 2: Shadow Traps & Vault Cards
    this.modalEl.querySelector('#btn-arm-trap')?.addEventListener('click', () => {
      this.hooks.playClick();
      const ctx = this.hooks.getCurrentPlayerContext();
      this.trapTileInput = Math.max(2, Math.min(40, Number((this.modalEl.querySelector('#inp-trap-tile') as HTMLInputElement)?.value || 14)));
      this.trapBountyInput = Math.max(500, Math.min(2500, Number((this.modalEl.querySelector('#inp-trap-bounty') as HTMLInputElement)?.value || 1200)));
      const trap = this.coprocessor.armEncryptedTrap(ctx.playerId, ctx.playerName, this.trapTileInput, this.trapBountyInput);
      this.hooks.onToast(
        en
          ? `Shadow Trap #${trap.trapId} armed in ciphertext! Tile coordinate hidden from all rivals.`
          : `Jebakan Bayangan #${trap.trapId} aktif dalam ciphertext! Lokasi tersembunyi dari lawan.`,
        'gold',
      );
      this.renderTopbar();
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-probe-trap')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.probeTileInput = Math.max(1, Math.min(40, Number((this.modalEl.querySelector('#inp-probe-tile') as HTMLInputElement)?.value || 8)));
      const results = this.coprocessor.probeTrapsAtTile('rival_probe_sim', 'Rival Bot', this.probeTileInput);
      if (results.length === 0) {
        this.lastProbeFeedback = {
          text: en ? 'Arm at least 1 Shadow Trap above first!' : 'Pasang minimal 1 Jebakan Bayangan terlebih dahulu!',
          hit: false,
        };
      } else {
        const hit = results.find((r) => r.hit);
        this.lastProbeFeedback = hit
          ? {
              text: `HIT! Tile #${this.probeTileInput} triggered Trap #${hit.trapId} — oblivious $${hit.bountyPaid.toLocaleString()} cDOD bounty transferred!`,
              hit: true,
            }
          : {
              text: `MISS on Tile #${this.probeTileInput}: 1-bit FHE.eq = false. Real trapped tile stays 100% encrypted & armed!`,
              hit: false,
            };
      }
      this.renderTopbar();
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-draw-vault-card')?.addEventListener('click', () => {
      this.hooks.playClick();
      const ctx = this.hooks.getCurrentPlayerContext();
      this.coprocessor.drawMysteryVaultCard(ctx.playerId, ctx.playerName);
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-open-mystery-box')?.addEventListener('click', () => {
      this.hooks.playClick();
      const ctx = this.hooks.getCurrentPlayerContext();
      this.coprocessor.openConfidentialMysteryBox(ctx.playerId, ctx.playerName);
      this.renderModal();
    });

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-decrypt-box]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hooks.playClick();
        const ctx = this.hooks.getCurrentPlayerContext();
        const boxId = Number(btn.dataset.decryptBox);
        this.coprocessor.decryptOwnMysteryBox(boxId, ctx.playerId);
        this.renderModal();
      });
    });

    this.modalEl.querySelector('#btn-decrypt-mission')?.addEventListener('click', () => {
      this.hooks.playClick();
      const ctx = this.hooks.getCurrentPlayerContext();
      if (!this.coprocessor.getPlayerMission(ctx.playerId)) {
        this.coprocessor.assignSecretMission(ctx.playerId, ctx.playerName, Math.floor(Math.random() * 4));
      }
      const { missionId } = this.coprocessor.decryptOwnMission(ctx.playerId);
      const spec = SECRET_MISSION_CATALOG[missionId] ?? SECRET_MISSION_CATALOG[0];
      this.decryptedMissionBanner = `🔓 EIP-712 userDecrypt: [${en ? spec.nameEn : spec.nameId}] — ${en ? spec.descEn : spec.descId} (+$${spec.rewardCdod.toLocaleString()} cDOD)`;
      this.renderModal();
    });

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-decrypt-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hooks.playClick();
        const ctx = this.hooks.getCurrentPlayerContext();
        const holdId = Number(btn.dataset.decryptCard);
        this.coprocessor.decryptOwnVaultCard(holdId, ctx.playerId);
        this.renderModal();
      });
    });

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hooks.playClick();
        const ctx = this.hooks.getCurrentPlayerContext();
        const holdId = Number(btn.dataset.claimCard);
        const { cardId } = this.coprocessor.revealAndClaimVaultCard(holdId, ctx.playerId);
        const spec = MYSTERY_VAULT_CARDS[cardId];
        this.hooks.onToast(`KMS Verified Vault Card: ${en ? spec.nameEn : spec.nameId}!`, 'gold');
        this.renderModal();
      });
    });

    // Tab 3: Sepolia Wallet & ERC-7984
    this.modalEl.querySelector('#btn-connect-sepolia')?.addEventListener('click', async () => {
      this.hooks.playClick();
      this.walletBusy = true;
      this.walletMessage = null;
      this.renderModal();
      try {
        this.wallet = await connectSepoliaWallet(this.wallet.arenaAddress, this.wallet.tokenAddress);
        this.walletMessage = {
          text: `Connected ${this.wallet.providerName} on Ethereum Sepolia (${shortHex(this.wallet.address ?? '', 8, 6)})!`,
          tone: 'ok',
        };
      } catch (err) {
        this.walletMessage = {
          text: err instanceof Error ? err.message : String(err),
          tone: 'err',
        };
      } finally {
        this.walletBusy = false;
        this.renderTopbar();
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-toggle-self-bal')?.addEventListener('click', () => {
      this.hooks.playClick();
      this.revealedBalanceSelf = !this.revealedBalanceSelf;
      const ctx = this.hooks.getCurrentPlayerContext();
      const bal = this.coprocessor.getBalanceView(ctx.playerId, ctx.playerId);
      if (this.revealedBalanceSelf && bal) {
        try {
          this.coprocessor.userDecrypt(bal.balanceHandle, ctx.playerId);
        } catch {
          // Handle not initialized yet
        }
      }
      this.renderModal();
    });

    this.modalEl.querySelector('#btn-sepolia-faucet')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const txHash = await sendSepoliaFaucetMintTx(this.wallet.tokenAddress, this.wallet.address);
        this.walletMessage = {
          text: `Sent cDOD.faucetMint() tx: ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-sepolia-operator')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const txHash = await sendSepoliaSetOperatorTx(
          this.wallet.tokenAddress,
          this.wallet.arenaAddress,
          this.wallet.address,
        );
        this.walletMessage = {
          text: `Authorized Arena ERC-7984 operator tx: ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-sepolia-solo-match')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const nextId = await readSepoliaNextMatchId(this.wallet.arenaAddress).catch(() => this.sepoliaMatchId);
        const txHash = await sendSepoliaStartSoloMatchTx(this.wallet.arenaAddress, this.wallet.address, 15_000);
        this.sepoliaMatchId = Math.max(1, nextId);
        this.walletMessage = {
          text: `Started Solo Sepolia Match #${this.sepoliaMatchId} (ERC-7984 + Secret Mission): ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-sepolia-roll')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const txHash = await sendSepoliaRollDiceTx(this.wallet.arenaAddress, this.wallet.address, this.sepoliaMatchId);
        this.walletMessage = {
          text: `Rolled FHE.randEuint8() dice on Match #${this.sepoliaMatchId}: ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-sepolia-mystery-box')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const txHash = await sendSepoliaOpenMysteryBoxTx(
          this.wallet.arenaAddress,
          this.wallet.address,
          this.sepoliaMatchId,
        );
        this.walletMessage = {
          text: `Opened Confidential Mystery Box on Match #${this.sepoliaMatchId}: ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-sepolia-draw-card')?.addEventListener('click', async () => {
      if (!this.wallet.address) return;
      this.hooks.playClick();
      this.walletBusy = true;
      this.renderModal();
      try {
        const txHash = await sendSepoliaDrawCardTx(this.wallet.arenaAddress, this.wallet.address, this.sepoliaMatchId);
        this.walletMessage = {
          text: `Dealt Private Mystery Vault Card on Match #${this.sepoliaMatchId}: ${shortHex(txHash, 14, 8)}`,
          tone: 'gold',
          txHash,
        };
      } catch (err) {
        this.walletMessage = { text: err instanceof Error ? err.message : String(err), tone: 'err' };
      } finally {
        this.walletBusy = false;
        this.renderModal();
      }
    });

    this.modalEl.querySelector('#btn-save-addrs')?.addEventListener('click', async () => {
      this.hooks.playClick();
      const tAddr = ((this.modalEl.querySelector('#inp-token-addr') as HTMLInputElement)?.value || '').trim();
      const aAddr = ((this.modalEl.querySelector('#inp-arena-addr') as HTMLInputElement)?.value || '').trim();
      if (!isValidEthAddress(tAddr) || !isValidEthAddress(aAddr)) {
        this.walletMessage = { text: 'Enter valid 0x Ethereum Sepolia addresses.', tone: 'err' };
        this.renderModal();
        return;
      }
      this.wallet.tokenAddress = tAddr;
      this.wallet.arenaAddress = aAddr;
      try {
        localStorage.setItem(DEPLOY_STORAGE_KEY, JSON.stringify({ tokenAddress: tAddr, arenaAddress: aAddr }));
      } catch {
        // Ignore
      }
      this.walletMessage = {
        text:
          tAddr === ZERO_ADDRESS || aAddr === ZERO_ADDRESS
            ? 'Saved default placeholder addresses (Sandbox mode active).'
            : 'Saved custom Sepolia addresses — probing bytecode…',
        tone: 'ok',
      };
      await this.refreshSepoliaInfra();
    });

    this.modalEl.querySelector('#btn-refresh-sepolia')?.addEventListener('click', () => {
      this.hooks.playClick();
      void this.refreshSepoliaInfra();
    });
  }
}
