window.VW_Core = (function () {
  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  const guestDefaultName = '모험가-' + myPlayerId.slice(2, 6);
  const savedAvatar = localStorage.getItem('vw_selected_avatar') || 'knight_m';

  const AVATAR_PRESETS = [
    { id: 'knight_m', name: '푸른 기사 (남)', desc: '마을의 수호 기사', gender: 'm', cloak: 0x3b6ea5, hair: 0x2b2118, trim: 0x88c0d0, hat: 'none' },
    { id: 'mage_m', name: '고깔 마법사 (남)', desc: '지혜의 아크메이지', gender: 'm', cloak: 0x6d28d9, hair: 0xe2e8f0, trim: 0xfde047, hat: 'wizard' },
    { id: 'merchant_m', name: '황금 상인 (남)', desc: '거래소의 큰손', gender: 'm', cloak: 0xb45309, hair: 0x1f2937, trim: 0xfbbf24, hat: 'turban' },
    { id: 'warrior_m', name: '붉은 전사 (남)', desc: '열정의 개척자', gender: 'm', cloak: 0xb91c1c, hair: 0x111827, trim: 0xfca5a5, hat: 'headband' },
    { id: 'scholar_m', name: '학당 선비 (남)', desc: '갓을 쓴 한국어 학자', gender: 'm', cloak: 0xf1f5f9, hair: 0x0f172a, trim: 0x38bdf8, hat: 'gat' },
    { id: 'knight_f', name: '은빛 여기사 (여)', desc: '용맹한 마을 수호자', gender: 'f', cloak: 0x2563eb, hair: 0xfacc15, trim: 0xbae6fd, hat: 'ribbon' },
    { id: 'mage_f', name: '별빛 마녀 (여)', desc: '신비로운 마법사', gender: 'f', cloak: 0x9333ea, hair: 0xf472b6, trim: 0xfef08a, hat: 'wizard' },
    { id: 'ranger_f', name: '숲의 요정 (여)', desc: '초록 망토의 여행자', gender: 'f', cloak: 0x16a34a, hair: 0x92400e, trim: 0xbef264, hat: 'hood' },
    { id: 'merchant_f', name: '장미 상인 (여)', desc: '화려한 수완가', gender: 'f', cloak: 0xe11d48, hair: 0x3f2e3e, trim: 0xfda4af, hat: 'ribbon' },
    { id: 'scholar_f', name: '규수 아씨 (여)', desc: '댕기머리의 한국어 학도', gender: 'f', cloak: 0xf43f5e, hair: 0x1e1b4b, trim: 0xfde047, hat: 'daenggi' }
  ];

  const BUILTIN_PIXEL_TEXTURES = {
    pixel_tree: 'vw_pixel_tree',
    shop_building: 'vw_shop_building',
    fountain: 'vw_fountain'
  };

  const state = {
    WORLD_W: 2400,
    WORLD_H: 1600,
    START_X: 1200,
    START_Y: 850,
    currentMapId: 'village_plaza',
    currentMapData: null,
    currentPortals: [],
    currentAssets: {},
    currentMapObjects: [],
    lockedPortalKeys: new Set(),
    adminMapsCache: [],
    adminPortalsCache: [],
    adminAssetsCache: [],
    adminObjectsCache: [],
    adminItemsCache: [],
    itemsCatalogMap: {},
    uploadedAssetDataUrl: '',
    portalFilter: {
      search: '',
      fromMap: '',
      sortBy: 'id',
      sortDir: 'asc',
      page: 1,
      pageSize: 8
    },
    objFilter: {
      search: '',
      mapId: '',
      page: 1,
      pageSize: 8
    },
    PASS_THROUGH_ZONES: [],
    AVATAR_PRESETS,
    userPoints: 100,
    userStats: { hunger: 80, thirst: 80, stamina: 100 },
    userInventory: [],
    bagSellDraft: {},
    tradeMode: 'buy', // 'buy' 또는 'sell'
    buyCart: {},      // { item_id: qty }
    sellCart: {},     // { item_id: qty }
    userStableKey: myPlayerId,
    apiBase: null,
    myPlayerId,
    myPlayerName: guestDefaultName,
    myAvatarId: savedAvatar,
    selectedNpc: null,
    npcSprites: {},
    npcLabels: {},
    otherPlayers: {},
    player: null,
    playerLabel: null,
    obstacleGroup: null,
    characterGroup: null,
    isMoving: false,
    lastSyncTime: 0,
    isSyncing: false,
    isTransitioningMap: false,
    gameInstance: null,
    activeScene: null,
    minimapCam: null,
    ignoreLabelsCallback: null
  };

  function getPortalUniqueKey(portal, index) {
    return portal.id !== undefined && portal.id !== null
      ? `id_${portal.id}`
      : `idx_${index}_${portal.portal_type}_${portal.x}_${portal.y}`;
  }

  function isPlayerInsidePortal(px, py, portal, margin = 0) {
    if (portal.portal_type === 'edge_east') return px >= state.WORLD_W - (36 + margin);
    if (portal.portal_type === 'edge_west') return px <= (36 + margin);
    if (portal.portal_type === 'edge_north') return py <= (36 + margin);
    if (portal.portal_type === 'edge_south') return py >= state.WORLD_H - (36 + margin);
    if (portal.portal_type === 'portal') {
      const triggerRadius = portal.radius * 0.68 + margin;
      const dist = Phaser.Math.Distance.Between(px, py, portal.x, portal.y);
      return dist <= triggerRadius;
    }
    return false;
  }

  function getAvatarTextureKey(avatarId) {
    const valid = AVATAR_PRESETS.some(a => a.id === avatarId);
    return 'vw_avatar_' + (valid ? avatarId : 'knight_m');
  }

  function isPointInPassThroughZone(x, y) {
    if (state.currentMapData && state.currentMapData.is_pass_through_all) return true;
    return state.PASS_THROUGH_ZONES.some(zone => {
      const dx = x - zone.x;
      const dy = y - zone.y;
      return (dx * dx + dy * dy) <= (zone.radius * zone.radius);
    });
  }

  function applyWalletAndInventory(wallet, inventory) {
    if (wallet) {
      state.userPoints = wallet.points ?? state.userPoints;
      state.userStats = {
        hunger: wallet.hunger ?? 80,
        thirst: wallet.thirst ?? 80,
        stamina: wallet.stamina ?? 100
      };
      const ptsEl = document.getElementById('vw-user-points');
      if (ptsEl) ptsEl.innerText = state.userPoints;
      const dlgPtsEl = document.getElementById('vw-dialog-points');
      if (dlgPtsEl) dlgPtsEl.innerText = state.userPoints;
    }
    if (Array.isArray(inventory)) {
      state.userInventory = inventory;
      const totalQty = inventory.reduce((acc, it) => acc + (it.quantity || 0), 0);
      const bagCntEl = document.getElementById('vw-bag-count');
      if (bagCntEl) bagCntEl.innerText = totalQty;

      // 보유 수량 초과한 판매 장바구니 수량 보정
      const ownedMap = {};
      inventory.forEach(it => { ownedMap[it.item_id] = it.quantity; });
      Object.keys(state.sellCart).forEach(id => {
        if (!ownedMap[id]) delete state.sellCart[id];
        else if (state.sellCart[id] > ownedMap[id]) state.sellCart[id] = ownedMap[id];
      });
      Object.keys(state.bagSellDraft).forEach(id => {
        if (!ownedMap[id]) delete state.bagSellDraft[id];
        else if (state.bagSellDraft[id] > ownedMap[id]) state.bagSellDraft[id] = ownedMap[id];
      });
    }
    renderBagModalContent();
    if (state.selectedNpc) renderTradeList();
  }

  async function refreshUserInventory() {
    if (!state.apiBase) return;
    try {
      const url = `${state.apiBase}/api/inventory?user_key=${encodeURIComponent(state.userStableKey)}&user_name=${encodeURIComponent(state.myPlayerName)}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.items_catalog)) {
        data.items_catalog.forEach(it => { state.itemsCatalogMap[it.item_id] = it; });
      }
      applyWalletAndInventory(data.wallet, data.inventory);
    } catch (e) {}
  }

  function detectLocalUserName() {
    try {
      const globalCandidates = [window.currentUser, window.user, window.__USER__, window.authUser];
      for (const u of globalCandidates) {
        if (u && typeof u === 'object') {
          const name = u.nickname || u.name || u.full_name || u.display_name || u.username || (u.email ? u.email.split('@')[0] : '');
          const uid = u.id || u.email || name;
          if (uid) state.userStableKey = String(uid);
          if (name && String(name).trim()) return String(name).trim();
        }
      }

      const storageKeys = ['nickname', 'user_name', 'username', 'display_name', 'user', 'currentUser', 'auth_user'];
      for (const storage of [localStorage, sessionStorage]) {
        for (const key of storageKeys) {
          const raw = storage.getItem(key);
          if (!raw) continue;
          if (raw.startsWith('{')) {
            try {
              const parsed = JSON.parse(raw);
              const name = parsed.nickname || parsed.name || parsed.full_name || parsed.display_name || parsed.username || (parsed.email ? parsed.email.split('@')[0] : '');
              const uid = parsed.id || parsed.email || name;
              if (uid) state.userStableKey = String(uid);
              if (name && String(name).trim()) return String(name).trim();
            } catch (e) {}
          } else if (raw.trim() && raw !== 'null' && raw !== 'undefined') {
            state.userStableKey = raw.trim();
            return raw.trim();
          }
        }
      }

      const domSelectors = ['#user-nickname', '#user-display-name', '#header-user-name', '.user-nickname', '.user-name', '[data-user-nickname]', '[data-user-name]'];
      for (const sel of domSelectors) {
        const el = document.querySelector(sel);
        if (el && el.textContent.trim()) {
          const text = el.textContent.replace(/님$/, '').trim();
          if (text && text !== '로그인' && text !== '게스트') {
            state.userStableKey = text;
            return text;
          }
        }
      }
    } catch (e) {}
    return '';
  }

  async function fetchLoggedInUserFromServer() {
    const token = localStorage.getItem('access_token') || localStorage.getItem('token') || sessionStorage.getItem('access_token') || '';
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const meEndpoints = ['/api/auth/me', '/api/me', '/api/users/me', '/auth/me'];

    for (const url of meEndpoints) {
      try {
        const res = await fetch(url, { headers });
        if (!res.ok) continue;
        const data = await res.json();
        const userObj = data.user || data.data || data;
        if (userObj && typeof userObj === 'object') {
          const name = userObj.nickname || userObj.name || userObj.full_name || userObj.display_name || userObj.username || (userObj.email ? userObj.email.split('@')[0] : '');
          const uid = userObj.id || userObj.email || name;
          if (uid) state.userStableKey = String(uid);
          if (name && String(name).trim()) {
            state.myPlayerName = String(name).trim();
            if (state.playerLabel) state.playerLabel.setText(`${state.myPlayerName} (나)`);
            await refreshUserInventory();
            return;
          }
        }
      } catch (e) {}
    }
  }

  async function findApiBaseInBackground() {
    const candidates = ['/api/village_world', '/api/modules/village_world', '/village_world', '/modules/village_world'];

    try {
      const specRes = await fetch('/openapi.json');
      if (specRes.ok) {
        const spec = await specRes.json();
        const paths = Object.keys(spec.paths || {});
        const syncPath = paths.find(p => p.includes('village_world') && p.endsWith('/api/sync'));
        if (syncPath) candidates.unshift(syncPath.replace(/\/api\/sync$/, ''));
      }
    } catch (e) {}

    for (const base of [...new Set(candidates)]) {
      try {
        const res = await fetch(`${base}/api/map/${state.currentMapId}`);
        if (res.ok) {
          state.apiBase = base;
          const statusEl = document.getElementById('vw-conn-status');
          if (statusEl) {
            statusEl.innerText = '동기화 중';
            statusEl.style.color = '#a3be8c';
          }
          await refreshUserInventory();
          await loadMapFromServer(state.currentMapId, null, null);
          return;
        }
      } catch (e) {}
    }

    const statusEl = document.getElementById('vw-conn-status');
    if (statusEl) {
      statusEl.innerText = '오프라인';
      statusEl.style.color = '#bf616a';
    }
  }

  function cleanup() {
    if (state.gameInstance) {
      try { state.gameInstance.destroy(true); } catch (e) {}
      state.gameInstance = null;
    }
    state.npcSprites = {};
    state.npcLabels = {};
    state.otherPlayers = {};
    state.player = null;
    state.playerLabel = null;
    state.obstacleGroup = null;
    state.characterGroup = null;
    state.selectedNpc = null;
    state.isTransitioningMap = false;
    state.lockedPortalKeys.clear();

    const localName = detectLocalUserName();
    state.myPlayerName = localName || guestDefaultName;
    if (!localName) state.userStableKey = myPlayerId;
  }

  function bindDialogButtons() {
    const btnTalk = document.getElementById('vw-btn-talk');
    const btnTradeExec = document.getElementById('vw-btn-trade-exec');
    const btnTakeover = document.getElementById('vw-btn-takeover');
    const btnClose = document.getElementById('vw-btn-close');

    if (btnTalk) btnTalk.onclick = () => sendAction('talk');
    if (btnTradeExec) {
      btnTradeExec.onclick = () => sendAction(state.tradeMode === 'buy' ? 'buy_cart' : 'sell_cart');
    }
    if (btnTakeover) btnTakeover.onclick = () => sendAction('takeover');
    if (btnClose) btnClose.onclick = closeDialog;

    const tabBuy = document.getElementById('vw-trade-tab-buy');
    const tabSell = document.getElementById('vw-trade-tab-sell');
    const btnCartClear = document.getElementById('vw-btn-cart-clear');

    if (tabBuy) tabBuy.onclick = () => switchTradeMode('buy');
    if (tabSell) tabSell.onclick = () => switchTradeMode('sell');
    if (btnCartClear) {
      btnCartClear.onclick = () => {
        if (state.tradeMode === 'buy') state.buyCart = {};
        else state.sellCart = {};
        renderTradeList();
      };
    }

    const btnBag = document.getElementById('vw-btn-bag');
    const btnBagClose = document.getElementById('vw-btn-bag-close');
    const btnBagBatchSell = document.getElementById('vw-btn-bag-batch-sell');
    if (btnBag) btnBag.onclick = openBagModal;
    if (btnBagClose) btnBagClose.onclick = closeBagModal;
    if (btnBagBatchSell) btnBagBatchSell.onclick = sendBatchBagSell;

    const btnAvatar = document.getElementById('vw-btn-avatar');
    const btnAvatarClose = document.getElementById('vw-btn-avatar-close');
    if (btnAvatar) btnAvatar.onclick = openAvatarModal;
    if (btnAvatarClose) btnAvatarClose.onclick = closeAvatarModal;

    const btnAdmin = document.getElementById('vw-btn-admin');
    const btnAdminClose = document.getElementById('vw-btn-admin-close');
    if (btnAdmin) btnAdmin.onclick = openAdminModal;
    if (btnAdminClose) btnAdminClose.onclick = closeAdminModal;

    const tabMaps = document.getElementById('vw-tab-maps');
    const tabPortals = document.getElementById('vw-tab-portals');
    const tabObjects = document.getElementById('vw-tab-objects');
    const tabItems = document.getElementById('vw-tab-items');
    if (tabMaps) tabMaps.onclick = () => switchAdminTab('maps');
    if (tabPortals) tabPortals.onclick = () => switchAdminTab('portals');
    if (tabObjects) tabObjects.onclick = () => switchAdminTab('objects');
    if (tabItems) tabItems.onclick = () => switchAdminTab('items');

    const btnSaveMap = document.getElementById('vw-btn-save-map');
    const btnSavePortal = document.getElementById('vw-btn-save-portal');
    const btnResetPortal = document.getElementById('vw-btn-reset-portal');
    const btnUseMyPos = document.getElementById('vw-btn-use-my-pos');
    const btnSaveItem = document.getElementById('vw-btn-save-item');

    if (btnSaveMap) btnSaveMap.onclick = saveAdminMap;
    if (btnSavePortal) btnSavePortal.onclick = saveAdminPortal;
    if (btnResetPortal) btnResetPortal.onclick = resetPortalForm;
    if (btnSaveItem) btnSaveItem.onclick = saveAdminItem;
    if (btnUseMyPos) {
      btnUseMyPos.onclick = () => {
        if (!state.player) return;
        document.getElementById('vw-portal-in-from').value = state.currentMapId;
        document.getElementById('vw-portal-in-x').value = Math.round(state.player.x);
        document.getElementById('vw-portal-in-y').value = Math.round(state.player.y);
      };
    }

    const fileInput = document.getElementById('vw-asset-in-file');
    if (fileInput) {
      fileInput.onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const isSvg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';
        if (isSvg) document.getElementById('vw-asset-in-mode').value = 'svg';
        const reader = new FileReader();
        reader.onload = (ev) => {
          state.uploadedAssetDataUrl = ev.target.result;
          const prevImg = document.getElementById('vw-asset-preview');
          if (prevImg) {
            prevImg.src = state.uploadedAssetDataUrl;
            prevImg.style.display = 'block';
          }
        };
        reader.readAsDataURL(file);
      };
    }

    const btnSaveAsset = document.getElementById('vw-btn-save-asset');
    const btnSaveObj = document.getElementById('vw-btn-save-obj');
    const btnResetObj = document.getElementById('vw-btn-reset-obj');
    const btnObjMyPos = document.getElementById('vw-btn-obj-my-pos');

    if (btnSaveAsset) btnSaveAsset.onclick = saveAdminAsset;
    if (btnSaveObj) btnSaveObj.onclick = saveAdminObject;
    if (btnResetObj) btnResetObj.onclick = resetObjectForm;
    if (btnObjMyPos) {
      btnObjMyPos.onclick = () => {
        if (!state.player) return;
        document.getElementById('vw-obj-in-map').value = state.currentMapId;
        document.getElementById('vw-obj-in-x').value = Math.round(state.player.x);
        document.getElementById('vw-obj-in-y').value = Math.round(state.player.y);
      };
    }

    const objSearch = document.getElementById('vw-obj-search');
    const objFilterMap = document.getElementById('vw-obj-filter-map');
    const objPrev = document.getElementById('vw-obj-prev');
    const objNext = document.getElementById('vw-obj-next');

    if (objSearch) {
      objSearch.oninput = (e) => {
        state.objFilter.search = e.target.value.trim().toLowerCase();
        state.objFilter.page = 1;
        renderAdminObjectsTable();
      };
    }
    if (objFilterMap) {
      objFilterMap.onchange = (e) => {
        state.objFilter.mapId = e.target.value;
        state.objFilter.page = 1;
        renderAdminObjectsTable();
      };
    }
    if (objPrev) {
      objPrev.onclick = () => {
        if (state.objFilter.page > 1) {
          state.objFilter.page -= 1;
          renderAdminObjectsTable();
        }
      };
    }
    if (objNext) {
      objNext.onclick = () => {
        state.objFilter.page += 1;
        renderAdminObjectsTable();
      };
    }

    const searchInput = document.getElementById('vw-portal-search');
    const filterMapSel = document.getElementById('vw-portal-filter-map');
    const sortSel = document.getElementById('vw-portal-sort-select');
    const prevBtn = document.getElementById('vw-portal-prev');
    const nextBtn = document.getElementById('vw-portal-next');

    if (searchInput) {
      searchInput.oninput = (e) => {
        state.portalFilter.search = e.target.value.trim().toLowerCase();
        state.portalFilter.page = 1;
        renderAdminPortalsTable();
      };
    }
    if (filterMapSel) {
      filterMapSel.onchange = (e) => {
        state.portalFilter.fromMap = e.target.value;
        state.portalFilter.page = 1;
        renderAdminPortalsTable();
      };
    }
    if (sortSel) {
      sortSel.onchange = (e) => {
        const [field, dir] = e.target.value.split(':');
        state.portalFilter.sortBy = field || 'id';
        state.portalFilter.sortDir = dir || 'asc';
        state.portalFilter.page = 1;
        renderAdminPortalsTable();
      };
    }
    if (prevBtn) {
      prevBtn.onclick = () => {
        if (state.portalFilter.page > 1) {
          state.portalFilter.page -= 1;
          renderAdminPortalsTable();
        }
      };
    }
    if (nextBtn) {
      nextBtn.onclick = () => {
        state.portalFilter.page += 1;
        renderAdminPortalsTable();
      };
    }

    document.querySelectorAll('#vw-admin-sec-portals th.vw-sortable').forEach(th => {
      th.onclick = () => {
        const field = th.getAttribute('data-sort');
        if (!field) return;
        if (state.portalFilter.sortBy === field) {
          state.portalFilter.sortDir = state.portalFilter.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.portalFilter.sortBy = field;
          state.portalFilter.sortDir = 'asc';
        }
        state.portalFilter.page = 1;
        renderAdminPortalsTable();
      };
    });
  }

  // --- 가방(인벤토리) 로직 (다중 일괄 판매 & 화면 선반영) ---
  function openBagModal() {
    const modal = document.getElementById('vw-bag-modal');
    if (!modal) return;
    document.getElementById('vw-bag-msg').innerText = '';
    modal.style.display = 'flex';
    renderBagModalContent();
    if (!state.userInventory.length) {
      refreshUserInventory();
    }
  }

  function closeBagModal() {
    const modal = document.getElementById('vw-bag-modal');
    if (modal) modal.style.display = 'none';
  }

  function updateBagBatchSellButton() {
    const btn = document.getElementById('vw-btn-bag-batch-sell');
    if (!btn) return;
    let totalQty = 0;
    let totalGain = 0;

    state.userInventory.forEach(item => {
      const q = Math.max(0, Math.min(item.quantity, state.bagSellDraft[item.item_id] || 0));
      if (q > 0) {
        const unitSell = Math.max(1, Math.round((item.base_price || 10) * 0.7));
        totalQty += q;
        totalGain += unitSell * q;
      }
    });

    btn.innerText = `선택 품목 일괄 판매 (${totalQty}개 · +${totalGain} P)`;
    btn.disabled = totalQty === 0;
  }

  function renderBagModalContent() {
    const { hunger, thirst, stamina } = state.userStats;
    const hVal = document.getElementById('vw-stat-hunger-val');
    const hBar = document.getElementById('vw-stat-hunger-bar');
    const tVal = document.getElementById('vw-stat-thirst-val');
    const tBar = document.getElementById('vw-stat-thirst-bar');
    const sVal = document.getElementById('vw-stat-stamina-val');
    const sBar = document.getElementById('vw-stat-stamina-bar');

    if (hVal) hVal.innerText = `${hunger} / 100`;
    if (hBar) hBar.style.width = `${hunger}%`;
    if (tVal) tVal.innerText = `${thirst} / 100`;
    if (tBar) tBar.style.width = `${thirst}%`;
    if (sVal) sVal.innerText = `${stamina} / 100`;
    if (sBar) sBar.style.width = `${stamina}%`;

    const grid = document.getElementById('vw-inv-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (!state.userInventory.length) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:#94a3b8; padding:24px; background:#252b37; border-radius:8px;">가방이 비어 있습니다. 마을 상인이나 카페에서 물품을 구매해 보세요!</div>`;
      updateBagBatchSellButton();
      return;
    }

    const catLabels = { food: '음식', drink: '음료', trade: '무역/특산물', material: '재료' };

    state.userInventory.forEach(item => {
      const canUse = (item.hunger_restore || 0) > 0 || (item.thirst_restore || 0) > 0 || (item.stamina_restore || 0) > 0;
      const unitSell = Math.max(1, Math.round((item.base_price || 10) * 0.7));
      if (state.bagSellDraft[item.item_id] === undefined) {
        state.bagSellDraft[item.item_id] = 0;
      }
      const curDraft = Math.max(0, Math.min(item.quantity, state.bagSellDraft[item.item_id]));

      const effects = [];
      if (item.hunger_restore) effects.push(`포만감 +${item.hunger_restore}`);
      if (item.thirst_restore) effects.push(`갈증 +${item.thirst_restore}`);
      if (item.stamina_restore) effects.push(`체력 +${item.stamina_restore}`);

      const card = document.createElement('div');
      card.className = 'vw-inv-card';
      card.innerHTML = `
        <div>
          <div class="vw-inv-top">
            <strong style="font-size:14px; color:#eceff4;">${item.name} <span style="color:#a3be8c;">×${item.quantity}</span></strong>
            <span class="vw-inv-badge">${catLabels[item.category] || item.category} · 개당 ${unitSell} P</span>
          </div>
          <div style="font-size:11px; color:#cbd5e1; margin-top:4px;">${item.description || ''}</div>
          ${effects.length ? `<div style="font-size:11px; color:#ebcb8b; margin-top:4px;">1개당 효과: ${effects.join(' · ')}</div>` : ''}
        </div>
        <div style="display:flex; gap:5px; align-items:center; justify-content:space-between; flex-wrap:wrap; border-top:1px solid #3b4252; padding-top:7px;">
          <div class="vw-qty-box">
            <button type="button" class="vw-btn vw-btn-sm" data-minus="1">-</button>
            <input type="number" class="vw-inv-qty" min="0" max="${item.quantity}" value="${curDraft}" />
            <button type="button" class="vw-btn vw-btn-sm" data-plus="1">+</button>
            <button type="button" class="vw-btn vw-btn-sm" data-all="1">전체</button>
          </div>
          <div style="display:flex; gap:5px;">
            ${canUse ? `<button type="button" class="vw-btn vw-btn-sm vw-btn-primary" data-use="${item.item_id}">먹기</button>` : ''}
            <button type="button" class="vw-btn vw-btn-sm" data-sell="${item.item_id}">판매</button>
          </div>
        </div>
      `;

      const qtyInput = card.querySelector('.vw-inv-qty');
      const setDraft = (val) => {
        const clamped = Math.max(0, Math.min(item.quantity, parseInt(val || '0', 10) || 0));
        state.bagSellDraft[item.item_id] = clamped;
        qtyInput.value = clamped;
        updateBagBatchSellButton();
      };

      qtyInput.oninput = () => setDraft(qtyInput.value);
      card.querySelector('[data-minus]').onclick = () => setDraft((parseInt(qtyInput.value || '0', 10) || 0) - 1);
      card.querySelector('[data-plus]').onclick = () => setDraft((parseInt(qtyInput.value || '0', 10) || 0) + 1);
      card.querySelector('[data-all]').onclick = () => setDraft(item.quantity);

      const useBtn = card.querySelector('[data-use]');
      if (useBtn) {
        useBtn.onclick = () => {
          const q = Math.max(1, Math.min(item.quantity, parseInt(qtyInput.value || '0', 10) || 1));
          sendInventoryAction(item.item_id, 'use', q);
        };
      }
      const sellBtn = card.querySelector('[data-sell]');
      if (sellBtn) {
        sellBtn.onclick = () => {
          const q = Math.max(1, Math.min(item.quantity, parseInt(qtyInput.value || '0', 10) || 1));
          sendInventoryAction(item.item_id, 'sell', q);
        };
      }

      grid.appendChild(card);
    });

    updateBagBatchSellButton();
  }

  async function sendBatchBagSell() {
    if (!state.apiBase) return;
    const cartLines = [];
    state.userInventory.forEach(item => {
      const q = Math.max(0, Math.min(item.quantity, state.bagSellDraft[item.item_id] || 0));
      if (q > 0) cartLines.push({ item_id: item.item_id, quantity: q });
    });
    if (!cartLines.length) return;

    const prevPoints = state.userPoints;
    const prevStats = { ...state.userStats };
    const prevInventory = state.userInventory.map(it => ({ ...it }));

    // 화면 즉시 선반영
    let totalGain = 0;
    let totalCount = 0;
    const nextInventory = [];
    prevInventory.forEach(it => {
      const sellQ = Math.max(0, Math.min(it.quantity, state.bagSellDraft[it.item_id] || 0));
      if (sellQ > 0) {
        const unitSell = Math.max(1, Math.round((it.base_price || 10) * 0.7));
        totalGain += unitSell * sellQ;
        totalCount += sellQ;
      }
      const remain = it.quantity - sellQ;
      if (remain > 0) nextInventory.push({ ...it, quantity: remain });
    });

    state.bagSellDraft = {};
    applyWalletAndInventory({ points: prevPoints + totalGain, ...prevStats }, nextInventory);
    const msgEl = document.getElementById('vw-bag-msg');
    if (msgEl) msgEl.innerText = `총 ${cartLines.length}종 (${totalCount}개)을 일괄 판매해 +${totalGain} P를 받았습니다!`;

    try {
      const res = await fetch(`${state.apiBase}/api/inventory/batch_sell`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_key: state.userStableKey,
          user_name: state.myPlayerName,
          cart: cartLines
        })
      });
      const data = await res.json();
      if (data.status === 'ok') {
        applyWalletAndInventory(data.wallet, data.inventory);
      } else {
        applyWalletAndInventory({ points: prevPoints, ...prevStats }, prevInventory);
        if (msgEl) msgEl.innerText = data.message || '판매 중 오류가 발생했습니다.';
      }
    } catch (e) {
      applyWalletAndInventory({ points: prevPoints, ...prevStats }, prevInventory);
    }
  }

  async function sendInventoryAction(itemId, action, quantity = 1) {
    if (!state.apiBase) return;
    const targetIdx = state.userInventory.findIndex(it => it.item_id === itemId);
    if (targetIdx === -1) return;

    const item = state.userInventory[targetIdx];
    const qty = Math.max(1, Math.min(item.quantity, quantity));

    const prevPoints = state.userPoints;
    const prevStats = { ...state.userStats };
    const prevInventory = state.userInventory.map(it => ({ ...it }));

    const nextInventory = prevInventory.map(it => ({ ...it }));
    nextInventory[targetIdx].quantity -= qty;
    if (nextInventory[targetIdx].quantity <= 0) {
      nextInventory.splice(targetIdx, 1);
    }

    let nextPoints = prevPoints;
    const nextStats = { ...prevStats };
    let instantMsg = '';

    if (action === 'use') {
      const hAdd = (item.hunger_restore || 0) * qty;
      const tAdd = (item.thirst_restore || 0) * qty;
      const sAdd = (item.stamina_restore || 0) * qty;
      nextStats.hunger = Math.max(0, Math.min(100, prevStats.hunger + hAdd));
      nextStats.thirst = Math.max(0, Math.min(100, prevStats.thirst + tAdd));
      nextStats.stamina = Math.max(0, Math.min(100, prevStats.stamina + sAdd));
      const ef = [];
      if (hAdd) ef.push(`포만감 +${hAdd}`);
      if (tAdd) ef.push(`갈증 +${tAdd}`);
      if (sAdd) ef.push(`체력 +${sAdd}`);
      instantMsg = `'${item.name}' ${qty}개를 사용했습니다! (${ef.join(', ')})`;
    } else if (action === 'sell') {
      const unitSell = Math.max(1, Math.round((item.base_price || 10) * 0.7));
      const gain = unitSell * qty;
      nextPoints = prevPoints + gain;
      instantMsg = `'${item.name}' ${qty}개를 판매해 +${gain} P를 받았습니다.`;
    }

    applyWalletAndInventory({ points: nextPoints, ...nextStats }, nextInventory);
    const msgEl = document.getElementById('vw-bag-msg');
    if (msgEl) msgEl.innerText = instantMsg;

    try {
      const res = await fetch(`${state.apiBase}/api/inventory/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_key: state.userStableKey,
          user_name: state.myPlayerName,
          item_id: itemId,
          action: action,
          quantity: qty
        })
      });
      const data = await res.json();
      if (data.status === 'ok') {
        applyWalletAndInventory(data.wallet, data.inventory);
      } else {
        applyWalletAndInventory({ points: prevPoints, ...prevStats }, prevInventory);
        if (msgEl) msgEl.innerText = data.message || '처리 중 오류가 발생했습니다.';
      }
    } catch (e) {
      applyWalletAndInventory({ points: prevPoints, ...prevStats }, prevInventory);
    }
  }

  // --- 관리자 패널 로직 ---
  function switchAdminTab(tab) {
    const tabMaps = document.getElementById('vw-tab-maps');
    const tabPortals = document.getElementById('vw-tab-portals');
    const tabObjects = document.getElementById('vw-tab-objects');
    const tabItems = document.getElementById('vw-tab-items');
    const secMaps = document.getElementById('vw-admin-sec-maps');
    const secPortals = document.getElementById('vw-admin-sec-portals');
    const secObjects = document.getElementById('vw-admin-sec-objects');
    const secItems = document.getElementById('vw-admin-sec-items');

    [tabMaps, tabPortals, tabObjects, tabItems].forEach(el => el && el.classList.remove('active'));
    [secMaps, secPortals, secObjects, secItems].forEach(el => { if (el) el.style.display = 'none'; });

    if (tab === 'maps') {
      tabMaps.classList.add('active');
      secMaps.style.display = 'block';
    } else if (tab === 'portals') {
      tabPortals.classList.add('active');
      secPortals.style.display = 'block';
      renderAdminPortalsTable();
    } else if (tab === 'objects') {
      tabObjects.classList.add('active');
      secObjects.style.display = 'block';
      renderAdminAssetsList();
      renderAdminObjectsTable();
    } else {
      tabItems.classList.add('active');
      secItems.style.display = 'block';
      renderAdminItemsTable();
    }
  }

  async function openAdminModal() {
    const modal = document.getElementById('vw-admin-modal');
    if (!modal) return;
    document.getElementById('vw-admin-msg').innerText = '';
    modal.style.display = 'flex';
    await refreshAdminWorldData();
  }

  function closeAdminModal() {
    const modal = document.getElementById('vw-admin-modal');
    if (modal) modal.style.display = 'none';
  }

  async function refreshAdminWorldData() {
    if (!state.apiBase) return;
    try {
      const res = await fetch(`${state.apiBase}/api/admin/world`);
      if (!res.ok) return;
      const data = await res.json();
      state.adminMapsCache = data.maps || [];
      state.adminPortalsCache = data.portals || [];
      state.adminAssetsCache = data.assets || [];
      state.adminObjectsCache = data.objects || [];
      state.adminItemsCache = data.items || [];
      state.adminItemsCache.forEach(it => { state.itemsCatalogMap[it.item_id] = it; });
      renderAdminMapsTable();
      renderAdminPortalsTable();
      renderAdminAssetsList();
      renderAdminObjectsTable();
      renderAdminItemsTable();
    } catch (e) {}
  }

  function renderAdminItemsTable() {
    const tbody = document.getElementById('vw-admin-item-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    state.adminItemsCache.forEach(it => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${it.item_id}</strong></td>
        <td>${it.name}</td>
        <td>${it.category}</td>
        <td>${it.base_price} P</td>
        <td>포만 +${it.hunger_restore} / 갈증 +${it.thirst_restore} / 체력 +${it.stamina_restore}</td>
        <td><button type="button" class="vw-btn vw-btn-sm" data-edit="${it.item_id}">수정</button></td>
      `;
      tr.querySelector('[data-edit]').onclick = () => {
        document.getElementById('vw-item-in-id').value = it.item_id;
        document.getElementById('vw-item-in-name').value = it.name;
        document.getElementById('vw-item-in-cat').value = it.category;
        document.getElementById('vw-item-in-price').value = it.base_price;
        document.getElementById('vw-item-in-h').value = it.hunger_restore;
        document.getElementById('vw-item-in-t').value = it.thirst_restore;
        document.getElementById('vw-item-in-s').value = it.stamina_restore;
        document.getElementById('vw-item-in-desc').value = it.description || '';
      };
      tbody.appendChild(tr);
    });
  }

  async function saveAdminItem() {
    if (!state.apiBase) return;
    const payload = {
      item_id: document.getElementById('vw-item-in-id').value.trim(),
      name: document.getElementById('vw-item-in-name').value.trim(),
      category: document.getElementById('vw-item-in-cat').value,
      base_price: parseInt(document.getElementById('vw-item-in-price').value || '10', 10),
      hunger_restore: parseInt(document.getElementById('vw-item-in-h').value || '0', 10),
      thirst_restore: parseInt(document.getElementById('vw-item-in-t').value || '0', 10),
      stamina_restore: parseInt(document.getElementById('vw-item-in-s').value || '0', 10),
      description: document.getElementById('vw-item-in-desc').value.trim()
    };
    const res = await fetch(`${state.apiBase}/api/admin/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
    }
  }

  function renderAdminMapsTable() {
    const tbody = document.getElementById('vw-admin-map-tbody');
    const fromSel = document.getElementById('vw-portal-in-from');
    const toSel = document.getElementById('vw-portal-in-to');
    const filterMapSel = document.getElementById('vw-portal-filter-map');
    const objMapSel = document.getElementById('vw-obj-in-map');
    const objFilterMapSel = document.getElementById('vw-obj-filter-map');
    if (!tbody) return;

    const prevFilterVal = filterMapSel ? filterMapSel.value : '';
    const prevObjFilterVal = objFilterMapSel ? objFilterMapSel.value : '';

    tbody.innerHTML = '';
    if (fromSel) fromSel.innerHTML = '';
    if (toSel) toSel.innerHTML = '';
    if (objMapSel) objMapSel.innerHTML = '';
    if (filterMapSel) filterMapSel.innerHTML = '<option value="">전체 출발 맵</option>';
    if (objFilterMapSel) objFilterMapSel.innerHTML = '<option value="">전체 맵</option>';

    state.adminMapsCache.forEach(m => {
      const labelTxt = `${m.name} (${m.map_id})`;
      if (fromSel) fromSel.appendChild(new Option(labelTxt, m.map_id, false, m.map_id === state.currentMapId));
      if (toSel) toSel.appendChild(new Option(labelTxt, m.map_id));
      if (filterMapSel) filterMapSel.appendChild(new Option(labelTxt, m.map_id, false, m.map_id === prevFilterVal));
      if (objMapSel) objMapSel.appendChild(new Option(labelTxt, m.map_id, false, m.map_id === state.currentMapId));
      if (objFilterMapSel) objFilterMapSel.appendChild(new Option(labelTxt, m.map_id, false, m.map_id === prevObjFilterVal));

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${m.map_id}</strong></td>
        <td>${m.name}</td>
        <td>${m.theme}</td>
        <td>${m.width}x${m.height}</td>
        <td>${m.is_pass_through_all ? '예' : '아니오'}</td>
        <td style="display:flex; gap:4px;">
          <button type="button" class="vw-btn vw-btn-sm vw-btn-primary" data-go="${m.map_id}">이동</button>
          <button type="button" class="vw-btn vw-btn-sm" data-edit="${m.map_id}">수정</button>
          ${m.map_id !== 'village_plaza' ? `<button type="button" class="vw-btn vw-btn-sm" style="background:#bf616a;" data-del="${m.map_id}">삭제</button>` : ''}
        </td>
      `;
      tr.querySelector('[data-go]').onclick = async () => {
        closeAdminModal();
        await loadMapFromServer(m.map_id, m.spawn_x, m.spawn_y);
      };
      tr.querySelector('[data-edit]').onclick = () => {
        document.getElementById('vw-map-in-id').value = m.map_id;
        document.getElementById('vw-map-in-name').value = m.name;
        document.getElementById('vw-map-in-theme').value = m.theme;
        document.getElementById('vw-map-in-w').value = m.width;
        document.getElementById('vw-map-in-h').value = m.height;
        document.getElementById('vw-map-in-sx').value = m.spawn_x;
        document.getElementById('vw-map-in-sy').value = m.spawn_y;
        document.getElementById('vw-map-in-pass').checked = Boolean(m.is_pass_through_all);
      };
      const delBtn = tr.querySelector('[data-del]');
      if (delBtn) delBtn.onclick = () => deleteAdminMap(m.map_id);
      tbody.appendChild(tr);
    });
  }

  async function saveAdminMap() {
    if (!state.apiBase) return;
    const payload = {
      map_id: document.getElementById('vw-map-in-id').value.trim(),
      name: document.getElementById('vw-map-in-name').value.trim(),
      theme: document.getElementById('vw-map-in-theme').value,
      width: parseInt(document.getElementById('vw-map-in-w').value || '2400', 10),
      height: parseInt(document.getElementById('vw-map-in-h').value || '1600', 10),
      spawn_x: parseInt(document.getElementById('vw-map-in-sx').value || '1200', 10),
      spawn_y: parseInt(document.getElementById('vw-map-in-sy').value || '800', 10),
      is_pass_through_all: document.getElementById('vw-map-in-pass').checked
    };

    const res = await fetch(`${state.apiBase}/api/admin/maps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
      if (payload.map_id === state.currentMapId) {
        await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
      }
    }
  }

  async function deleteAdminMap(mapId) {
    if (!state.apiBase) return;
    const res = await fetch(`${state.apiBase}/api/admin/maps/${mapId}`, { method: 'DELETE' });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
      if (state.currentMapId === mapId) await loadMapFromServer('village_plaza', 1200, 850);
    }
  }

  function resetPortalForm() {
    document.getElementById('vw-portal-in-id').value = '';
    document.getElementById('vw-portal-in-label').value = '';
    document.getElementById('vw-portal-in-type').value = 'portal';
    document.getElementById('vw-portal-in-r').value = '65';
  }

  function renderAdminPortalsTable() {
    const tbody = document.getElementById('vw-admin-portal-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const typeNames = {
      portal: '입구/포털',
      edge_east: '동쪽 끝 경계',
      edge_west: '서쪽 끝 경계',
      edge_north: '북쪽 끝 경계',
      edge_south: '남쪽 끝 경계'
    };

    const mapNameLookup = {};
    state.adminMapsCache.forEach(m => { mapNameLookup[m.map_id] = m.name; });

    const { search, fromMap, sortBy, sortDir, pageSize } = state.portalFilter;
    let filtered = state.adminPortalsCache.filter(p => {
      if (fromMap && p.from_map_id !== fromMap) return false;
      if (search) {
        const fromName = (mapNameLookup[p.from_map_id] || '').toLowerCase();
        const toName = (mapNameLookup[p.to_map_id] || '').toLowerCase();
        const hay = `${p.label} ${p.from_map_id} ${fromName} ${p.to_map_id} ${toName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let va = a[sortBy] ?? '';
      let vb = b[sortBy] ?? '';
      let cmp = (typeof va === 'number' && typeof vb === 'number')
        ? (va - vb)
        : String(va).localeCompare(String(vb), 'ko');
      return sortDir === 'desc' ? -cmp : cmp;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (state.portalFilter.page > totalPages) state.portalFilter.page = totalPages;
    const currentPage = state.portalFilter.page;
    const startIdx = (currentPage - 1) * pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + pageSize);

    const pageInfoEl = document.getElementById('vw-portal-page-info');
    if (pageInfoEl) pageInfoEl.innerText = `총 ${totalCount}개 (${currentPage} / ${totalPages} 페이지)`;
    const prevBtn = document.getElementById('vw-portal-prev');
    const nextBtn = document.getElementById('vw-portal-next');
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

    if (pageItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:16px;">조건에 맞는 입구·연결 데이터가 없습니다.</td></tr>`;
      return;
    }

    pageItems.forEach(p => {
      const fromTitle = mapNameLookup[p.from_map_id] ? `${mapNameLookup[p.from_map_id]} (${p.from_map_id})` : p.from_map_id;
      const toTitle = mapNameLookup[p.to_map_id] ? `${mapNameLookup[p.to_map_id]} (${p.to_map_id})` : p.to_map_id;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${fromTitle}</td>
        <td>${typeNames[p.portal_type] || p.portal_type}</td>
        <td><strong>${p.label}</strong> (${p.x}, ${p.y})</td>
        <td>${toTitle} (${p.target_x}, ${p.target_y})</td>
        <td style="display:flex; gap:4px;">
          <button type="button" class="vw-btn vw-btn-sm" data-edit="${p.id}">수정</button>
          <button type="button" class="vw-btn vw-btn-sm" style="background:#bf616a;" data-del="${p.id}">삭제</button>
        </td>
      `;
      tr.querySelector('[data-edit]').onclick = () => {
        document.getElementById('vw-portal-in-id').value = p.id;
        document.getElementById('vw-portal-in-from').value = p.from_map_id;
        document.getElementById('vw-portal-in-type').value = p.portal_type;
        document.getElementById('vw-portal-in-label').value = p.label;
        document.getElementById('vw-portal-in-x').value = p.x;
        document.getElementById('vw-portal-in-y').value = p.y;
        document.getElementById('vw-portal-in-r').value = p.radius;
        document.getElementById('vw-portal-in-to').value = p.to_map_id;
        document.getElementById('vw-portal-in-tx').value = p.target_x;
        document.getElementById('vw-portal-in-ty').value = p.target_y;
      };
      tr.querySelector('[data-del]').onclick = () => deleteAdminPortal(p.id);
      tbody.appendChild(tr);
    });
  }

  async function saveAdminPortal() {
    if (!state.apiBase) return;
    const rawId = document.getElementById('vw-portal-in-id').value;
    const payload = {
      id: rawId ? parseInt(rawId, 10) : null,
      from_map_id: document.getElementById('vw-portal-in-from').value,
      portal_type: document.getElementById('vw-portal-in-type').value,
      label: document.getElementById('vw-portal-in-label').value.trim(),
      x: parseInt(document.getElementById('vw-portal-in-x').value || '0', 10),
      y: parseInt(document.getElementById('vw-portal-in-y').value || '0', 10),
      radius: parseInt(document.getElementById('vw-portal-in-r').value || '65', 10),
      to_map_id: document.getElementById('vw-portal-in-to').value,
      target_x: parseInt(document.getElementById('vw-portal-in-tx').value || '600', 10),
      target_y: parseInt(document.getElementById('vw-portal-in-ty').value || '720', 10)
    };

    const res = await fetch(`${state.apiBase}/api/admin/portals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      resetPortalForm();
      await refreshAdminWorldData();
      await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
    }
  }

  async function deleteAdminPortal(portalId) {
    if (!state.apiBase) return;
    const res = await fetch(`${state.apiBase}/api/admin/portals/${portalId}`, { method: 'DELETE' });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
      await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
    }
  }

  // --- 탭 3: 사물(오브젝트) 종류 & 배치 관리 ---
  function renderAdminAssetsList() {
    const chipBox = document.getElementById('vw-asset-chip-list');
    const objAssetSel = document.getElementById('vw-obj-in-asset');
    if (objAssetSel) objAssetSel.innerHTML = '';
    if (chipBox) chipBox.innerHTML = '';

    const modeBadges = { pixel: 'PIXEL', svg: 'SVG', image: 'IMG' };

    state.adminAssetsCache.forEach(a => {
      if (objAssetSel) {
        objAssetSel.appendChild(new Option(`${a.name} [${modeBadges[a.render_mode] || a.render_mode}]`, a.asset_id));
      }
      if (chipBox) {
        const chip = document.createElement('span');
        chip.style.cssText = 'background:#2e3440; border:1px solid #4c566a; padding:3px 8px; border-radius:12px; display:inline-flex; align-items:center; gap:5px;';
        const isBuiltin = ['pixel_tree', 'shop_building', 'fountain'].includes(a.asset_id);
        chip.innerHTML = `
          <span><strong>${a.name}</strong> (${modeBadges[a.render_mode] || a.render_mode})</span>
          ${!isBuiltin ? `<button type="button" style="background:none; border:none; color:#bf616a; cursor:pointer; font-weight:bold; padding:0 2px;">×</button>` : ''}
        `;
        const delBtn = chip.querySelector('button');
        if (delBtn) delBtn.onclick = () => deleteAdminAsset(a.asset_id);
        chipBox.appendChild(chip);
      }
    });
  }

  async function saveAdminAsset() {
    if (!state.apiBase) return;
    const w = parseInt(document.getElementById('vw-asset-in-w').value || '80', 10);
    const h = parseInt(document.getElementById('vw-asset-in-h').value || '96', 10);
    const hasCol = document.getElementById('vw-asset-in-col').checked;

    const payload = {
      asset_id: document.getElementById('vw-asset-in-id').value.trim(),
      name: document.getElementById('vw-asset-in-name').value.trim(),
      render_mode: document.getElementById('vw-asset-in-mode').value,
      image_data: state.uploadedAssetDataUrl || null,
      width: w,
      height: h,
      has_collision: hasCol,
      col_w: Math.max(16, Math.round(w * 0.45)),
      col_h: Math.max(12, Math.round(h * 0.22)),
      col_offset_x: Math.round(w * 0.27),
      col_offset_y: Math.round(h * 0.72)
    };

    const res = await fetch(`${state.apiBase}/api/admin/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      state.uploadedAssetDataUrl = '';
      document.getElementById('vw-asset-in-id').value = '';
      document.getElementById('vw-asset-in-name').value = '';
      document.getElementById('vw-asset-in-file').value = '';
      const prevImg = document.getElementById('vw-asset-preview');
      if (prevImg) prevImg.style.display = 'none';
      await refreshAdminWorldData();
    }
  }

  async function deleteAdminAsset(assetId) {
    if (!state.apiBase) return;
    const res = await fetch(`${state.apiBase}/api/admin/assets/${assetId}`, { method: 'DELETE' });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
      await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
    }
  }

  function resetObjectForm() {
    document.getElementById('vw-obj-in-id').value = '';
    document.getElementById('vw-obj-in-label').value = '';
    document.getElementById('vw-obj-in-scale').value = '1.0';
  }

  function renderAdminObjectsTable() {
    const tbody = document.getElementById('vw-admin-obj-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const mapNameLookup = {};
    state.adminMapsCache.forEach(m => { mapNameLookup[m.map_id] = m.name; });
    const assetLookup = {};
    state.adminAssetsCache.forEach(a => { assetLookup[a.asset_id] = a; });

    const { search, mapId, pageSize } = state.objFilter;
    let filtered = state.adminObjectsCache.filter(o => {
      if (mapId && o.map_id !== mapId) return false;
      if (search) {
        const aName = (assetLookup[o.asset_id]?.name || o.asset_id).toLowerCase();
        const mName = (mapNameLookup[o.map_id] || o.map_id).toLowerCase();
        const hay = `${aName} ${o.label || ''} ${mName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (state.objFilter.page > totalPages) state.objFilter.page = totalPages;
    const currentPage = state.objFilter.page;
    const startIdx = (currentPage - 1) * pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + pageSize);

    const infoEl = document.getElementById('vw-obj-page-info');
    if (infoEl) infoEl.innerText = `총 ${totalCount}개 (${currentPage} / ${totalPages} 페이지)`;
    document.getElementById('vw-obj-prev').disabled = currentPage <= 1;
    document.getElementById('vw-obj-next').disabled = currentPage >= totalPages;

    if (pageItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:14px;">배치된 사물이 없습니다.</td></tr>`;
      return;
    }

    pageItems.forEach(o => {
      const assetInfo = assetLookup[o.asset_id];
      const assetTitle = assetInfo ? `${assetInfo.name} (${assetInfo.render_mode.toUpperCase()})` : o.asset_id;
      const mapTitle = mapNameLookup[o.map_id] || o.map_id;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${mapTitle}</td>
        <td><strong>${assetTitle}</strong></td>
        <td>${o.label || '-'}</td>
        <td>(${o.x}, ${o.y}) ×${o.scale}</td>
        <td style="display:flex; gap:4px;">
          <button type="button" class="vw-btn vw-btn-sm" data-edit="${o.id}">수정</button>
          <button type="button" class="vw-btn vw-btn-sm" style="background:#bf616a;" data-del="${o.id}">제거</button>
        </td>
      `;
      tr.querySelector('[data-edit]').onclick = () => {
        document.getElementById('vw-obj-in-id').value = o.id;
        document.getElementById('vw-obj-in-map').value = o.map_id;
        document.getElementById('vw-obj-in-asset').value = o.asset_id;
        document.getElementById('vw-obj-in-label').value = o.label || '';
        document.getElementById('vw-obj-in-x').value = o.x;
        document.getElementById('vw-obj-in-y').value = o.y;
        document.getElementById('vw-obj-in-scale').value = o.scale;
      };
      tr.querySelector('[data-del]').onclick = () => deleteAdminObject(o.id);
      tbody.appendChild(tr);
    });
  }

  async function saveAdminObject() {
    if (!state.apiBase) return;
    const rawId = document.getElementById('vw-obj-in-id').value;
    const payload = {
      id: rawId ? parseInt(rawId, 10) : null,
      map_id: document.getElementById('vw-obj-in-map').value,
      asset_id: document.getElementById('vw-obj-in-asset').value,
      label: document.getElementById('vw-obj-in-label').value.trim(),
      x: parseInt(document.getElementById('vw-obj-in-x').value || '1200', 10),
      y: parseInt(document.getElementById('vw-obj-in-y').value || '800', 10),
      scale: parseFloat(document.getElementById('vw-obj-in-scale').value || '1.0')
    };

    const res = await fetch(`${state.apiBase}/api/admin/objects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      resetObjectForm();
      await refreshAdminWorldData();
      await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
    }
  }

  async function deleteAdminObject(objectId) {
    if (!state.apiBase) return;
    const res = await fetch(`${state.apiBase}/api/admin/objects/${objectId}`, { method: 'DELETE' });
    const data = await res.json();
    document.getElementById('vw-admin-msg').innerText = data.message || '';
    if (data.status === 'ok') {
      await refreshAdminWorldData();
      await loadMapFromServer(state.currentMapId, state.player ? state.player.x : null, state.player ? state.player.y : null);
    }
  }

  // --- 캐릭터 선택 로직 ---
  function selectAvatar(avatarId) {
    state.myAvatarId = avatarId;
    try { localStorage.setItem('vw_selected_avatar', avatarId); } catch (e) {}
    if (state.player) state.player.setTexture(getAvatarTextureKey(avatarId));
    closeAvatarModal();
    syncWithServer(true);
  }

  function openAvatarModal() {
    const modal = document.getElementById('vw-avatar-modal');
    const grid = document.getElementById('vw-avatar-grid');
    if (!modal || !grid) return;

    grid.innerHTML = '';
    AVATAR_PRESETS.forEach(preset => {
      const card = document.createElement('div');
      card.className = 'vw-avatar-card' + (preset.id === state.myAvatarId ? ' selected' : '');
      let imgSrc = '';
      if (state.activeScene && state.activeScene.textures) {
        imgSrc = state.activeScene.textures.getBase64(getAvatarTextureKey(preset.id));
      }
      card.innerHTML = `
        ${imgSrc ? `<img src="${imgSrc}" alt="${preset.name}">` : ''}
        <div class="vw-avatar-name">${preset.name}</div>
        <div class="vw-avatar-desc">${preset.desc}</div>
      `;
      card.onclick = () => selectAvatar(preset.id);
      grid.appendChild(card);
    });
    modal.style.display = 'flex';
  }

  function closeAvatarModal() {
    const modal = document.getElementById('vw-avatar-modal');
    if (modal) modal.style.display = 'none';
  }

  function generatePixelCharacterTexture(scene, key, cloakColor, hairColor, trimColor, hatType = 'none', gender = 'm') {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(24, 42, 28, 12);

    g.fillStyle(gender === 'f' ? 0x4b5563 : 0x2e3440, 1);
    g.fillRect(17, 35, 5, 7);
    g.fillRect(26, 35, 5, 7);

    g.fillStyle(cloakColor, 1);
    g.fillRect(14, 21, 20, 14);
    if (gender === 'f') g.fillRect(12, 30, 24, 6);
    g.fillStyle(trimColor, 1);
    g.fillRect(22, 21, 4, 14);

    g.fillStyle(cloakColor, 1);
    g.fillRect(10, 23, 4, 10);
    g.fillRect(34, 23, 4, 10);

    if (gender === 'f') {
      g.fillStyle(hairColor, 1);
      g.fillRect(11, 11, 4, 17);
      g.fillRect(33, 11, 4, 17);
    }

    g.fillStyle(0xffd5b8, 1);
    g.fillRect(15, 10, 18, 12);

    g.fillStyle(hairColor, 1);
    g.fillRect(14, 8, 20, 4);
    g.fillRect(13, 10, 3, 7);
    g.fillRect(32, 10, 3, 7);

    g.fillStyle(0x1a1d24, 1);
    g.fillRect(18, 14, 3, 4);
    g.fillRect(27, 14, 3, 4);
    if (gender === 'f') {
      g.fillStyle(0xf43f5e, 0.65);
      g.fillRect(16, 17, 2, 2);
      g.fillRect(30, 17, 2, 2);
    }

    if (hatType === 'wizard') {
      g.fillStyle(0x5b21b6, 1);
      g.fillRect(11, 7, 26, 3);
      g.fillRect(16, 3, 16, 4);
      g.fillRect(20, 0, 8, 3);
    } else if (hatType === 'turban') {
      g.fillStyle(0xfbbf24, 1);
      g.fillRect(13, 5, 22, 5);
      g.fillStyle(0xef4444, 1);
      g.fillRect(22, 6, 4, 4);
    } else if (hatType === 'hood') {
      g.fillStyle(0x166534, 1);
      g.fillRect(12, 6, 24, 4);
      g.fillRect(12, 10, 3, 10);
      g.fillRect(33, 10, 3, 10);
    } else if (hatType === 'headband') {
      g.fillStyle(0xef4444, 1);
      g.fillRect(14, 9, 20, 3);
    } else if (hatType === 'gat') {
      g.fillStyle(0x111827, 1);
      g.fillRect(8, 7, 32, 2);
      g.fillRect(17, 2, 14, 5);
    } else if (hatType === 'ribbon') {
      g.fillStyle(0xf43f5e, 1);
      g.fillRect(18, 5, 12, 4);
      g.fillStyle(0xfde047, 1);
      g.fillRect(22, 6, 4, 2);
    } else if (hatType === 'daenggi') {
      g.fillStyle(0xef4444, 1);
      g.fillRect(21, 5, 6, 3);
      g.fillRect(10, 22, 3, 8);
      g.fillRect(35, 22, 3, 8);
    }

    g.generateTexture(key, 48, 48);
    g.clear();
  }

  function preloadCommonTextures(scene) {
    AVATAR_PRESETS.forEach(p => {
      generatePixelCharacterTexture(scene, getAvatarTextureKey(p.id), p.cloak, p.hair, p.trim, p.hat, p.gender);
    });

    generatePixelCharacterTexture(scene, 'vw_npc_tex', 0xd97706, 0x4b5563, 0xfcd34d, 'headband', 'm');
    generatePixelCharacterTexture(scene, 'vw_user_npc_tex', 0x16a34a, 0x1f2937, 0x86efac, 'turban', 'm');

    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(70, 92, 120, 32);
    g.fillStyle(0x7c4a2d, 1);
    g.fillRect(22, 46, 96, 44);
    g.fillStyle(0x5c341d, 1);
    g.fillRect(22, 72, 96, 18);
    g.fillStyle(0xb91c1c, 1);
    g.beginPath();
    g.moveTo(70, 8);
    g.lineTo(132, 42);
    g.lineTo(124, 52);
    g.lineTo(16, 52);
    g.lineTo(8, 42);
    g.closePath();
    g.fillPath();
    g.lineStyle(2, 0xfca5a5, 0.8);
    g.strokePath();
    g.generateTexture('vw_shop_building', 140, 108);
    g.clear();

    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(36, 78, 44, 16);
    g.fillStyle(0x6b4226, 1);
    g.fillRect(30, 50, 12, 28);
    g.fillStyle(0x2d6a4f, 1);
    g.fillCircle(36, 38, 24);
    g.fillStyle(0x40916c, 1);
    g.fillCircle(30, 32, 17);
    g.fillStyle(0x52b788, 1);
    g.fillCircle(42, 34, 15);
    g.generateTexture('vw_pixel_tree', 72, 88);
    g.clear();

    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(90, 72, 168, 86);
    g.fillStyle(0x64748b, 1);
    g.fillEllipse(90, 66, 160, 80);
    g.fillStyle(0x38bdf8, 0.85);
    g.fillEllipse(90, 64, 136, 64);
    g.fillStyle(0x94a3b8, 1);
    g.fillRect(80, 26, 20, 38);
    g.fillStyle(0xe0f2fe, 0.9);
    g.fillEllipse(90, 26, 42, 18);
    g.generateTexture('vw_fountain', 180, 115);
    g.clear();
  }

  function ensureDynamicAssetTextures(scene, assetsMap) {
    return new Promise((resolve) => {
      const pending = [];
      Object.values(assetsMap).forEach(asset => {
        if (BUILTIN_PIXEL_TEXTURES[asset.asset_id]) return;
        const texKey = 'vw_dyn_' + asset.asset_id;
        if (scene.textures.exists(texKey)) return;
        if (!asset.image_data) return;

        pending.push(new Promise((resOne) => {
          const img = new Image();
          img.onload = () => {
            try {
              const tex = scene.textures.addImage(texKey, img);
              if (tex && tex.setFilter) {
                tex.setFilter(asset.render_mode === 'pixel' ? Phaser.Textures.FilterMode.NEAREST : Phaser.Textures.FilterMode.LINEAR);
              }
            } catch (e) {}
            resOne();
          };
          img.onerror = () => resOne();
          img.src = asset.image_data;
        }));
      });

      if (pending.length === 0) resolve();
      else Promise.all(pending).then(() => resolve());
    });
  }

  function renderMapThemeObjects(scene, mapData, portals, mapObjects, assetsMap) {
    const w = mapData.width;
    const h = mapData.height;
    const theme = mapData.theme;

    const g = scene.add.graphics();
    g.setDepth(-1000);

    if (theme === 'indoor_smithy') g.fillStyle(0x3f2e26, 1);
    else if (theme === 'indoor_academy') g.fillStyle(0x5c4033, 1);
    else if (theme === 'forest') g.fillStyle(0x2d4c39, 1);
    else g.fillStyle(0x3a5a40, 1);
    g.fillRect(0, 0, w, h);

    const tileW = 96;
    const tileH = 48;

    for (let y = 0; y <= h + tileH; y += tileH) {
      for (let x = 0; x <= w + tileW; x += tileW) {
        const offsetX = (Math.floor(y / tileH) % 2) * (tileW / 2);
        const cx = x + offsetX;
        const cy = y;
        const isEven = (Math.floor(x / tileW) + Math.floor(y / tileH)) % 2 === 0;

        if (theme === 'plaza') {
          const distFromCenter = Phaser.Math.Distance.Between(cx, cy, w / 2, h / 2);
          if (distFromCenter < 460) {
            g.fillStyle(isEven ? 0x6c757d : 0x5c636a, 1);
            g.lineStyle(1, 0x495057, 0.7);
          } else {
            g.fillStyle(isEven ? 0x3a5a40 : 0x344e41, 1);
            g.lineStyle(1, 0x2d4436, 0.5);
          }
        } else if (theme === 'forest') {
          g.fillStyle(isEven ? 0x2d6a4f : 0x24553f, 1);
          g.lineStyle(1, 0x1b4332, 0.55);
        } else if (theme === 'indoor_smithy') {
          g.fillStyle(isEven ? 0x4a3b32 : 0x3e3129, 1);
          g.lineStyle(1, 0x2b211b, 0.7);
        } else {
          g.fillStyle(isEven ? 0x8d5b4c : 0x7a4e41, 1);
          g.lineStyle(1, 0x5c3a30, 0.65);
        }

        g.beginPath();
        g.moveTo(cx, cy - tileH / 2);
        g.lineTo(cx + tileW / 2, cy);
        g.lineTo(cx, cy + tileH / 2);
        g.lineTo(cx - tileW / 2, cy);
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
    }

    if (theme === 'plaza' && mapData.map_id === 'village_plaza') {
      g.lineStyle(4, 0xadb5bd, 0.6);
      g.strokeEllipse(1200, 800, 920, 520);
    }

    const zoneGraphics = scene.add.graphics();
    zoneGraphics.setDepth(-999);

    state.PASS_THROUGH_ZONES.forEach(zone => {
      zoneGraphics.fillStyle(0x38bdf8, 0.14);
      zoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
      zoneGraphics.lineStyle(2, 0x7dd3fc, 0.45);
      zoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
    });

    portals.forEach(portal => {
      if (portal.portal_type === 'portal') {
        zoneGraphics.fillStyle(0x38bdf8, 0.25);
        zoneGraphics.fillCircle(portal.x, portal.y, portal.radius);
        zoneGraphics.lineStyle(3, 0x7dd3fc, 0.9);
        zoneGraphics.strokeCircle(portal.x, portal.y, portal.radius);

        const pLabel = scene.add.text(portal.x, portal.y - 12, `[입구] ${portal.label}`, {
          fontSize: '12px',
          color: '#e0f2fe',
          backgroundColor: 'rgba(14, 116, 144, 0.85)',
          padding: { x: 6, y: 2 },
          fontStyle: 'bold'
        }).setOrigin(0.5);
        pLabel.setDepth(500);
      } else if (portal.portal_type === 'edge_east') {
        zoneGraphics.fillStyle(0xa3e635, 0.22);
        zoneGraphics.fillRect(w - 50, 0, 50, h);
        const edgeText = scene.add.text(w - 90, h / 2, `▶ ${portal.label}`, {
          fontSize: '14px',
          color: '#ecfccb',
          backgroundColor: 'rgba(54, 83, 20, 0.85)',
          padding: { x: 8, y: 4 },
          fontStyle: 'bold'
        }).setOrigin(0.5);
        edgeText.setDepth(500);
      } else if (portal.portal_type === 'edge_west') {
        zoneGraphics.fillStyle(0xa3e635, 0.22);
        zoneGraphics.fillRect(0, 0, 50, h);
        const edgeText = scene.add.text(95, h / 2, `◀ ${portal.label}`, {
          fontSize: '14px',
          color: '#ecfccb',
          backgroundColor: 'rgba(54, 83, 20, 0.85)',
          padding: { x: 8, y: 4 },
          fontStyle: 'bold'
        }).setOrigin(0.5);
        edgeText.setDepth(500);
      } else if (portal.portal_type === 'edge_north') {
        zoneGraphics.fillStyle(0xa3e635, 0.22);
        zoneGraphics.fillRect(0, 0, w, 50);
        const edgeText = scene.add.text(w / 2, 42, `▲ ${portal.label}`, {
          fontSize: '14px',
          color: '#ecfccb',
          backgroundColor: 'rgba(54, 83, 20, 0.85)',
          padding: { x: 8, y: 4 },
          fontStyle: 'bold'
        }).setOrigin(0.5);
        edgeText.setDepth(500);
      } else if (portal.portal_type === 'edge_south') {
        zoneGraphics.fillStyle(0xa3e635, 0.22);
        zoneGraphics.fillRect(0, h - 50, w, 50);
        const edgeText = scene.add.text(w / 2, h - 42, `▼ ${portal.label}`, {
          fontSize: '14px',
          color: '#ecfccb',
          backgroundColor: 'rgba(54, 83, 20, 0.85)',
          padding: { x: 8, y: 4 },
          fontStyle: 'bold'
        }).setOrigin(0.5);
        edgeText.setDepth(500);
      }
    });

    mapObjects.forEach(obj => {
      const asset = assetsMap[obj.asset_id] || {
        asset_id: obj.asset_id,
        width: 72,
        height: 88,
        has_collision: true,
        col_w: 24,
        col_h: 16,
        col_offset_x: 24,
        col_offset_y: 62
      };

      let texKey = BUILTIN_PIXEL_TEXTURES[obj.asset_id];
      if (!texKey) {
        const dynKey = 'vw_dyn_' + obj.asset_id;
        texKey = scene.textures.exists(dynKey) ? dynKey : 'vw_pixel_tree';
      }

      const scale = obj.scale || 1.0;
      let spriteObj;

      if (asset.has_collision !== false) {
        spriteObj = state.obstacleGroup.create(obj.x, obj.y, texKey);
        if (!BUILTIN_PIXEL_TEXTURES[obj.asset_id] && asset.width && asset.height) {
          spriteObj.setDisplaySize(asset.width * scale, asset.height * scale);
        } else if (scale !== 1.0) {
          spriteObj.setScale(scale);
        }
        spriteObj.refreshBody();
        if (spriteObj.body) {
          spriteObj.body.setSize((asset.col_w || 24) * scale, (asset.col_h || 16) * scale);
          spriteObj.body.setOffset((asset.col_offset_x || 24) * scale, (asset.col_offset_y || 62) * scale);
        }
      } else {
        spriteObj = scene.add.sprite(obj.x, obj.y, texKey);
        if (!BUILTIN_PIXEL_TEXTURES[obj.asset_id] && asset.width && asset.height) {
          spriteObj.setDisplaySize(asset.width * scale, asset.height * scale);
        } else if (scale !== 1.0) {
          spriteObj.setScale(scale);
        }
      }

      spriteObj.setDepth(obj.y + 10);

      if (obj.label) {
        const signY = obj.y - ((asset.height || 88) * scale * 0.52);
        const sign = scene.add.text(obj.x, signY, obj.label, {
          fontSize: '12px',
          color: '#fef08a',
          backgroundColor: 'rgba(0,0,0,0.65)',
          padding: { x: 6, y: 2 }
        }).setOrigin(0.5);
        sign.setDepth(obj.y + 11);
      }
    });
  }

  async function loadMapFromServer(mapId, spawnX, spawnY) {
    if (!state.activeScene) return;

    let mapData = {
      map_id: mapId,
      name: mapId === 'east_forest' ? '동쪽 평화의 숲' : '중앙 마을 광장',
      theme: mapId === 'east_forest' ? 'forest' : 'plaza',
      width: 2400,
      height: 1600,
      spawn_x: 1200,
      spawn_y: 850,
      is_pass_through_all: false
    };
    let portals = [];
    let mapObjects = [];
    const assetsMap = {};

    if (state.apiBase) {
      try {
        const res = await fetch(`${state.apiBase}/api/map/${mapId}`);
        if (res.ok) {
          const payload = await res.json();
          if (payload.map) mapData = payload.map;
          if (payload.portals) portals = payload.portals;
          if (payload.objects) mapObjects = payload.objects;
          if (payload.assets) {
            payload.assets.forEach(a => { assetsMap[a.asset_id] = a; });
          }
        }
      } catch (e) {}
    }

    state.currentMapId = mapData.map_id;
    state.currentMapData = mapData;
    state.currentPortals = portals;
    state.currentAssets = assetsMap;
    state.currentMapObjects = mapObjects;
    state.WORLD_W = mapData.width;
    state.WORLD_H = mapData.height;

    await ensureDynamicAssetTextures(state.activeScene, assetsMap);

    state.PASS_THROUGH_ZONES = portals
      .filter(p => p.portal_type === 'portal')
      .map(p => ({ name: p.label, x: p.x, y: p.y, radius: p.radius }));

    if (mapData.map_id === 'village_plaza') {
      state.PASS_THROUGH_ZONES.unshift({ name: '중앙 광장 안전지대', x: 1200, y: 800, radius: 170 });
    }

    const titleEl = document.getElementById('vw-map-title');
    if (titleEl) titleEl.innerText = mapData.name;

    const targetX = spawnX !== null ? spawnX : mapData.spawn_x;
    const targetY = spawnY !== null ? spawnY : mapData.spawn_y;

    state.lockedPortalKeys.clear();
    portals.forEach((portal, idx) => {
      if (isPlayerInsidePortal(targetX, targetY, portal, 24)) {
        state.lockedPortalKeys.add(getPortalUniqueKey(portal, idx));
      }
    });

    rebuildSceneForCurrentMap(targetX, targetY);
  }

  function rebuildSceneForCurrentMap(spawnX, spawnY) {
    const scene = state.activeScene;
    if (!scene) return;

    scene.children.removeAll(true);
    state.npcSprites = {};
    state.npcLabels = {};
    state.otherPlayers = {};

    scene.physics.world.setBounds(0, 0, state.WORLD_W, state.WORLD_H);
    state.obstacleGroup = scene.physics.add.staticGroup();
    state.characterGroup = scene.physics.add.group({ immovable: true });

    renderMapThemeObjects(
      scene,
      state.currentMapData,
      state.currentPortals,
      state.currentMapObjects,
      state.currentAssets
    );

    state.player = scene.physics.add.sprite(spawnX, spawnY, getAvatarTextureKey(state.myAvatarId));
    state.player.setCollideWorldBounds(true);
    state.player.body.setSize(24, 14);
    state.player.body.setOffset(12, 30);
    state.player.setDepth(state.player.y);

    scene.physics.add.collider(state.player, state.obstacleGroup);
    scene.physics.add.collider(
      state.player,
      state.characterGroup,
      null,
      (playerObj, otherObj) => {
        const myInZone = isPointInPassThroughZone(playerObj.x, playerObj.y);
        const otherInZone = isPointInPassThroughZone(otherObj.x, otherObj.y);
        if (myInZone || otherInZone) return false;
        return true;
      },
      scene
    );

    state.playerLabel = scene.add.text(spawnX, spawnY + 32, `${state.myPlayerName} (나)`, {
      fontSize: '13px',
      color: '#7dd3fc',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      padding: { x: 6, y: 2 },
      fontStyle: 'bold'
    }).setOrigin(0.5);
    state.playerLabel.setDepth(state.player.y + 1);

    scene.cameras.main.setBounds(0, 0, state.WORLD_W, state.WORLD_H);
    scene.cameras.main.startFollow(state.player, true, 0.12, 0.12);

    if (state.minimapCam) {
      state.minimapCam.setZoom(Math.min(150 / state.WORLD_W, 100 / state.WORLD_H));
      state.minimapCam.centerOn(state.WORLD_W / 2, state.WORLD_H / 2);
      state.minimapCam.ignore(state.playerLabel);
    }

    if (scene.onMapRebuilt) scene.onMapRebuilt();

    state.isTransitioningMap = false;
    syncWithServer(true);
  }

  function buildWorldEnvironment(scene) {
    state.activeScene = scene;
    state.currentMapData = {
      map_id: 'village_plaza',
      name: '중앙 마을 광장',
      theme: 'plaza',
      width: 2400,
      height: 1600,
      spawn_x: 1200,
      spawn_y: 850,
      is_pass_through_all: false
    };
    rebuildSceneForCurrentMap(1200, 850);
  }

  function checkPortalsAndMapEdges() {
    if (!state.player || state.isTransitioningMap || !state.currentPortals.length) return;

    const px = state.player.x;
    const py = state.player.y;

    for (let i = 0; i < state.currentPortals.length; i++) {
      const portal = state.currentPortals[i];
      const pKey = getPortalUniqueKey(portal, i);

      if (state.lockedPortalKeys.has(pKey)) {
        if (!isPlayerInsidePortal(px, py, portal, 18)) {
          state.lockedPortalKeys.delete(pKey);
        }
        continue;
      }

      if (isPlayerInsidePortal(px, py, portal, 0)) {
        state.isTransitioningMap = true;
        closeDialog();
        loadMapFromServer(portal.to_map_id, portal.target_x, portal.target_y);
        break;
      }
    }
  }

  function tickSync(time) {
    if (!state.apiBase || !state.player || state.isTransitioningMap) return;
    const interval = state.isMoving ? 140 : 200;
    if (time - state.lastSyncTime >= interval) {
      state.lastSyncTime = time;
      syncWithServer(false);
    }
  }

  async function syncWithServer(force = false) {
    if ((state.isSyncing && !force) || !state.player || !state.apiBase) return;
    state.isSyncing = true;

    try {
      const res = await fetch(`${state.apiBase}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          player_id: state.myPlayerId,
          name: state.myPlayerName,
          avatar_id: state.myAvatarId,
          map_id: state.currentMapId,
          x: Math.round(state.player.x),
          y: Math.round(state.player.y),
          is_moving: state.isMoving,
          view_radius: 850
        })
      });

      if (!res.ok) return;
      const data = await res.json();

      const countEl = document.getElementById('vw-online-count');
      if (countEl) countEl.innerText = data.total_online || 1;

      syncPlayers(data.players || []);
      syncResidents(data.residents || []);
    } catch (e) {
    } finally {
      state.isSyncing = false;
    }
  }

  function syncPlayers(players) {
    const scene = state.activeScene;
    if (!scene || !state.characterGroup) return;

    const currentIds = new Set();

    players.forEach(p => {
      if (p.id === state.myPlayerId) return;
      currentIds.add(p.id);

      const texKey = getAvatarTextureKey(p.avatar_id);

      if (!state.otherPlayers[p.id]) {
        const sprite = state.characterGroup.create(p.x, p.y, texKey);
        sprite.setImmovable(true);
        sprite.body.setSize(24, 14);
        sprite.body.setOffset(12, 30);
        sprite.setDepth(p.y);

        const label = scene.add.text(p.x, p.y + 32, p.name, {
          fontSize: '12px',
          color: '#ffffff',
          backgroundColor: 'rgba(139, 92, 246, 0.85)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);
        label.setDepth(p.y + 1);
        if (state.ignoreLabelsCallback) state.ignoreLabelsCallback(label);

        state.otherPlayers[p.id] = { sprite, label };
      } else {
        const target = state.otherPlayers[p.id];
        if (target.sprite.texture.key !== texKey) target.sprite.setTexture(texKey);
        target.label.setText(p.name);
        target.sprite.setDepth(p.y);
        target.label.setDepth(p.y + 1);

        const inZone = isPointInPassThroughZone(p.x, p.y);
        target.sprite.setAlpha(inZone ? 0.72 : 1.0);

        if (p.is_moving || Math.abs(target.sprite.x - p.x) > 2 || Math.abs(target.sprite.y - p.y) > 2) {
          scene.tweens.add({ targets: target.sprite, x: p.x, y: p.y, duration: 140, ease: 'Linear' });
          scene.tweens.add({ targets: target.label, x: p.x, y: p.y + 32, duration: 140, ease: 'Linear' });
        }
      }
    });

    Object.keys(state.otherPlayers).forEach(id => {
      if (!currentIds.has(id)) {
        state.otherPlayers[id].sprite.destroy();
        state.otherPlayers[id].label.destroy();
        delete state.otherPlayers[id];
      }
    });
  }

  function syncResidents(residents) {
    const scene = state.activeScene;
    if (!scene || !state.characterGroup) return;

    const currentNpcIds = new Set();

    residents.forEach(npc => {
      currentNpcIds.add(npc.id);
      const tex = npc.occupied_by_user ? 'vw_user_npc_tex' : 'vw_npc_tex';

      if (!state.npcSprites[npc.id]) {
        const sprite = state.characterGroup.create(npc.x, npc.y, tex);
        sprite.setImmovable(true);
        sprite.body.setSize(24, 14);
        sprite.body.setOffset(12, 30);
        sprite.npcData = npc;
        sprite.setDepth(npc.y);
        state.npcSprites[npc.id] = sprite;

        const label = scene.add.text(npc.x, npc.y + 32, npc.name, {
          fontSize: '12px',
          color: '#fde047',
          backgroundColor: 'rgba(0,0,0,0.65)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);
        label.setDepth(npc.y + 1);
        if (state.ignoreLabelsCallback) state.ignoreLabelsCallback(label);
        state.npcLabels[npc.id] = label;
      } else {
        const sprite = state.npcSprites[npc.id];
        sprite.setTexture(tex);
        sprite.npcData = npc;
        sprite.setDepth(npc.y);
        state.npcLabels[npc.id].setDepth(npc.y + 1);

        const inZone = isPointInPassThroughZone(npc.x, npc.y);
        sprite.setAlpha(inZone ? 0.75 : 1.0);

        scene.tweens.add({ targets: sprite, x: npc.x, y: npc.y, duration: 1000, ease: 'Power1' });
        scene.tweens.add({ targets: state.npcLabels[npc.id], x: npc.x, y: npc.y + 32, duration: 1000, ease: 'Power1' });
        state.npcLabels[npc.id].setText(npc.name);
      }
    });

    Object.keys(state.npcSprites).forEach(id => {
      if (!currentNpcIds.has(id)) {
        state.npcSprites[id].destroy();
        state.npcLabels[id].destroy();
        delete state.npcSprites[id];
        delete state.npcLabels[id];
      }
    });
  }

  function updatePlayerDepthAndHud(time, isMovingNow) {
    if (!state.player) return;
    state.isMoving = Boolean(isMovingNow);
    state.player.setDepth(state.player.y);

    const myInZone = isPointInPassThroughZone(state.player.x, state.player.y);
    state.player.setAlpha(myInZone ? 0.75 : 1.0);

    if (state.playerLabel) {
      state.playerLabel.setPosition(state.player.x, state.player.y + 32);
      state.playerLabel.setDepth(state.player.y + 1);
    }
    const coordsEl = document.getElementById('vw-coords');
    if (coordsEl) {
      const zoneTag = myInZone ? ' [통과]' : '';
      coordsEl.innerText = `${Math.round(state.player.x)}, ${Math.round(state.player.y)}${zoneTag}`;
    }

    checkPortalsAndMapEdges();
    if (typeof time === 'number') tickSync(time);
  }

  function getNearestNpc(maxDist = 110) {
    if (!state.player) return null;
    let nearest = null;
    let minDist = maxDist;

    Object.values(state.npcSprites).forEach(sprite => {
      const dist = Phaser.Math.Distance.Between(state.player.x, state.player.y, sprite.x, sprite.y);
      if (dist < minDist) {
        minDist = dist;
        nearest = sprite.npcData;
      }
    });
    return nearest;
  }

  function openNearestNpcDialog() {
    const nearest = getNearestNpc(110);
    if (nearest) openNpcDialog(nearest);
  }

  // --- 상인 다중 품목 장바구니 UI 로직 ---
  function getNpcShopItems(npc) {
    if (Array.isArray(npc.shop_items) && npc.shop_items.length > 0) {
      return npc.shop_items;
    }
    return [{
      item_id: npc.item_id || 'item_gukbap',
      name: npc.item || '상품',
      price: npc.price || 10
    }];
  }

  function switchTradeMode(mode) {
    state.tradeMode = mode === 'sell' ? 'sell' : 'buy';
    const tabBuy = document.getElementById('vw-trade-tab-buy');
    const tabSell = document.getElementById('vw-trade-tab-sell');
    if (tabBuy) tabBuy.classList.toggle('active', state.tradeMode === 'buy');
    if (tabSell) tabSell.classList.toggle('active', state.tradeMode === 'sell');
    renderTradeList();
  }

  function updateTradeActionButton() {
    const btn = document.getElementById('vw-btn-trade-exec');
    if (!btn || !state.selectedNpc) return;

    if (state.tradeMode === 'buy') {
      const shopItems = getNpcShopItems(state.selectedNpc);
      let totalQty = 0;
      let totalCost = 0;
      shopItems.forEach(it => {
        const q = Math.max(0, state.buyCart[it.item_id] || 0);
        totalQty += q;
        totalCost += (it.price || 10) * q;
      });
      btn.innerText = `일괄 구매하기 (${totalQty}개 · ${totalCost} P)`;
      btn.disabled = totalQty === 0;
    } else {
      let totalQty = 0;
      let totalGain = 0;
      state.userInventory.forEach(it => {
        const q = Math.max(0, Math.min(it.quantity, state.sellCart[it.item_id] || 0));
        const unitSell = Math.max(1, Math.round((it.base_price || 10) * 0.7));
        totalQty += q;
        totalGain += unitSell * q;
      });
      btn.innerText = `일괄 판매하기 (${totalQty}개 · +${totalGain} P)`;
      btn.disabled = totalQty === 0;
    }
  }

  function renderTradeList() {
    const listEl = document.getElementById('vw-trade-list');
    if (!listEl || !state.selectedNpc) return;
    listEl.innerHTML = '';

    const dlgPtsEl = document.getElementById('vw-dialog-points');
    if (dlgPtsEl) dlgPtsEl.innerText = state.userPoints;

    const ownedLookup = {};
    state.userInventory.forEach(it => { ownedLookup[it.item_id] = it.quantity; });

    if (state.tradeMode === 'buy') {
      const shopItems = getNpcShopItems(state.selectedNpc);
      shopItems.forEach(it => {
        const curQty = Math.max(0, state.buyCart[it.item_id] || 0);
        const unitPrice = it.price || 10;
        const ownedCnt = ownedLookup[it.item_id] || 0;
        const meta = state.itemsCatalogMap[it.item_id] || {};
        const effects = [];
        if (meta.hunger_restore) effects.push(`포만 +${meta.hunger_restore}`);
        if (meta.thirst_restore) effects.push(`갈증 +${meta.thirst_restore}`);
        if (meta.stamina_restore) effects.push(`체력 +${meta.stamina_restore}`);

        const row = document.createElement('div');
        row.className = 'vw-trade-row' + (curQty > 0 ? ' has-qty' : '');
        row.innerHTML = `
          <div style="flex:1; min-width:170px;">
            <div><strong style="color:#eceff4; font-size:13px;">${it.name}</strong> <span style="color:#ebcb8b; font-weight:bold; font-size:12px;">(${unitPrice} P)</span></div>
            <div style="font-size:11px; color:#94a3b8;">가방 보유: ${ownedCnt}개${effects.length ? ` · ${effects.join(', ')}` : ''}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:12px; color:#a3be8c; min-width:56px; text-align:right; font-weight:bold;">${curQty > 0 ? `${unitPrice * curQty} P` : '-'}</span>
            <div class="vw-qty-box">
              <button type="button" class="vw-btn vw-btn-sm" data-minus="1">-</button>
              <input type="number" min="0" max="999" value="${curQty}" />
              <button type="button" class="vw-btn vw-btn-sm" data-plus="1">+</button>
              <button type="button" class="vw-btn vw-btn-sm" data-max="1">최대</button>
            </div>
          </div>
        `;

        const inp = row.querySelector('input');
        const setQty = (val) => {
          const clamped = Math.max(0, Math.min(999, parseInt(val || '0', 10) || 0));
          if (clamped === 0) delete state.buyCart[it.item_id];
          else state.buyCart[it.item_id] = clamped;
          renderTradeList();
        };

        inp.onchange = () => setQty(inp.value);
        row.querySelector('[data-minus]').onclick = () => setQty(curQty - 1);
        row.querySelector('[data-plus]').onclick = () => setQty(curQty + 1);
        row.querySelector('[data-max]').onclick = () => {
          // 다른 품목에 이미 할당된 포인트를 제외한 잔액 한도 계산
          let usedByOthers = 0;
          shopItems.forEach(other => {
            if (other.item_id !== it.item_id) {
              usedByOthers += (other.price || 10) * (state.buyCart[other.item_id] || 0);
            }
          });
          const remainPts = Math.max(0, state.userPoints - usedByOthers);
          const maxCan = Math.floor(remainPts / Math.max(1, unitPrice));
          setQty(maxCan);
        };

        listEl.appendChild(row);
      });
    } else {
      if (!state.userInventory.length) {
        listEl.innerHTML = `<div style="text-align:center; color:#94a3b8; padding:18px; background:#252b37; border-radius:7px; font-size:12px;">가방에 판매할 아이템이 없습니다.</div>`;
      } else {
        state.userInventory.forEach(it => {
          const curQty = Math.max(0, Math.min(it.quantity, state.sellCart[it.item_id] || 0));
          const unitSell = Math.max(1, Math.round((it.base_price || 10) * 0.7));

          const row = document.createElement('div');
          row.className = 'vw-trade-row' + (curQty > 0 ? ' has-qty' : '');
          row.innerHTML = `
            <div style="flex:1; min-width:170px;">
              <div><strong style="color:#eceff4; font-size:13px;">${it.name}</strong> <span style="color:#a3be8c; font-size:12px;">(보유 ${it.quantity}개)</span></div>
              <div style="font-size:11px; color:#94a3b8;">매입가: 개당 +${unitSell} P</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:12px; color:#ebcb8b; min-width:60px; text-align:right; font-weight:bold;">${curQty > 0 ? `+${unitSell * curQty} P` : '-'}</span>
              <div class="vw-qty-box">
                <button type="button" class="vw-btn vw-btn-sm" data-minus="1">-</button>
                <input type="number" min="0" max="${it.quantity}" value="${curQty}" />
                <button type="button" class="vw-btn vw-btn-sm" data-plus="1">+</button>
                <button type="button" class="vw-btn vw-btn-sm" data-all="1">전체</button>
              </div>
            </div>
          `;

          const inp = row.querySelector('input');
          const setQty = (val) => {
            const clamped = Math.max(0, Math.min(it.quantity, parseInt(val || '0', 10) || 0));
            if (clamped === 0) delete state.sellCart[it.item_id];
            else state.sellCart[it.item_id] = clamped;
            renderTradeList();
          };

          inp.onchange = () => setQty(inp.value);
          row.querySelector('[data-minus]').onclick = () => setQty(curQty - 1);
          row.querySelector('[data-plus]').onclick = () => setQty(curQty + 1);
          row.querySelector('[data-all]').onclick = () => setQty(it.quantity);

          listEl.appendChild(row);
        });
      }
    }

    updateTradeActionButton();
  }

  function openNpcDialog(npc) {
    state.selectedNpc = npc;
    state.buyCart = {};
    state.sellCart = {};
    state.tradeMode = 'buy';

    const items = getNpcShopItems(npc);
    const previewNames = items.map(it => `${it.name}(${it.price}P)`).join(', ');

    document.getElementById('vw-dialog-title').innerText = `${npc.name} - [${npc.role}]`;
    document.getElementById('vw-dialog-text').innerText =
      `취급 품목: ${previewNames}\n원하는 아이템들의 수량을 조절한 뒤 아래 일괄 거래 버튼을 누르세요.`;

    switchTradeMode('buy');
    document.getElementById('vw-dialog-box').style.display = 'block';
  }

  async function sendAction(action) {
    if (!state.selectedNpc || !state.apiBase) return;
    const npc = state.selectedNpc;

    if (action === 'buy_cart') {
      const shopItems = getNpcShopItems(npc);
      const cartLines = [];
      let totalCost = 0;

      shopItems.forEach(it => {
        const q = Math.max(0, state.buyCart[it.item_id] || 0);
        if (q > 0) {
          cartLines.push({ item_id: it.item_id, name: it.name, price: it.price || 10, quantity: q });
          totalCost += (it.price || 10) * q;
        }
      });

      if (!cartLines.length) return;
      if (state.userPoints < totalCost) {
        document.getElementById('vw-dialog-text').innerText =
          `포인트가 부족합니다! (보유: ${state.userPoints} P / 필요: ${totalCost} P)`;
        return;
      }

      const prevPoints = state.userPoints;
      const prevInventory = state.userInventory.map(it => ({ ...it }));
      const prevCart = { ...state.buyCart };

      // 1) 화면부터 0.01초 만에 즉시 선반영
      const nextInventory = prevInventory.map(it => ({ ...it }));
      cartLines.forEach(line => {
        const existing = nextInventory.find(it => it.item_id === line.item_id);
        if (existing) {
          existing.quantity += line.quantity;
        } else {
          const meta = state.itemsCatalogMap[line.item_id] || {
            item_id: line.item_id,
            name: line.name,
            category: 'trade',
            description: '',
            base_price: line.price,
            hunger_restore: 0,
            thirst_restore: 0,
            stamina_restore: 0
          };
          nextInventory.push({ ...meta, quantity: line.quantity });
        }
      });

      state.buyCart = {};
      applyWalletAndInventory({ points: prevPoints - totalCost, ...state.userStats }, nextInventory);
      const summary = cartLines.map(l => `${l.name} ${l.quantity}개`).join(', ');
      document.getElementById('vw-dialog-text').innerText =
        `[${npc.name}] ${summary} (총 ${totalCost} P) 일괄 구매 완료!`;

      // 2) 뒤에서 서버 저장
      try {
        const res = await fetch(`${state.apiBase}/api/interact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            npc_id: npc.id,
            action: 'buy_cart',
            cart: cartLines.map(l => ({ item_id: l.item_id, quantity: l.quantity })),
            user_key: state.userStableKey,
            user_name: state.myPlayerName
          })
        });
        const result = await res.json();
        if (result.status === 'ok' && result.wallet) {
          applyWalletAndInventory(result.wallet, result.inventory);
        } else {
          state.buyCart = prevCart;
          applyWalletAndInventory({ points: prevPoints, ...state.userStats }, prevInventory);
          document.getElementById('vw-dialog-text').innerText = result.message || '구매에 실패했습니다.';
        }
      } catch (e) {
        state.buyCart = prevCart;
        applyWalletAndInventory({ points: prevPoints, ...state.userStats }, prevInventory);
      }
      return;
    }

    if (action === 'sell_cart') {
      const cartLines = [];
      let totalGain = 0;

      state.userInventory.forEach(it => {
        const q = Math.max(0, Math.min(it.quantity, state.sellCart[it.item_id] || 0));
        if (q > 0) {
          const unitSell = Math.max(1, Math.round((it.base_price || 10) * 0.7));
          cartLines.push({ item_id: it.item_id, name: it.name, quantity: q, gain: unitSell * q });
          totalGain += unitSell * q;
        }
      });

      if (!cartLines.length) return;

      const prevPoints = state.userPoints;
      const prevInventory = state.userInventory.map(it => ({ ...it }));
      const prevCart = { ...state.sellCart };

      // 1) 화면 즉시 선반영
      const nextInventory = [];
      prevInventory.forEach(it => {
        const sellQ = Math.max(0, Math.min(it.quantity, state.sellCart[it.item_id] || 0));
        const remain = it.quantity - sellQ;
        if (remain > 0) nextInventory.push({ ...it, quantity: remain });
      });

      state.sellCart = {};
      applyWalletAndInventory({ points: prevPoints + totalGain, ...state.userStats }, nextInventory);
      const summary = cartLines.map(l => `${l.name} ${l.quantity}개`).join(', ');
      document.getElementById('vw-dialog-text').innerText =
        `[${npc.name}] ${summary} 일괄 판매 완료! (+${totalGain} P)`;

      // 2) 뒤에서 서버 저장
      try {
        const res = await fetch(`${state.apiBase}/api/interact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            npc_id: npc.id,
            action: 'sell_cart',
            cart: cartLines.map(l => ({ item_id: l.item_id, quantity: l.quantity })),
            user_key: state.userStableKey,
            user_name: state.myPlayerName
          })
        });
        const result = await res.json();
        if (result.status === 'ok' && result.wallet) {
          applyWalletAndInventory(result.wallet, result.inventory);
        } else {
          state.sellCart = prevCart;
          applyWalletAndInventory({ points: prevPoints, ...state.userStats }, prevInventory);
          document.getElementById('vw-dialog-text').innerText = result.message || '판매에 실패했습니다.';
        }
      } catch (e) {
        state.sellCart = prevCart;
        applyWalletAndInventory({ points: prevPoints, ...state.userStats }, prevInventory);
      }
      return;
    }

    const res = await fetch(`${state.apiBase}/api/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        npc_id: npc.id,
        action: action,
        quantity: 1,
        user_key: state.userStableKey,
        user_name: state.myPlayerName
      })
    });
    const result = await res.json();
    document.getElementById('vw-dialog-text').innerText = result.message;
  }

  function closeDialog() {
    const dialogBox = document.getElementById('vw-dialog-box');
    if (dialogBox) dialogBox.style.display = 'none';
    state.selectedNpc = null;
  }

  function isDialogOpen() {
    const dialogBox = document.getElementById('vw-dialog-box');
    const bagModal = document.getElementById('vw-bag-modal');
    const avatarModal = document.getElementById('vw-avatar-modal');
    const adminModal = document.getElementById('vw-admin-modal');
    return (dialogBox && dialogBox.style.display === 'block') ||
           (bagModal && bagModal.style.display === 'flex') ||
           (avatarModal && avatarModal.style.display === 'flex') ||
           (adminModal && adminModal.style.display === 'flex');
  }

  return {
    state,
    cleanup,
    bindDialogButtons,
    fetchLoggedInUserFromServer,
    findApiBaseInBackground,
    preloadCommonTextures,
    buildWorldEnvironment,
    updatePlayerDepthAndHud,
    getNearestNpc,
    openNearestNpcDialog,
    openNpcDialog,
    closeDialog,
    isDialogOpen,
    isPointInPassThroughZone
  };
})();