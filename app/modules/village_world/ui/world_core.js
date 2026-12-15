window.VW_Core = (function () {
  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  const guestDefaultName = '모험가-' + myPlayerId.slice(2, 6);
  const savedAvatar = localStorage.getItem('vw_selected_avatar') || 'knight_m';

  // 남성형 5종 + 여성형 5종 도트 캐릭터 프리셋
  const AVATAR_PRESETS = [
    // 남성형 5종
    { id: 'knight_m', name: '푸른 기사 (남)', desc: '마을의 수호 기사', gender: 'm', cloak: 0x3b6ea5, hair: 0x2b2118, trim: 0x88c0d0, hat: 'none' },
    { id: 'mage_m', name: '고깔 마법사 (남)', desc: '지혜의 아크메이지', gender: 'm', cloak: 0x6d28d9, hair: 0xe2e8f0, trim: 0xfde047, hat: 'wizard' },
    { id: 'merchant_m', name: '황금 상인 (남)', desc: '거래소의 큰손', gender: 'm', cloak: 0xb45309, hair: 0x1f2937, trim: 0xfbbf24, hat: 'turban' },
    { id: 'warrior_m', name: '붉은 전사 (남)', desc: '열정의 개척자', gender: 'm', cloak: 0xb91c1c, hair: 0x111827, trim: 0xfca5a5, hat: 'headband' },
    { id: 'scholar_m', name: '학당 선비 (남)', desc: '갓을 쓴 한국어 학자', gender: 'm', cloak: 0xf1f5f9, hair: 0x0f172a, trim: 0x38bdf8, hat: 'gat' },

    // 여성형 5종 (긴 머리, 트윈테일, 리본, 치마 도트 표현)
    { id: 'knight_f', name: '은빛 여기사 (여)', desc: '용맹한 마을 수호자', gender: 'f', cloak: 0x2563eb, hair: 0xfacc15, trim: 0xbae6fd, hat: 'ribbon' },
    { id: 'mage_f', name: '별빛 마녀 (여)', desc: '신비로운 마법사', gender: 'f', cloak: 0x9333ea, hair: 0xf472b6, trim: 0xfef08a, hat: 'wizard' },
    { id: 'ranger_f', name: '숲의 요정 (여)', desc: '초록 망토의 여행자', gender: 'f', cloak: 0x16a34a, hair: 0x92400e, trim: 0xbef264, hat: 'hood' },
    { id: 'merchant_f', name: '장미 상인 (여)', desc: '화려한 수완가', gender: 'f', cloak: 0xe11d48, hair: 0x3f2e3e, trim: 0xfda4af, hat: 'ribbon' },
    { id: 'scholar_f', name: '규수 아씨 (여)', desc: '댕기머리의 한국어 학도', gender: 'f', cloak: 0xf43f5e, hair: 0x1e1b4b, trim: 0xfde047, hat: 'daenggi' }
  ];

  const state = {
    WORLD_W: 2400,
    WORLD_H: 1600,
    START_X: 1200,
    START_Y: 850,
    currentMapId: 'village_plaza',
    currentMapData: null,
    currentPortals: [],
    PASS_THROUGH_ZONES: [],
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
    isMoving: false,
    lastSyncTime: 0,
    isSyncing: false,
    isTransitioningMap: false,
    gameInstance: null,
    activeScene: null,
    minimapCam: null,
    ignoreLabelsCallback: null
  };

  function getAvatarTextureKey(avatarId) {
    const valid = AVATAR_PRESETS.some(a => a.id === avatarId);
    return 'vw_avatar_' + (valid ? avatarId : 'knight_m');
  }

  function isPointInPassThroughZone(x, y) {
    if (state.currentMapData && state.currentMapData.is_pass_through_all) {
      return true;
    }
    return state.PASS_THROUGH_ZONES.some(zone => {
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
        const res = await fetch(`${base}/api/map/${state.currentMapId}`);
        if (res.ok) {
          state.apiBase = base;
          const statusEl = document.getElementById('vw-conn-status');
          if (statusEl) {
            statusEl.innerText = '동기화 중';
            statusEl.style.color = '#a3be8c';
          }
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
      try {
        state.gameInstance.destroy(true);
      } catch (e) {}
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

  // 남성형('m')과 여성형('f')을 구분해 그리는 2.5D 도트 캐릭터 스프라이트 생성기
  function generatePixelCharacterTexture(scene, key, cloakColor, hairColor, trimColor, hatType = 'none', gender = 'm') {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // 발밑 그림자
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(24, 42, 28, 12);

    // 다리 / 신발
    g.fillStyle(gender === 'f' ? 0x4b5563 : 0x2e3440, 1);
    g.fillRect(17, 35, 5, 7);
    g.fillRect(26, 35, 5, 7);

    // 몸통 의상 (여성형은 치마 플레어 디테일 추가)
    g.fillStyle(cloakColor, 1);
    g.fillRect(14, 21, 20, 14);
    if (gender === 'f') {
      g.fillRect(12, 30, 24, 6); // 치마 라인
    }
    g.fillStyle(trimColor, 1);
    g.fillRect(22, 21, 4, 14);

    // 팔
    g.fillStyle(cloakColor, 1);
    g.fillRect(10, 23, 4, 10);
    g.fillRect(34, 23, 4, 10);

    // 여성형 긴 머리카락 뒷머리 표현 (어깨 아래로 내려오는 머릿결)
    if (gender === 'f') {
      g.fillStyle(hairColor, 1);
      g.fillRect(11, 11, 4, 17);
      g.fillRect(33, 11, 4, 17);
    }

    // 얼굴
    g.fillStyle(0xffd5b8, 1);
    g.fillRect(15, 10, 18, 12);

    // 앞머리
    g.fillStyle(hairColor, 1);
    g.fillRect(14, 8, 20, 4);
    g.fillRect(13, 10, 3, 7);
    g.fillRect(32, 10, 3, 7);

    // 눈 (여성형은 속눈썹 포인트)
    g.fillStyle(0x1a1d24, 1);
    g.fillRect(18, 14, 3, 4);
    g.fillRect(27, 14, 3, 4);
    if (gender === 'f') {
      g.fillStyle(0xf43f5e, 0.65);
      g.fillRect(16, 17, 2, 2);
      g.fillRect(30, 17, 2, 2);
    }

    // 전용 모자 / 장식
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
      // 전통 댕기 머리 장식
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

  function renderMapThemeObjects(scene, mapData, portals) {
    const w = mapData.width;
    const h = mapData.height;
    const theme = mapData.theme;

    const g = scene.add.graphics();
    g.setDepth(-1000);

    // 테마별 바닥 타일 색상
    if (theme === 'indoor_smithy') {
      g.fillStyle(0x3f2e26, 1);
    } else if (theme === 'indoor_academy') {
      g.fillStyle(0x5c4033, 1);
    } else if (theme === 'forest') {
      g.fillStyle(0x2d4c39, 1);
    } else {
      g.fillStyle(0x3a5a40, 1);
    }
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
          // indoor_academy (따뜻한 원목 마루)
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

    // 통과 가능 구역 및 포털/입구 바닥 시각화
    const zoneGraphics = scene.add.graphics();
    zoneGraphics.setDepth(-999);

    state.PASS_THROUGH_ZONES.forEach(zone => {
      zoneGraphics.fillStyle(0x38bdf8, 0.14);
      zoneGraphics.fillCircle(zone.x, zone.y, zone.radius);
      zoneGraphics.lineStyle(2, 0x7dd3fc, 0.45);
      zoneGraphics.strokeCircle(zone.x, zone.y, zone.radius);
    });

    // 포털 및 맵 경계 안내 표시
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
      }
    });

    // 테마별 장애물 배치
    if (theme === 'plaza') {
      g.lineStyle(4, 0xadb5bd, 0.6);
      g.strokeEllipse(1200, 800, 920, 520);

      const fountain = state.obstacleGroup.create(1200, 780, 'vw_fountain');
      fountain.setDepth(fountain.y);
      fountain.body.setSize(136, 48);
      fountain.body.setOffset(22, 42);

      const shopPositions = [
        { x: 960, y: 650, label: '대장간 (입장 가능)' },
        { x: 1440, y: 670, label: '식량 거래소' },
        { x: 1200, y: 1020, label: '한국어 학당 (입장 가능)' }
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
        [980, 1140], [1420, 1130], [500, 450], [1900, 460]
      ];
      treeCoords.forEach(([tx, ty]) => {
        const tree = state.obstacleGroup.create(tx, ty, 'vw_pixel_tree');
        tree.setDepth(ty + 30);
        tree.body.setSize(22, 16);
        tree.body.setOffset(25, 62);
      });
    } else if (theme === 'forest') {
      const forestTrees = [
        [420, 360], [680, 520], [520, 1080], [880, 420],
        [1150, 620], [1180, 1020], [1480, 450], [1560, 1120],
        [1850, 580], [1920, 980], [2100, 420], [2080, 1180]
      ];
      forestTrees.forEach(([tx, ty]) => {
        const tree = state.obstacleGroup.create(tx, ty, 'vw_pixel_tree');
        tree.setDepth(ty + 30);
        tree.body.setSize(22, 16);
        tree.body.setOffset(25, 62);
      });
    }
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

    if (state.apiBase) {
      try {
        const res = await fetch(`${state.apiBase}/api/map/${mapId}`);
        if (res.ok) {
          const payload = await res.json();
          if (payload.map) mapData = payload.map;
          if (payload.portals) portals = payload.portals;
        }
      } catch (e) {}
    }

    state.currentMapId = mapData.map_id;
    state.currentMapData = mapData;
    state.currentPortals = portals;
    state.WORLD_W = mapData.width;
    state.WORLD_H = mapData.height;

    // 통과 구역 재구성 (광장 기본 안전지대 + 현재 맵의 모든 포털/입구)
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

    rebuildSceneForCurrentMap(targetX, targetY);
  }

  function rebuildSceneForCurrentMap(spawnX, spawnY) {
    const scene = state.activeScene;
    if (!scene) return;

    // 기존 월드 오브젝트/유저/NPC 초기화
    scene.children.removeAll(true);
    state.npcSprites = {};
    state.npcLabels = {};
    state.otherPlayers = {};

    scene.physics.world.setBounds(0, 0, state.WORLD_W, state.WORLD_H);
    state.obstacleGroup = scene.physics.add.staticGroup();
    state.characterGroup = scene.physics.add.group({ immovable: true });

    renderMapThemeObjects(scene, state.currentMapData, state.currentPortals);

    // 플레이어 배치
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

    // PC/모바일 전용 오버레이 재설정이 필요하면 이벤트 호출
    if (scene.onMapRebuilt) {
      scene.onMapRebuilt();
    }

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

    for (const portal of state.currentPortals) {
      let triggered = false;

      if (portal.portal_type === 'edge_east' && px >= state.WORLD_W - 32) {
        triggered = true;
      } else if (portal.portal_type === 'edge_west' && px <= 32) {
        triggered = true;
      } else if (portal.portal_type === 'edge_north' && py <= 32) {
        triggered = true;
      } else if (portal.portal_type === 'edge_south' && py >= state.WORLD_H - 32) {
        triggered = true;
      } else if (portal.portal_type === 'portal') {
        const dist = Phaser.Math.Distance.Between(px, py, portal.x, portal.y);
        if (dist <= portal.radius * 0.65) {
          triggered = true;
        }
      }

      if (triggered) {
        state.isTransitioningMap = true;
        closeDialog();
        loadMapFromServer(portal.to_map_id, portal.target_x, portal.target_y);
        break;
      }
    }
  }

  // 움직임 여부에 따라 동기화 주기 자동 조절 (이동 중: 140ms / 정지 상태: 200ms)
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
        if (target.sprite.texture.key !== texKey) {
          target.sprite.setTexture(texKey);
        }
        target.label.setText(p.name);
        target.sprite.setDepth(p.y);
        target.label.setDepth(p.y + 1);

        const inZone = isPointInPassThroughZone(p.x, p.y);
        target.sprite.setAlpha(inZone ? 0.72 : 1.0);

        // 정지한 캐릭터는 불필요한 애니메이션 생략
        if (p.is_moving || Math.abs(target.sprite.x - p.x) > 2 || Math.abs(target.sprite.y - p.y) > 2) {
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
      }
    });

    // 화면 시야(850px)를 벗어나거나 퇴장한 유저는 즉시 제거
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
    if (typeof time === 'number') {
      tickSync(time);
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