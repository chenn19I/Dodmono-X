import {
  ITEM_META,
  MARKET_EVENT_META,
  PLAYER_COLORS,
  PROPERTIES,
  PROPERTY_GROUPS,
  TILES,
  computeNetWorth,
  formatMoney,
  formatMoneyShort,
  getActiveMarketEventId,
  getEffectiveHouseCost,
  getItemDirectCost,
  getPlayerShopCost,
  getPropertiesInGroup,
  getPropertyAt,
  getScenicName,
  getTaxAt,
  ownsFullGroup,
  type GameState,
  type ItemType,
  type PawnId,
  type PendingTradeOffer,
  type Player,
  type PlayerColorId,
  type PropertyDef,
} from '@doodle-dash/shared';
import { renderItemSvg, renderPawnAvatarSvg, renderUiIconSvg } from '../challenges/doodleIcons.js';
import { getItemMeta, getTileKindLabel, type AppLanguage } from '../i18n/translations.js';

export interface TradeDraftState {
  targetId: string;
  offerCash: number;
  offerTiles: number[];
  offerJailCards: number;
  requestCash: number;
  requestTiles: number[];
  requestJailCards: number;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch),
  );
}

function miniPawn(p: Player, size = 22): string {
  return renderPawnAvatarSvg(p.pawn as PawnId, PLAYER_COLORS[p.color as PlayerColorId].hex, size, p.accessory ?? 'none');
}

function groupHasAnyHouses(state: GameState, prop: PropertyDef): boolean {
  if (prop.kind !== 'street' || !prop.groupId) return false;
  return getPropertiesInGroup(prop.groupId).some((p) => (state.properties[p.tileId]?.houses ?? 0) > 0);
}

function renderDeedHeaderColor(prop: PropertyDef): { bg: string; badge: string } {
  if (prop.kind === 'street' && prop.groupId) {
    const g = PROPERTY_GROUPS[prop.groupId];
    return { bg: g?.hex ?? '#B69CFF', badge: g?.name ?? 'Properti' };
  }
  if (prop.kind === 'rail') return { bg: '#7CC6FE', badge: 'Stasiun Kereta' };
  return { bg: '#FFD166', badge: 'Perusahaan Utilitas' };
}

function renderDeedRentTable(prop: PropertyDef, en: boolean): string {
  if (prop.kind === 'street') {
    const t = prop.rentTable ?? [0, 0, 0, 0, 0, 0];
    return `
      <div class="deed-rent-table tabular-num">
        <div class="deed-rent-row"><span>${en ? 'Base Rent' : 'Sewa Dasar'}</span><b>${formatMoney(t[0])}</b></div>
        <div class="deed-rent-row"><span>${en ? 'Full Color Set (2x)' : '1 Grup Penuh (2x)'}</span><b>${formatMoney(t[0] * 2)}</b></div>
        <div class="deed-rent-row"><span>${en ? '1 House' : '1 Rumah'}</span><b>${formatMoney(t[1])}</b></div>
        <div class="deed-rent-row"><span>${en ? '2 Houses' : '2 Rumah'}</span><b>${formatMoney(t[2])}</b></div>
        <div class="deed-rent-row"><span>${en ? '3 Houses' : '3 Rumah'}</span><b>${formatMoney(t[3])}</b></div>
        <div class="deed-rent-row"><span>${en ? '4 Houses' : '4 Rumah'}</span><b>${formatMoney(t[4])}</b></div>
        <div class="deed-rent-row is-hotel"><span>🏨 ${en ? 'Hotel' : 'Hotel'}</span><b>${formatMoney(t[5])}</b></div>
        <div class="deed-rent-meta">
          <span>${en ? 'Build Cost' : 'Biaya Rumah'}: <b>${formatMoney(prop.houseCost ?? 0)}</b></span>
          <span>${en ? 'Mortgage' : 'Hipotek'}: <b>${formatMoney(Math.floor(prop.price / 2))}</b></span>
        </div>
      </div>
    `;
  }
  if (prop.kind === 'rail') {
    const t = prop.rentTable ?? [2500, 5000, 10000, 20000];
    return `
      <div class="deed-rent-table tabular-num">
        <div class="deed-rent-row"><span>1 ${en ? 'Station' : 'Stasiun'}</span><b>${formatMoney(t[0])}</b></div>
        <div class="deed-rent-row"><span>2 ${en ? 'Stations' : 'Stasiun'}</span><b>${formatMoney(t[1])}</b></div>
        <div class="deed-rent-row"><span>3 ${en ? 'Stations' : 'Stasiun'}</span><b>${formatMoney(t[2])}</b></div>
        <div class="deed-rent-row is-hotel"><span>4 ${en ? 'Stations' : 'Stasiun'}</span><b>${formatMoney(t[3])}</b></div>
        <div class="deed-rent-meta"><span>${en ? 'Mortgage' : 'Hipotek'}: <b>${formatMoney(Math.floor(prop.price / 2))}</b></span></div>
      </div>
    `;
  }
  return `
    <div class="deed-rent-table tabular-num">
      <div class="deed-rent-row"><span>1 ${en ? 'Utility' : 'Perusahaan'}</span><b>40× ${en ? 'Dice' : 'Dadu'}</b></div>
      <div class="deed-rent-row"><span>2 ${en ? 'Utilities' : 'Perusahaan'}</span><b>100× ${en ? 'Dice' : 'Dadu'}</b></div>
      <div class="deed-rent-row"><span>3 ${en ? 'Utilities' : 'Perusahaan'}</span><b>160× ${en ? 'Dice' : 'Dadu'}</b></div>
      <div class="deed-rent-row is-hotel"><span>4 ${en ? 'Utilities' : 'Perusahaan'}</span><b>220× ${en ? 'Dice' : 'Dadu'}</b></div>
      <div class="deed-rent-meta"><span>${en ? 'Mortgage' : 'Hipotek'}: <b>${formatMoney(Math.floor(prop.price / 2))}</b></span></div>
    </div>
  `;
}

