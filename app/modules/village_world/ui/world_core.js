window.VW_Core = (function () {
  const WORLD_W = 2400;
  const WORLD_H = 1600;
  const START_X = 1200;
  const START_Y = 850;

  const PASS_THROUGH_ZONES = [
    { name: '중앙 광장 안전지대', x: 1200, y: 800, radius: 170 },
    { name: '대장간 입구', x: 960, y: 715, radius: 65 },
    { name: '식량 거래소 입구', x: 1440, y: 735, radius: 65 },
    { name: '한국어 학당 입구', x: 1200, y: 1085, radius: 65 }
  ];

  // 선택 가능한 6종 도트 캐릭터 프리셋
  const AVATAR_PRESETS = [
    {
      id: 'knight',
      name: '푸른 기사',
      desc: '균형 잡힌 마을 수호자',
      cloak: 0x3b6ea5,
      hair: 0x2b2118,
      trim: 0x88c0d0,
      hat: 'none'
    },
    {
      id: 'mage',
      name: '보랏빛 마법사',
      desc: '고깔모자를 쓴 지혜의 탐구자',
      cloak: 0x7c3aed,
      hair: 0xe2e8f0,
      trim: 0xfde047,
      hat: 'wizard'
    },
    {
      id: 'merchant',
      name: '황금 상인',
      desc: '거래소를 누비는 부호',
      cloak: 0xb45309,
      hair: 0x1f2937,
      trim: 0xfbbf24,
      hat: 'turban'
    },
    {
      id: 'ranger',
      name: '숲의 궁수',
      desc: '초록 망토의 빠른 여행자',
      cloak: 0x15803d,
      hair: 0x78350f,
      trim: 0xa3e635,
      hat: 'hood'
    },
    {
      id: 'warrior',
      name: '붉은 전사',
      desc: '열정 넘치는 개척자',
      cloak: 0xb91c1c,
      hair: 0x111827,
      trim: 0xfca5a5,
      hat: 'headband'
    },
    {
      id: 'scholar',
      name: '학당 선비',
      desc: '갓을 쓴 한국어 학자',
      cloak: 0xf8fafc,
      hair: 0x0f172a,
      trim: 0x38bdf8,
      hat: 'gat'
    }
  ];

  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  const guestDefaultName = '모험가-' + myPlayerId.slice(2, 6);
  const savedAvatar = localStorage.getItem('vw_selected_avatar') || 'knight';

  const state = {
    WORLD_W,
    WORLD_H,
    START_X,
    START_Y,
    PASS_THROUGH_ZONES,
    AVATAR_PRESETS,
    userPoints: 100,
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
    syncTimer: null,
    isSyncing: false,
    gameInstance: null,
    activeScene: null,
    ignoreLabelsCallback: null
  };

  function getAvatarTextureKey(avatarId) {
    const valid = AVATAR_PRESETS.some(a => a.id === avatarId);
    return 'vw_avatar_' + (valid ? avatarId : 'knight');
  }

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
            avatar_id: state.myAvatarId,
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

    const btnAvatar = document.getElementById('vw-btn-avatar');
    const btnAvatarClose = document.getElementById('vw-btn-avatar-close');
    if (btnAvatar) btnAvatar.onclick = openAvatarModal;
    if (btnAvatarClose) btnAvatarClose.onclick = closeAvatarModal;
  }

  function selectAvatar(avatarId) {
    state.myAvatarId = avatarId;
    try {
      localStorage.setItem('vw_selected_avatar', avatarId);
    } catch (e) {}

    if (state.player) {
      state.player.setTexture(getAvatarTextureKey(avatarId));
    }
    closeAvatarModal();
    syncWithServer();
  }

  function openAvatarModal() {
    const modal = document.getElementById('vw-avatar-modal');
    const grid = document.getElementById('vw-avatar-grid');
    if (!modal || !grid) return;

    grid.innerHTML = '';
    AVATAR_PRESETS.forEach(preset => {
      const card = document.createElement('div');
      card.className = 'vw-avatar-card' + (preset.id === state.myAvatarId ? ' selected' : '');

      // 생성된 텍스처를 데이터 URL 이미지로 추출해 미리보기 표시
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

  function generatePixelCharacterTexture(scene, key, cloakColor, hairColor, trimColor, hatType = 'none') {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // 발밑 그림자
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(24, 42, 28, 12);

    // 부츠
    g.fillStyle(0x2e3440, 1);
    g.fillRect(16, 34, 6, 8);
    g.fillRect(26, 34, 6, 8);

    // 의상 몸통
    g.fillStyle(cloakColor, 1);
    g.fillRect(14, 21, 20, 15);
    g.fillStyle(trimColor, 1);
    g.fillRect(22, 21, 4, 15);

    // 팔
    g.fillStyle(cloakColor, 1);
    g.fillRect(10, 23, 4, 10);
    g.fillRect(34, 23, 4, 10);

    // 얼굴
    g.fillStyle(0xffd5b8, 1);
    g.fillRect(15, 10, 18, 12);

    // 머리카락
    g.fillStyle(hairColor, 1);
    g.fillRect(14, 8, 20, 4);
    g.fillRect(13, 10, 3, 7);
    g.fillRect(32, 10, 3, 7);

    // 눈
    g.fillStyle(0x1a1d24, 1);
    g.fillRect(18, 14, 3, 4);
    g.fillRect(27, 14, 3, 4);

    // 캐릭터별 전용 모자/장식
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
      // 전통 갓
      g.fillStyle(0x111827, 1);
      g.fillRect(8, 7, 32, 2);
      g.fillRect(17, 2, 14, 5);
    }

    g.generateTexture(key, 48, 48);
    g.clear();
  }

  function preloadCommonTextures(scene) {
    // 선택 가능한 6종 플레이어 아바타 텍스처 전부 생성
    AVATAR_PRESETS.forEach(p => {
      generatePixelCharacterTexture(scene, getAvatarTextureKey(p.id), p.cloak, p.hair, p.trim, p.hat);
    });

    // AI 주민 및 유저 운영 상인 전용 텍스처
    generatePixelCharacterTexture(scene, 'vw_npc_tex', 0xd97706, 0x4b5563, 0xfcd34d, 'headband');
    generatePixelCharacterTexture(scene, 'vw_user_npc_tex', 0x16a34a, 0x1f2937, 0x86efac, 'turban');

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

    const zoneGraphics = scene.add.graphics();
    zoneGraphics.setDepth(-999);
    PASS_THROUGH_ZONES.forEach(zone => {
      zoneGraphics.fillStyle(0x38bdf8, 0.14);
      zoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
      zoneGraphics.lineStyle(2, 0x7dd3fc, 0.45);
      zoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
    });

    state.obstacleGroup = scene.physics.add.staticGroup();
    state.characterGroup = scene.physics.add.group({ immovable: true });

    const fountain = state.obstacleGroup.create(1200, 780, 'vw_fountain');
    fountain.setDepth(fountain.y);
    fountain.body.setSize(136, 48);
    fountain.body.setOffset(22, 42);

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

    // 선택한 캐릭터 외형으로 내 플레이어 생성
    state.player = scene.physics.add.sprite(START_X, START_Y, getAvatarTextureKey(state.myAvatarId));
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

    state.playerLabel = scene.add.text(START_X, START_Y + 32, `${state.myPlayerName} (나)`, {
      fontSize: '13px',
      color: '#7dd3fc',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      padding: { x: 6, y: 2 },
      fontStyle: 'bold'
    }).setOrigin(0.5);
    state.playerLabel.setDepth(state.player.y + 1);

    scene.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    scene.cameras.main.startFollow(state.player, true, 0.12, 0.12);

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
          avatar_id: state.myAvatarId,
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
        if (target.sprite.texture.key !== texKey) {
          target.sprite.setTexture(texKey);
        }
        target.label.setText(p.name);
        target.sprite.setDepth(p.y);
        target.label.setDepth(p.y + 1);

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
    const avatarModal = document.getElementById('vw-avatar-modal');
    return (dialogBox && dialogBox.style.display === 'block') ||
           (avatarModal && avatarModal.style.display === 'flex');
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