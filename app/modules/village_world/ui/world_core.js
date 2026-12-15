window.VW_Core = (function () {
  const WORLD_W = 2400;
  const WORLD_H = 1600;
  const START_X = 1200;
  const START_Y = 850;

  // 캐릭터끼리 서로 통과할 수 있는 안전/입구 구역 목록 (원형 구역)
  const PASS_THROUGH_ZONES = [
    { name: '중앙 광장 안전지대', x: 1200, y: 800, radius: 170 },
    { name: '대장간 입구', x: 960, y: 715, radius: 65 },
    { name: '식량 거래소 입구', x: 1440, y: 735, radius: 65 },
    { name: '한국어 학당 입구', x: 1200, y: 1085, radius: 65 }
  ];

  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  const guestDefaultName = '모험가-' + myPlayerId.slice(2, 6);

  const state = {
    WORLD_W,
    WORLD_H,
    START_X,
    START_Y,
    PASS_THROUGH_ZONES,
    userPoints: 100,
    apiBase: null,
    myPlayerId,
    myPlayerName: guestDefaultName,
    selectedNpc: null,
    npcSprites: {},
    npcLabels: {},
    otherPlayers: {},
    player: null,
    playerLabel: null,
    obstacleGroup: null,
    characterGroup: null,
    syncTimer: null,
    isSyncing: false,
    gameInstance: null,
    activeScene: null,
    ignoreLabelsCallback: null
  };

  function isPointInPassThroughZone(x, y) {
    return PASS_THROUGH_ZONES.some(zone => {
      const dx = x - zone.x;
      const dy = y - zone.y;
      return (dx * dx + dy * dy) <= (zone.radius * zone.radius);
    });
  }

  function detectLocalUserName() {
    try {
      const globalCandidates = [
        window.currentUser,
        window.user,
        window.__USER__,
        window.authUser
      ];
      for (const u of globalCandidates) {
        if (u && typeof u === 'object') {
          const name = u.nickname || u.name || u.full_name || u.display_name || u.username || (u.email ? u.email.split('@')[0] : '');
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
              if (name && String(name).trim()) return String(name).trim();
            } catch (e) {}
          } else if (raw.trim() && raw !== 'null' && raw !== 'undefined') {
            return raw.trim();
          }
        }
      }

      const domSelectors = [
        '#user-nickname',
        '#user-display-name',
        '#header-user-name',
        '.user-nickname',
        '.user-name',
        '[data-user-nickname]',
        '[data-user-name]'
      ];
      for (const sel of domSelectors) {
        const el = document.querySelector(sel);
        if (el && el.textContent.trim()) {
          const text = el.textContent.replace(/님$/, '').trim();
          if (text && text !== '로그인' && text !== '게스트') {
            return text;
          }
        }
      }
    } catch (e) {}
    return '';
  }

  async function fetchLoggedInUserFromServer() {
    const token =
      localStorage.getItem('access_token') ||
      localStorage.getItem('token') ||
      sessionStorage.getItem('access_token') ||
      '';

    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const meEndpoints = ['/api/auth/me', '/api/me', '/api/users/me', '/auth/me'];

    for (const url of meEndpoints) {
      try {
        const res = await fetch(url, { headers });
        if (!res.ok) continue;
        const data = await res.json();
        const userObj = data.user || data.data || data;
        if (userObj && typeof userObj === 'object') {
          const name =
            userObj.nickname ||
            userObj.name ||
            userObj.full_name ||
            userObj.display_name ||
            userObj.username ||
            (userObj.email ? userObj.email.split('@')[0] : '');
          if (name && String(name).trim()) {
            state.myPlayerName = String(name).trim();
            if (state.playerLabel) {
              state.playerLabel.setText(`${state.myPlayerName} (나)`);
            }
            return;
          }
        }
      } catch (e) {}
    }
  }

  async function findApiBaseInBackground() {
    const candidates = [
      '/api/village_world',
      '/api/modules/village_world',
      '/village_world',
      '/modules/village_world'
    ];

    try {
      const specRes = await fetch('/openapi.json');
      if (specRes.ok) {
        const spec = await specRes.json();
        const paths = Object.keys(spec.paths || {});
        const syncPath = paths.find(p => p.includes('village_world') && p.endsWith('/api/sync'));
        if (syncPath) {
          candidates.unshift(syncPath.replace(/\/api\/sync$/, ''));
        }
      }
    } catch (e) {}

    for (const base of [...new Set(candidates)]) {
      try {
        const res = await fetch(`${base}/api/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            player_id: state.myPlayerId,
            name: state.myPlayerName,
            x: START_X,
            y: START_Y
          })
        });
        if (res.ok) {
          state.apiBase = base;
          const statusEl = document.getElementById('vw-conn-status');
          if (statusEl) {
            statusEl.innerText = '동기화 중';
            statusEl.style.color = '#a3be8c';
          }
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
      try {
        state.gameInstance.destroy(true);
      } catch (e) {}
      state.gameInstance = null;
    }
    if (state.syncTimer) {
      clearInterval(state.syncTimer);
      state.syncTimer = null;
    }
    state.npcSprites = {};
    state.npcLabels = {};
    state.otherPlayers = {};
    state.player = null;
    state.playerLabel = null;
    state.obstacleGroup = null;
    state.characterGroup = null;
    state.selectedNpc = null;

    const localName = detectLocalUserName();
    state.myPlayerName = localName || guestDefaultName;
  }

  function bindDialogButtons() {
    const btnTalk = document.getElementById('vw-btn-talk');
    const btnBuy = document.getElementById('vw-btn-buy');
    const btnTakeover = document.getElementById('vw-btn-takeover');
    const btnClose = document.getElementById('vw-btn-close');

    if (btnTalk) btnTalk.onclick = () => sendAction('talk');
    if (btnBuy) btnBuy.onclick = () => sendAction('buy');
    if (btnTakeover) btnTakeover.onclick = () => sendAction('takeover');
    if (btnClose) btnClose.onclick = closeDialog;
  }

  function generatePixelCharacterTexture(scene, key, cloakColor, hairColor, trimColor) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(24, 42, 28, 12);

    g.fillStyle(0x2e3440, 1);
    g.fillRect(16, 34, 6, 8);
    g.fillRect(26, 34, 6, 8);

    g.fillStyle(cloakColor, 1);
    g.fillRect(14, 20, 20, 16);
    g.fillStyle(trimColor, 1);
    g.fillRect(22, 20, 4, 16);

    g.fillStyle(cloakColor, 1);
    g.fillRect(10, 22, 4, 11);
    g.fillRect(34, 22, 4, 11);

    g.fillStyle(0xffd5b8, 1);
    g.fillRect(15, 8, 18, 13);

    g.fillStyle(hairColor, 1);
    g.fillRect(14, 5, 20, 6);
    g.fillRect(13, 8, 3, 8);
    g.fillRect(32, 8, 3, 8);

    g.fillStyle(0x1a1d24, 1);
    g.fillRect(18, 13, 3, 4);
    g.fillRect(27, 13, 3, 4);

    g.generateTexture(key, 48, 48);
    g.clear();
  }

  function preloadCommonTextures(scene) {
    generatePixelCharacterTexture(scene, 'vw_player_tex', 0x3b6ea5, 0x2b2118, 0x88c0d0);
    generatePixelCharacterTexture(scene, 'vw_other_player_tex', 0x8b5cf6, 0x3d2b1f, 0xeceff4);
    generatePixelCharacterTexture(scene, 'vw_npc_tex', 0xd97706, 0x4b5563, 0xfcd34d);
    generatePixelCharacterTexture(scene, 'vw_user_npc_tex', 0x16a34a, 0x1f2937, 0x86efac);

    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // 2.5D 상점 부스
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

    // 2.5D 도트 나무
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

    // 2.5D 분수대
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

  function buildWorldEnvironment(scene) {
    state.activeScene = scene;
    scene.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);

    // 2.5D 마름모 바닥 타일
    const g = scene.add.graphics();
    g.setDepth(-1000);
    g.fillStyle(0x3a5a40, 1);
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    const tileW = 96;
    const tileH = 48;

    for (let y = 0; y <= WORLD_H + tileH; y += tileH) {
      for (let x = 0; x <= WORLD_W + tileW; x += tileW) {
        const offsetX = (Math.floor(y / tileH) % 2) * (tileW / 2);
        const cx = x + offsetX;
        const cy = y;

        const distFromCenter = Phaser.Math.Distance.Between(cx, cy, 1200, 800);
        const isPlaza = distFromCenter < 460;

        if (isPlaza) {
          g.fillStyle((Math.floor(x / tileW) + Math.floor(y / tileH)) % 2 === 0 ? 0x6c757d : 0x5c636a, 1);
          g.lineStyle(1, 0x495057, 0.7);
        } else {
          g.fillStyle((Math.floor(x / tileW) + Math.floor(y / tileH)) % 2 === 0 ? 0x3a5a40 : 0x344e41, 1);
          g.lineStyle(1, 0x2d4436, 0.5);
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

    g.lineStyle(4, 0xadb5bd, 0.6);
    g.strokeEllipse(1200, 800, 920, 520);

    // 통과 가능 구역(안전지대/입구) 바닥 표시 그리기
    const zoneGraphics = scene.add.graphics();
    zoneGraphics.setDepth(-999);
    PASS_THROUGH_ZONES.forEach(zone => {
      zoneGraphics.fillStyle(0x38bdf8, 0.14);
      zoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
      zoneGraphics.lineStyle(2, 0x7dd3fc, 0.45);
      zoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
    });

    // 고정 장애물 그룹 (분수대, 상점 건물, 나무)
    state.obstacleGroup = scene.physics.add.staticGroup();
    // 다른 캐릭터 및 NPC 그룹 (동적 충돌용)
    state.characterGroup = scene.physics.add.group({ immovable: true });

    // 1. 중앙 분수대 (발밑 타원 중심에만 충돌 영역 설정)
    const fountain = state.obstacleGroup.create(1200, 780, 'vw_fountain');
    fountain.setDepth(fountain.y);
    fountain.body.setSize(136, 48);
    fountain.body.setOffset(22, 42);

    // 2. 상점 건물 3채 (건물 몸체 하단에만 충돌 영역 설정 -> 지붕 뒤로는 걸어갈 수 있음)
    const shopPositions = [
      { x: 960, y: 650, label: '대장간 부스' },
      { x: 1440, y: 670, label: '식량 거래소' },
      { x: 1200, y: 1020, label: '한국어 학당' }
    ];

    shopPositions.forEach(s => {
      const shop = state.obstacleGroup.create(s.x, s.y, 'vw_shop_building');
      shop.setDepth(shop.y);
      shop.body.setSize(96, 36);
      shop.body.setOffset(22, 54);

      const sign = scene.add.text(s.x, s.y - 54, s.label, {
        fontSize: '12px',
        color: '#fef08a',
        backgroundColor: 'rgba(0,0,0,0.65)',
        padding: { x: 6, y: 2 }
      }).setOrigin(0.5);
      sign.setDepth(shop.y + 1);
    });

    // 3. 나무 14그루 (나무 밑동 기둥에만 충돌 영역 설정)
    const treeCoords = [
      [750, 580], [820, 920], [1580, 560], [1620, 940],
      [620, 760], [1780, 780], [1050, 480], [1360, 490],
      [980, 1140], [1420, 1130], [500, 450], [1900, 460],
      [520, 1180], [1880, 1160]
    ];
    treeCoords.forEach(([tx, ty]) => {
      const tree = state.obstacleGroup.create(tx, ty, 'vw_pixel_tree');
      tree.setDepth(ty + 30);
      tree.body.setSize(22, 16);
      tree.body.setOffset(25, 62);
    });

    // 4. 내 플레이어 생성 (발밑 기준으로 충돌 박스 설정)
    state.player = scene.physics.add.sprite(START_X, START_Y, 'vw_player_tex');
    state.player.setCollideWorldBounds(true);
    state.player.body.setSize(24, 14);
    state.player.body.setOffset(12, 30);
    state.player.setDepth(state.player.y);

    // 장애물과는 항상 충돌 (통과 불가)
    scene.physics.add.collider(state.player, state.obstacleGroup);

    // 다른 플레이어·AI 주민과는 '통과 구역' 밖에 있을 때만 충돌!
    scene.physics.add.collider(
      state.player,
      state.characterGroup,
      null,
      (playerObj, otherObj) => {
        const myInZone = isPointInPassThroughZone(playerObj.x, playerObj.y);
        const otherInZone = isPointInPassThroughZone(otherObj.x, otherObj.y);
        // 둘 중 한 명이라도 통과 구역(입구/광장 안전지대)에 있으면 통과 허용(false 반환)
        if (myInZone || otherInZone) {
          return false;
        }
        return true;
      },
      scene
    );

    state.playerLabel = scene.add.text(START_X, START_Y + 32, `${state.myPlayerName} (나)`, {
      fontSize: '13px',
      color: '#7dd3fc',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      padding: { x: 6, y: 2 },
      fontStyle: 'bold'
    }).setOrigin(0.5);
    state.playerLabel.setDepth(state.player.y + 1);

    // 메인 카메라 추적
    scene.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    scene.cameras.main.startFollow(state.player, true, 0.12, 0.12);

    // 주기적 서버 동기화 시작
    state.syncTimer = setInterval(() => {
      if (!document.getElementById('vw-phaser-container')) {
        clearInterval(state.syncTimer);
        return;
      }
      if (state.apiBase) {
        syncWithServer();
      }
    }, 150);
  }

  async function syncWithServer() {
    if (state.isSyncing || !state.player || !state.apiBase) return;
    state.isSyncing = true;

    try {
      const res = await fetch(`${state.apiBase}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          player_id: state.myPlayerId,
          name: state.myPlayerName,
          x: Math.round(state.player.x),
          y: Math.round(state.player.y)
        })
      });

      if (!res.ok) return;
      const data = await res.json();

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

    const countEl = document.getElementById('vw-online-count');
    if (countEl) countEl.innerText = players.length;

    const currentIds = new Set();

    players.forEach(p => {
      if (p.id === state.myPlayerId) return;
      currentIds.add(p.id);

      if (!state.otherPlayers[p.id]) {
        const sprite = state.characterGroup.create(p.x, p.y, 'vw_other_player_tex');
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
        target.label.setText(p.name);
        target.sprite.setDepth(p.y);
        target.label.setDepth(p.y + 1);

        // 통과 구역 안에서는 반투명하게 표시해 통과 가능 상태 시각화
        const inZone = isPointInPassThroughZone(p.x, p.y);
        target.sprite.setAlpha(inZone ? 0.72 : 1.0);

        scene.tweens.add({
          targets: target.sprite,
          x: p.x,
          y: p.y,
          duration: 140,
          ease: 'Linear'
        });
        scene.tweens.add({
          targets: target.label,
          x: p.x,
          y: p.y + 32,
          duration: 140,
          ease: 'Linear'
        });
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

    residents.forEach(npc => {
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

        scene.tweens.add({
          targets: sprite,
          x: npc.x,
          y: npc.y,
          duration: 1000,
          ease: 'Power1'
        });
        scene.tweens.add({
          targets: state.npcLabels[npc.id],
          x: npc.x,
          y: npc.y + 32,
          duration: 1000,
          ease: 'Power1'
        });
        state.npcLabels[npc.id].setText(npc.name);
      }
    });
  }

  function updatePlayerDepthAndHud() {
    if (!state.player) return;
    state.player.setDepth(state.player.y);

    // 내 캐릭터가 통과 가능 구역에 들어가면 살짝 반투명하게 표시
    const myInZone = isPointInPassThroughZone(state.player.x, state.player.y);
    state.player.setAlpha(myInZone ? 0.75 : 1.0);

    if (state.playerLabel) {
      state.playerLabel.setPosition(state.player.x, state.player.y + 32);
      state.playerLabel.setDepth(state.player.y + 1);
    }
    const coordsEl = document.getElementById('vw-coords');
    if (coordsEl) {
      const zoneTag = myInZone ? ' [통과구역]' : '';
      coordsEl.innerText = `${Math.round(state.player.x)}, ${Math.round(state.player.y)}${zoneTag}`;
    }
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
    if (nearest) {
      openNpcDialog(nearest);
    }
  }

  function openNpcDialog(npc) {
    state.selectedNpc = npc;
    document.getElementById('vw-dialog-title').innerText = `${npc.name} - [${npc.role}]`;
    document.getElementById('vw-dialog-text').innerText =
      `판매 물품: ${npc.item} (${npc.price} P)\n원하시는 행동을 선택하세요.`;
    document.getElementById('vw-dialog-box').style.display = 'block';
  }

  async function sendAction(action) {
    if (!state.selectedNpc || !state.apiBase) return;

    if (action === 'buy' && state.userPoints < state.selectedNpc.price) {
      document.getElementById('vw-dialog-text').innerText = '포인트가 부족합니다!';
      return;
    }

    const res = await fetch(`${state.apiBase}/api/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        npc_id: state.selectedNpc.id,
        action: action,
        user_name: state.myPlayerName
      })
    });
    const result = await res.json();

    if (result.status === 'ok' && action === 'buy') {
      state.userPoints -= state.selectedNpc.price;
      document.getElementById('vw-user-points').innerText = state.userPoints;
    }

    document.getElementById('vw-dialog-text').innerText = result.message;
  }

  function closeDialog() {
    const dialogBox = document.getElementById('vw-dialog-box');
    if (dialogBox) dialogBox.style.display = 'none';
    state.selectedNpc = null;
  }

  function isDialogOpen() {
    const dialogBox = document.getElementById('vw-dialog-box');
    return dialogBox && dialogBox.style.display === 'block';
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