export function renderBuyDecisionModal(
  state: GameState,
  localPlayerId: string | null,
  isSpectator: boolean,
  lang: AppLanguage,
): string {
  if (state.phase !== 'BUY_DECISION') return '';
  const activeId = state.turnOrder[state.currentTurnIndex];
  const buyer = state.players.find((p) => p.id === activeId);
  if (!buyer || isSpectator || buyer.id !== localPlayerId || buyer.isBot) return '';

  const prop = getPropertyAt(buyer.position);
  if (!prop) return '';

  const en = lang === 'en';
  const { bg, badge } = renderDeedHeaderColor(prop);
  const canAfford = buyer.money >= prop.price;
  const groupOwned = prop.groupId
    ? getPropertiesInGroup(prop.groupId).filter((g) => state.properties[g.tileId]?.ownerId === buyer.id).length
    : 0;
  const groupTotal = prop.groupId ? getPropertiesInGroup(prop.groupId).length : 0;

  return `
    <div class="challenge-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-deed-modal">
        <div class="deed-banner" style="background:${bg}">
          <span class="deed-kicker">${escapeHtml(badge)} • ${en ? 'Tile' : 'Petak'} #${prop.tileId}</span>
          <h2 class="deed-title">${escapeHtml(prop.name)}</h2>
        </div>
        ${
          prop.groupId
            ? `<div class="deed-set-pill tabular-num">${en ? 'Your Set Progress' : 'Koleksi Grup'}: <b>${groupOwned}/${groupTotal}</b></div>`
            : ''
        }
        ${renderDeedRentTable(prop, en)}
        <div class="deed-balance-preview tabular-num">
          <span>${en ? 'Price' : 'Harga'}: <b>${formatMoney(prop.price)}</b></span>
          <span>${en ? 'Cash After' : 'Sisa Uang'}: <b style="color:${canAfford ? '#0D7F58' : '#C82333'}">${formatMoney(buyer.money - prop.price)}</b></span>
        </div>
        <div class="deed-action-row">
          <button class="doodle-btn doodle-btn-mint" style="flex:1.25" id="btn-buy-prop-yes" data-tile="${prop.tileId}" ${!canAfford ? 'disabled' : ''}>
            ${canAfford ? (en ? `Buy ${formatMoneyShort(prop.price)}` : `Beli ${formatMoneyShort(prop.price)}`) : (en ? 'Not Enough Cash' : 'Uang Kurang')}
          </button>
          <button class="doodle-btn doodle-btn-yellow" style="flex:1" id="btn-buy-prop-no" data-tile="${prop.tileId}">
            🔨 ${en ? 'Auction!' : 'Lelang!'}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderAuctionModal(
  state: GameState,
  localPlayerId: string | null,
  isSpectator: boolean,
  lang: AppLanguage,
): string {
  if (state.phase !== 'AUCTION' || !state.activeAuction) return '';
  const auc = state.activeAuction;
  const prop = getPropertyAt(auc.tileId);
  if (!prop) return '';

  const en = lang === 'en';
  const { bg, badge } = renderDeedHeaderColor(prop);
  const leader = auc.currentLeaderId ? state.players.find((p) => p.id === auc.currentLeaderId) : null;
  const actor = state.players.find((p) => p.id === auc.nextActorId);
  const me = localPlayerId ? state.players.find((p) => p.id === localPlayerId) : null;
  const isMyTurn = Boolean(!isSpectator && me && !me.bankrupt && auc.nextActorId === me.id && !actor?.isBot);
  const minBid = auc.currentBid + auc.minStep;

  const quickSteps = [0, 200, 500, 1000];

  return `
    <div class="challenge-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-deed-modal">
        <div class="deed-banner" style="background:${bg}">
          <span class="deed-kicker">🔨 ${en ? 'LIVE AUCTION' : 'LELANG LANGSUNG'} • ${escapeHtml(badge)}</span>
          <h2 class="deed-title">${escapeHtml(prop.name)} (#${prop.tileId})</h2>
        </div>

        <div class="auction-status-box tabular-num">
          <div class="auction-price-main">
            <small>${en ? 'Current Bid' : 'Penawaran Saat Ini'}</small>
            <strong>${auc.currentBid > 0 ? formatMoney(auc.currentBid) : en ? 'No Bids Yet' : 'Belum Ada Bid'}</strong>
            <small style="opacity:0.75">${en ? 'Market Value' : 'Harga Normal'}: ${formatMoney(prop.price)}</small>
          </div>
          <div class="auction-leader-box">
            <small>${en ? 'Highest Bidder' : 'Penawar Tertinggi'}</small>
            ${
              leader
                ? `<div class="ui-ico-row">${miniPawn(leader, 26)}<b>${escapeHtml(leader.name)}</b></div>`
                : `<span style="opacity:0.65">—</span>`
            }
          </div>
        </div>

        <div class="auction-turn-banner">
          ${
            isMyTurn
              ? `<b>⚡ ${en ? 'Your turn to bid or pass!' : 'Giliranmu menawar atau mundur!'}</b>`
              : `<span>${en ? 'Waiting for' : 'Menunggu giliran'}: ${actor ? miniPawn(actor, 20) : ''} <b>${escapeHtml(actor?.name ?? '')}</b></span>`
          }
        </div>

        <div class="auction-players-row">
          ${state.turnOrder
            .map((pid) => {
              const p = state.players.find((x) => x.id === pid);
              if (!p || p.bankrupt) return '';
              const passed = auc.passedIds.includes(pid);
              const isLead = auc.currentLeaderId === pid;
              const isNext = auc.nextActorId === pid;
              return `<span class="auction-player-chip ${passed ? 'is-passed' : ''} ${isLead ? 'is-lead' : ''} ${isNext ? 'is-next' : ''}">${miniPawn(p, 18)} ${escapeHtml(p.name)}${passed ? (en ? ' (Pass)' : ' (Lewat)') : isLead ? ' ★' : ''}</span>`;
            })
            .join('')}
        </div>

        ${
          isMyTurn && me
            ? `<div class="auction-controls">
                 <div class="auction-quick-grid">
                   ${quickSteps
                     .map((extra) => {
                       const bidVal = minBid + extra;
                       const canBid = me.money >= bidVal;
                       return `<button class="doodle-btn doodle-btn-mint" data-auc-bid="${bidVal}" ${!canBid ? 'disabled' : ''}>${formatMoneyShort(bidVal)}</button>`;
                     })
                     .join('')}
                 </div>
                 <button class="doodle-btn doodle-btn-pink" id="btn-auc-pass" style="width:100%">
                   ${en ? 'Pass Auction' : 'Mundur dari Lelang'}
                 </button>
               </div>`
            : `<div class="subtitle">${en ? 'Cash in hand' : 'Uang kamu'}: <b>${formatMoney(me?.money ?? 0)}</b></div>`
        }
      </div>
    </div>
  `;
}

export function renderIncomingTradeModal(
  state: GameState,
  trade: PendingTradeOffer,
  localPlayerId: string | null,
  lang: AppLanguage,
): string {
  const proposer = state.players.find((p) => p.id === trade.proposerId);
  const target = state.players.find((p) => p.id === trade.targetId);
  if (!proposer || !target) return '';

  const en = lang === 'en';
  const isTarget = localPlayerId === target.id && !target.isBot;
  const isProposer = localPlayerId === proposer.id && !proposer.isBot;

  const renderAssetSummary = (cash: number, tiles: number[], jailCards: number) => {
    const rows: string[] = [];
    if (cash > 0) rows.push(`<div class="trade-asset-pill is-cash">💵 ${formatMoney(cash)}</div>`);
    if (jailCards > 0) rows.push(`<div class="trade-asset-pill">🔑 ${jailCards}× ${en ? 'Jail Free' : 'Bebas Penjara'}</div>`);
    for (const tid of tiles) {
      const prop = getPropertyAt(tid);
      const groupHex = prop?.groupId ? PROPERTY_GROUPS[prop.groupId]?.hex : '#7CC6FE';
      const ps = state.properties[tid];
      rows.push(
        `<div class="trade-asset-pill"><span class="trade-color-dot" style="background:${groupHex}"></span>#${tid} ${escapeHtml(prop?.name ?? `Petak ${tid}`)}${ps?.mortgaged ? ' (H)' : ''}</div>`,
      );
    }
    if (rows.length === 0) rows.push(`<div style="opacity:0.6;font-size:0.84rem">${en ? 'Nothing' : 'Kosong'}</div>`);
    return rows.join('');
  };

  return `
    <div class="challenge-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-trade-modal">
        <h2 class="modal-heading">🤝 ${en ? 'Trade Proposal' : 'Tawaran Trade Properti'}</h2>
        <div class="trade-split-grid">
          <div class="trade-col-card">
            <div class="trade-col-head">${miniPawn(proposer, 22)} <b>${escapeHtml(proposer.name)}</b> <small>${en ? 'Offers' : 'Memberi'}</small></div>
            <div class="trade-asset-list">${renderAssetSummary(trade.offerCash, trade.offerTiles, trade.offerJailCards)}</div>
          </div>
          <div class="trade-swap-arrow">⇄</div>
          <div class="trade-col-card">
            <div class="trade-col-head">${miniPawn(target, 22)} <b>${escapeHtml(target.name)}</b> <small>${en ? 'Gives' : 'Menukar'}</small></div>
            <div class="trade-asset-list">${renderAssetSummary(trade.requestCash, trade.requestTiles, trade.requestJailCards)}</div>
          </div>
        </div>
        ${
          isTarget
            ? `<div class="deed-action-row">
                 <button class="doodle-btn doodle-btn-mint" style="flex:1" id="btn-trade-accept">${renderUiIconSvg('check', 16)} ${en ? 'Accept Deal!' : 'Setuju Deal!'}</button>
                 <button class="doodle-btn doodle-btn-pink" style="flex:1" id="btn-trade-decline">${en ? 'Decline' : 'Tolak'}</button>
               </div>`
            : isProposer
              ? `<div class="subtitle">${en ? `Waiting for ${target.name} to respond...` : `Menunggu jawaban dari ${target.name}...`}</div>
                 <button class="doodle-btn doodle-btn-pink" id="btn-trade-decline">${en ? 'Cancel Proposal' : 'Batalkan Tawaran'}</button>`
              : `<div class="subtitle">${en ? `${proposer.name} offered a deal to ${target.name}` : `${proposer.name} sedang negosiasi dengan ${target.name}`}</div>`
        }
      </div>
    </div>
  `;
}

export function renderTradeComposerModal(
  state: GameState,
  proposer: Player,
  draft: TradeDraftState,
  lang: AppLanguage,
): string {
  const en = lang === 'en';
  const rivals = state.players.filter((p) => p.id !== proposer.id && !p.bankrupt);
  if (rivals.length === 0) return '';
  const target = rivals.find((r) => r.id === draft.targetId) ?? rivals[0];

  const myTradable = PROPERTIES.filter((p) => {
    const ps = state.properties[p.tileId];
    return ps?.ownerId === proposer.id && !groupHasAnyHouses(state, p);
  });
  const theirTradable = PROPERTIES.filter((p) => {
    const ps = state.properties[p.tileId];
    return ps?.ownerId === target.id && !groupHasAnyHouses(state, p);
  });

  const renderTileCheckboxes = (list: readonly PropertyDef[], selected: number[], side: 'offer' | 'request') => {
    if (list.length === 0) {
      return `<div style="font-size:0.8rem;opacity:0.7">${en ? 'No unbuilt properties' : 'Belum ada properti bebas rumah'}</div>`;
    }
    return list
      .map((prop) => {
        const checked = selected.includes(prop.tileId);
        const hex = prop.groupId ? PROPERTY_GROUPS[prop.groupId]?.hex ?? '#7CC6FE' : prop.kind === 'rail' ? '#7CC6FE' : '#FFD166';
        const ps = state.properties[prop.tileId];
        return `
          <label class="trade-check-item ${checked ? 'is-checked' : ''}">
            <input type="checkbox" data-trade-tile-side="${side}" value="${prop.tileId}" ${checked ? 'checked' : ''} />
            <span class="trade-color-dot" style="background:${hex}"></span>
            <span>#${prop.tileId} ${escapeHtml(prop.name)}${ps?.mortgaged ? ' (H)' : ''}</span>
            <small>${formatMoneyShort(prop.price)}</small>
          </label>
        `;
      })
      .join('');
  };

  const nonEmpty =
    draft.offerCash > 0 ||
    draft.offerTiles.length > 0 ||
    draft.offerJailCards > 0 ||
    draft.requestCash > 0 ||
    draft.requestTiles.length > 0 ||
    draft.requestJailCards > 0;

  return `
    <div class="challenge-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-trade-modal">
        <div class="studio-header">
          <h2 class="modal-heading" style="margin:0">🤝 ${en ? 'Negotiate Trade' : 'Ajukan Trade'}</h2>
          <button class="doodle-btn" id="btn-close-trade-composer" style="min-height:36px;padding:4px 10px">✕</button>
        </div>

        <div class="trade-target-picker">
          <small><b>${en ? 'Partner:' : 'Pilih Lawan:'}</b></small>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${rivals
              .map(
                (r) => `<button class="doodle-btn ${r.id === target.id ? 'doodle-btn-blue' : ''}" data-trade-target="${r.id}" style="min-height:34px;padding:4px 9px;font-size:0.84rem">${miniPawn(r, 18)} ${escapeHtml(r.name)} (${formatMoneyShort(r.money)})</button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="trade-split-grid">
          <div class="trade-col-card">
            <div class="trade-col-head"><b>${en ? 'You Offer' : 'Kamu Beri'}</b> <small class="tabular-num">${formatMoney(proposer.money)}</small></div>
            <div class="trade-cash-bar tabular-num">
              <span>💵 ${formatMoney(draft.offerCash)}</span>
              <div class="trade-cash-btns">
                <button class="doodle-btn" data-trade-cash="offer:200">+200</button>
                <button class="doodle-btn" data-trade-cash="offer:500">+500</button>
                <button class="doodle-btn" data-trade-cash="offer:1000">+1rb</button>
                <button class="doodle-btn" data-trade-cash="offer:0">0</button>
              </div>
            </div>
            ${
              proposer.jailFreeCards > 0
                ? `<label class="trade-check-item"><input type="checkbox" id="chk-offer-jail" ${draft.offerJailCards > 0 ? 'checked' : ''}/> 🔑 ${en ? 'Jail Free Card' : 'Kartu Bebas Penjara'}</label>`
                : ''
            }
            <div class="trade-tiles-scroll">${renderTileCheckboxes(myTradable, draft.offerTiles, 'offer')}</div>
          </div>

          <div class="trade-swap-arrow">⇄</div>

          <div class="trade-col-card">
            <div class="trade-col-head"><b>${en ? 'You Request' : 'Kamu Minta'}</b> <small class="tabular-num">${formatMoney(target.money)}</small></div>
            <div class="trade-cash-bar tabular-num">
              <span>💵 ${formatMoney(draft.requestCash)}</span>
              <div class="trade-cash-btns">
                <button class="doodle-btn" data-trade-cash="request:200">+200</button>
                <button class="doodle-btn" data-trade-cash="request:500">+500</button>
                <button class="doodle-btn" data-trade-cash="request:1000">+1rb</button>
                <button class="doodle-btn" data-trade-cash="request:0">0</button>
              </div>
            </div>
            ${
              target.jailFreeCards > 0
                ? `<label class="trade-check-item"><input type="checkbox" id="chk-request-jail" ${draft.requestJailCards > 0 ? 'checked' : ''}/> 🔑 ${en ? 'Jail Free Card' : 'Kartu Bebas Penjara'}</label>`
                : ''
            }
            <div class="trade-tiles-scroll">${renderTileCheckboxes(theirTradable, draft.requestTiles, 'request')}</div>
          </div>
        </div>

        <div class="deed-action-row">
          <button class="doodle-btn" id="btn-close-trade-composer-2" style="flex:0.8">${en ? 'Cancel' : 'Batal'}</button>
          <button class="doodle-btn doodle-btn-primary" id="btn-submit-trade" style="flex:1.4" ${!nonEmpty ? 'disabled' : ''}>
            🤝 ${en ? 'Send Trade Offer' : 'Kirim Tawaran Trade'}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderTacticalShopModal(
  state: GameState,
  me: Player | null,
  isMyTurnBegin: boolean,
  lang: AppLanguage,
): string {
  if (!me) return '';
  const en = lang === 'en';
  const mysteryCost = getPlayerShopCost(me.pawn, state.rulePreset);
  const directCost = getItemDirectCost(me.pawn, state.rulePreset);
  const bagFull = me.items.length >= 2;
  const canRandom = isMyTurnBegin && !bagFull && me.money >= mysteryCost;
  const canDirect = isMyTurnBegin && !bagFull && me.money >= directCost;
  const allItems = Object.keys(ITEM_META) as ItemType[];

  return `
    <div class="challenge-backdrop" id="shop-modal-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-shop-modal">
        <div class="studio-header">
          <div>
            <h2 class="modal-heading" style="margin:0">${renderUiIconSvg('shop', 20)} <span>${en ? 'Doodle Tactical Shop' : 'Toko Item Doodle'}</span></h2>
            <small class="tabular-num">${en ? 'Cash' : 'Tunai'}: <b>${formatMoney(me.money)}</b> • ${en ? 'Bag' : 'Tas'}: <b>${me.items.length}/2</b>${me.pawn === 'dino' ? (en ? ' • Dino -Rp1K Discount!' : ' • Diskon Dino -Rp1K!') : ''}</small>
          </div>
          <button class="doodle-btn" id="btn-close-shop" style="min-height:36px;padding:4px 10px">✕</button>
        </div>

        <button class="doodle-btn doodle-btn-yellow shop-mystery-card" id="btn-shop-buy-random" ${!canRandom ? 'disabled' : ''}>
          <span class="shop-mystery-left">
            ${renderItemSvg('surprise', 28)}
            <span>
              <b>${en ? 'Mystery Box Spin' : 'Kotak Gacha Misteri'}</b>
              <small style="display:block;font-weight:400;opacity:0.8">${en ? '1 random tactical item from 8 choices' : '1 item taktis acak dari 8 pilihan'}</small>
            </span>
          </span>
          <span class="shop-price-pill tabular-num">${formatMoneyShort(mysteryCost)}</span>
        </button>

        <div style="font-size:0.82rem;font-weight:700;opacity:0.82">
          ${en ? `Or hand-pick an exact item (${formatMoney(directCost)}):` : `Atau pilih item spesifik (${formatMoney(directCost)}):`}
        </div>

        <div class="shop-items-grid">
          ${allItems
            .map((id) => {
              const meta = getItemMeta(id, lang);
              return `
                <button class="shop-item-card" data-shop-pick="${id}" ${!canDirect ? 'disabled' : ''}>
                  <div class="shop-item-head">
                    ${renderItemSvg(id, 24)}
                    <span class="shop-item-price tabular-num">${formatMoneyShort(directCost)}</span>
                  </div>
                  <div class="shop-item-name">${escapeHtml(meta.name)}</div>
                  <div class="shop-item-desc">${escapeHtml(meta.description)}</div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

export function renderPortfolioModal(
  state: GameState,
  localPlayerId: string | null,
  isMyTurnBegin: boolean,
  lang: AppLanguage,
): string {
  const en = lang === 'en';
  const myId = localPlayerId ?? state.turnOrder[state.currentTurnIndex];
  const me = state.players.find((p) => p.id === myId);
  const myProps = PROPERTIES.filter((p) => state.properties[p.tileId]?.ownerId === myId);
  const marketId = getActiveMarketEventId(state);
  const marketMeta = MARKET_EVENT_META[marketId];

  const buildPriceFor = (prop: PropertyDef) => getEffectiveHouseCost(state, prop.houseCost ?? 0);

  const canBuild = (prop: PropertyDef): boolean => {
    if (!isMyTurnBegin || !me || prop.kind !== 'street' || !prop.groupId) return false;
    if (!ownsFullGroup(state, myId, prop.groupId)) return false;
    const ps = state.properties[prop.tileId];
    if (!ps || ps.houses >= 5 || me.money < buildPriceFor(prop)) return false;
    const groupTiles = getPropertiesInGroup(prop.groupId).map((x) => x.tileId);
    const minH = Math.min(...groupTiles.map((t) => state.properties[t]?.houses ?? 0));
    return ps.houses <= minH;
  };

  const canSellHouse = (prop: PropertyDef): boolean => {
    if (!isMyTurnBegin || !me || prop.kind !== 'street' || !prop.groupId) return false;
    const ps = state.properties[prop.tileId];
    if (!ps || ps.houses <= 0) return false;
    const groupTiles = getPropertiesInGroup(prop.groupId).map((x) => x.tileId);
    const maxH = Math.max(...groupTiles.map((t) => state.properties[t]?.houses ?? 0));
    return ps.houses >= maxH;
  };

  const renderMyPropRow = (prop: PropertyDef) => {
    const ps = state.properties[prop.tileId]!;
    const hex = prop.groupId ? PROPERTY_GROUPS[prop.groupId]?.hex ?? '#7CC6FE' : prop.kind === 'rail' ? '#7CC6FE' : '#FFD166';
    const mortgageVal = Math.floor(prop.price / 2);
    const unmortgageCost = Math.ceil(mortgageVal * 1.1);
    const hasGrpHouses = groupHasAnyHouses(state, prop);
    const effBuildCost = buildPriceFor(prop);
    const fullGrp = Boolean(prop.kind === 'street' && prop.groupId && ownsFullGroup(state, myId, prop.groupId));
    const houseBadges =
      ps.houses >= 5 ? '🏨 Hotel' : ps.houses > 0 ? '🏠'.repeat(ps.houses) : ps.mortgaged ? (en ? 'Mortgaged' : 'Hipotek') : '—';

    return `
      <div class="portfolio-row ${ps.mortgaged ? 'is-mortgaged' : ''} ${fullGrp ? 'is-monopoly' : ''}">
        <div class="portfolio-row-info" data-inspect-tile="${prop.tileId}">
          <span class="trade-color-dot" style="background:${hex}"></span>
          <div>
            <b>#${prop.tileId} ${escapeHtml(prop.name)}</b>
            <small class="tabular-num">${houseBadges} • ${formatMoneyShort(prop.price)}${fullGrp ? (en ? ' • MONOPOLY' : ' • MONOPOLI') : ''}</small>
          </div>
        </div>
        <div class="portfolio-row-actions tabular-num">
          ${
            fullGrp
              ? `<button class="doodle-btn doodle-btn-mint" data-prop-build="${prop.tileId}" ${!canBuild(prop) ? 'disabled' : ''} title="${en ? 'Build House/Hotel' : 'Bangun Rumah/Hotel'}">+🏠 ${formatMoneyShort(effBuildCost)}</button>`
              : ''
          }
          ${
            ps.houses > 0
              ? `<button class="doodle-btn doodle-btn-yellow" data-prop-sell="${prop.tileId}" ${!canSellHouse(prop) ? 'disabled' : ''}>-🏠 +${formatMoneyShort(Math.floor((prop.houseCost ?? 0) / 2))}</button>`
              : !ps.mortgaged
                ? `<button class="doodle-btn" data-prop-mortgage="${prop.tileId}" ${!isMyTurnBegin || hasGrpHouses ? 'disabled' : ''}>${en ? 'Mortgage' : 'Gadai'} +${formatMoneyShort(mortgageVal)}</button>`
                : `<button class="doodle-btn doodle-btn-blue" data-prop-unmortgage="${prop.tileId}" ${!isMyTurnBegin || !me || me.money < unmortgageCost ? 'disabled' : ''}>${en ? 'Redeem' : 'Tebus'} -${formatMoneyShort(unmortgageCost)}</button>`
          }
        </div>
      </div>
    `;
  };

  return `
    <div class="challenge-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-portfolio-modal">
        <div class="studio-header">
          <div>
            <h2 class="modal-heading" style="margin:0">🏘️ ${en ? 'Property Portfolio' : 'Kelola Properti'}</h2>
            ${me ? `<small class="tabular-num">${en ? 'Cash' : 'Tunai'}: <b>${formatMoney(me.money)}</b> • ${en ? 'Net Worth' : 'Kekayaan'}: <b>${formatMoney(computeNetWorth(state, me))}</b></small>` : ''}
          </div>
          <button class="doodle-btn" id="btn-close-portfolio" style="min-height:36px;padding:4px 10px">✕</button>
        </div>
        ${
          marketId !== 'normal'
            ? `<div class="portfolio-market-note" style="background:${marketMeta.color}">📰 <b>${escapeHtml(en ? marketMeta.nameEn : marketMeta.nameId)}:</b> ${escapeHtml(en ? marketMeta.descEn : marketMeta.descId)}</div>`
            : ''
        }

        <div class="portfolio-list">
          ${
            myProps.length > 0
              ? myProps.map(renderMyPropRow).join('')
              : `<div class="subtitle" style="padding:14px 0">${en ? 'You do not own any properties yet. Land on tiles or win auctions!' : 'Kamu belum punya properti. Mendaratlah di petak properti atau menangkan lelang!'}</div>`
          }
        </div>

        <div class="portfolio-board-map">
          <div style="font-size:0.82rem;font-weight:700;margin-bottom:4px">${en ? 'Color Groups & Utilities Overview' : 'Peta Kepemilikan Grup Papan'}</div>
          <div class="portfolio-groups-grid">
            ${Object.values(PROPERTY_GROUPS)
              .map((g) => {
                const members = getPropertiesInGroup(g.id);
                return `
                  <div class="group-mini-card">
                    <span class="group-mini-head" style="background:${g.hex}">${escapeHtml(g.name)}</span>
                    <div class="group-mini-dots">
                      ${members
                        .map((m) => {
                          const ps = state.properties[m.tileId];
                          const owner = ps ? state.players.find((pl) => pl.id === ps.ownerId) : null;
                          const dotCol = owner ? PLAYER_COLORS[owner.color].hex : '#ECE2CD';
                          return `<button class="group-mini-dot" data-inspect-tile="${m.tileId}" style="background:${dotCol}" title="#${m.tileId} ${escapeHtml(m.name)}${owner ? ` (${escapeHtml(owner.name)})` : ''}">${m.tileId}</button>`;
                        })
                        .join('')}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTileInspectorModal(
  state: GameState,
  tileId: number,
  localPlayerId: string | null,
  isMyTurnBegin: boolean,
  lang: AppLanguage,
): string {
  const en = lang === 'en';
  const tile = TILES[tileId - 1];
  const prop = getPropertyAt(tileId);
  const ps = state.properties[tileId];
  const owner = ps ? state.players.find((p) => p.id === ps.ownerId) : null;
  const taxAmt = getTaxAt(tileId);
  const scenicName = tile?.kind === 'scenic' ? getScenicName(tileId) : null;

  let headerBg = '#FFE6A8';
  let headerBadge = tile ? getTileKindLabel(tile.kind, lang) : '';
  let titleText = scenicName ?? headerBadge;

  if (prop) {
    const hdr = renderDeedHeaderColor(prop);
    headerBg = hdr.bg;
    headerBadge = hdr.badge;
    titleText = prop.name;
  }

  const canInteractMine = Boolean(prop && ps && owner && owner.id === localPlayerId && isMyTurnBegin);
  const me = localPlayerId ? state.players.find((p) => p.id === localPlayerId) : null;
  const effBuildCost = prop ? getEffectiveHouseCost(state, prop.houseCost ?? 0) : 0;
  const groupTiles = prop?.groupId ? getPropertiesInGroup(prop.groupId).map((x) => x.tileId) : [];
  const minGroupHouses = groupTiles.length > 0 ? Math.min(...groupTiles.map((t) => state.properties[t]?.houses ?? 0)) : 0;
  const maxGroupHouses = groupTiles.length > 0 ? Math.max(...groupTiles.map((t) => state.properties[t]?.houses ?? 0)) : 0;
  const hasGroupHouses = prop ? groupHasAnyHouses(state, prop) : false;
  const mortgageVal = prop ? Math.floor(prop.price / 2) : 0;
  const unmortgageCost = Math.ceil(mortgageVal * 1.1);

  const canBuildHere = Boolean(
    canInteractMine &&
      prop?.kind === 'street' &&
      prop.groupId &&
      ownsFullGroup(state, owner!.id, prop.groupId) &&
      ps!.houses < 5 &&
      ps!.houses <= minGroupHouses &&
      (me?.money ?? 0) >= effBuildCost,
  );
  const canSellHere = Boolean(canInteractMine && prop?.kind === 'street' && ps && ps.houses > 0 && ps.houses >= maxGroupHouses);
  const canMortgageHere = Boolean(canInteractMine && prop && ps && !ps.mortgaged && ps.houses === 0 && !hasGroupHouses);
  const canUnmortgageHere = Boolean(canInteractMine && prop && ps && ps.mortgaged && (me?.money ?? 0) >= unmortgageCost);

  return `
    <div class="challenge-backdrop" id="tile-inspector-backdrop">
      <div class="doodle-card menu-box setup-card-compact stagger-item monopoly-deed-modal">
        <div class="deed-banner" style="background:${headerBg}">
          <span class="deed-kicker">${escapeHtml(headerBadge)} • ${en ? 'Tile' : 'Petak'} #${tileId}</span>
          <h2 class="deed-title">${escapeHtml(titleText)}</h2>
        </div>

        ${
          prop
            ? `<div class="inspector-owner-row">
                 <span>${en ? 'Owner' : 'Pemilik'}:</span>
                 ${
                   owner
                     ? `<span class="ui-ico-row">${miniPawn(owner, 22)}<b>${escapeHtml(owner.name)}</b>${ps?.mortgaged ? (en ? ' (Mortgaged)' : ' (Hipotek)') : ps && ps.houses > 0 ? ` (${ps.houses >= 5 ? '🏨 Hotel' : `🏠×${ps.houses}`})` : ''}</span>`
                     : `<b>${en ? 'Bank (For Sale)' : 'Bank (Tersedia)'}</b>`
                 }
               </div>
               ${renderDeedRentTable(prop, en)}
               <div class="deed-balance-preview tabular-num">
                 <span>${en ? 'Purchase Price' : 'Harga Beli'}: <b>${formatMoney(prop.price)}</b></span>
                 ${ps ? `<span>${en ? 'Status' : 'Status'}: <b>${ps.mortgaged ? (en ? 'Mortgaged' : 'Dihipotek') : (en ? 'Active' : 'Aktif')}</b></span>` : ''}
               </div>`
            : `<div class="subtitle" style="padding:10px 0">
                 ${
                   taxAmt
                     ? `${en ? 'Tax Bill' : 'Tagihan Pajak'}: <b>${formatMoney(taxAmt)}</b> (${en ? 'added to Free Parking Pot' : 'masuk ke Pot Parkir Bebas'})`
                     : tile?.kind === 'free_parking'
                       ? `${en ? 'Current Pot' : 'Pot Parkir Saat Ini'}: <b>${formatMoney(state.parkingPot)}</b>`
                       : tile?.kind === 'jail'
                         ? en ? 'Jailed players roll doubles or pay Rp1,000 fine.' : 'Pemain dipenjara melempar dadu kembar atau bayar denda Rp1.000.'
                         : tile?.kind === 'goto_jail'
                           ? en ? 'Sends landing pawn straight to Tile 26 (Jail).' : 'Mengirim pion langsung ke Penjara di petak 26.'
                           : tile?.kind === 'start'
                             ? en ? 'Pass or land here to collect Rp2,000 salary!' : 'Lewati atau mendarat di sini untuk gaji Rp2.000!'
                             : tile?.kind === 'challenge'
                               ? en ? 'Triggers a 24+ mini-game arena duel or solo challenge!' : 'Memicu arena mini-game seru berhadiah uang & bonus!'
                               : escapeHtml(headerBadge)
                 }
               </div>`
        }

        <div class="deed-action-row" style="flex-wrap:wrap">
          ${
            canBuildHere
              ? `<button class="doodle-btn doodle-btn-mint" id="btn-insp-build" data-tile="${tileId}">+🏠 ${formatMoneyShort(effBuildCost)}</button>`
              : ''
          }
          ${
            canSellHere
              ? `<button class="doodle-btn doodle-btn-yellow" data-prop-sell="${tileId}">-🏠 +${formatMoneyShort(Math.floor((prop!.houseCost ?? 0) / 2))}</button>`
              : ''
          }
          ${
            canMortgageHere
              ? `<button class="doodle-btn" data-prop-mortgage="${tileId}">${en ? 'Mortgage' : 'Gadai'} +${formatMoneyShort(mortgageVal)}</button>`
              : ''
          }
          ${
            canUnmortgageHere
              ? `<button class="doodle-btn doodle-btn-blue" data-prop-unmortgage="${tileId}">${en ? 'Redeem' : 'Tebus'} -${formatMoneyShort(unmortgageCost)}</button>`
              : ''
          }
          <button class="doodle-btn doodle-btn-blue" id="btn-insp-focus" data-tile="${tileId}">🎯 ${en ? 'Focus' : 'Fokus'}</button>
          <button class="doodle-btn doodle-btn-primary" id="btn-close-inspector" style="flex:1">${en ? 'Close' : 'Tutup'}</button>
        </div>
      </div>
    </div>
  `;
}
