(function () {
  const WORLD_W = 2400;
  const WORLD_H = 1600;
  const START_X = 1200;
  const START_Y = 850;

  let userPoints = 100;
  let apiBase = null;

  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  const guestDefaultName = '모험가-' + myPlayerId.slice(2, 6);
  let myPlayerName = guestDefaultName;
  let selectedNpc = null;

  let npcSprites = {};
  let npcLabels = {};
  let otherPlayers = {};

  let player = null;
  let playerLabel = null;

  // 가상 조이스틱 상태
  let joyBase = null;
  let joyThumb = null;
  let joyActionBtn = null;
  let joyActionText = null;
  let joyPointerId = null;
  let joyOriginX = 115;
  let joyOriginY = 485;
  let joyVector = { x: 0, y: 0 };
  const JOY_RADIUS = 56;

  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;

  let syncTimer = null;
  let isSyncing = false;
  let gameInstance = null;
  let activeScene = null;
  let minimapCam = null;

  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 768;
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
            applyPlayerName(String(name).trim());
            return;
          }
        }
      } catch (e) {}
    }
  }

  function applyPlayerName(newName) {
    if (!newName) return;
    myPlayerName = newName;
    if (playerLabel) {
      playerLabel.setText(`${myPlayerName} (나)`);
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
            player_id: myPlayerId,
            name: myPlayerName,
            x: START_X,
            y: START_Y
          })
        });
        if (res.ok) {
          apiBase = base;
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

  function toggleFullscreen(forceState) {
    const wrapper = document.getElementById('vw-wrapper');
    const btn = document.getElementById('vw-btn-fullscreen');
    if (!wrapper) return;

    const enable = typeof forceState === 'boolean'
      ? forceState
      : !wrapper.classList.contains('vw-fullscreen');

    if (enable) {
      wrapper.classList.add('vw-fullscreen');
      if (btn) btn.innerText = '나가기';
      if (wrapper.requestFullscreen && isMobileDevice()) {
        wrapper.requestFullscreen().catch(() => {});
      }
    } else {
      wrapper.classList.remove('vw-fullscreen');
      if (btn) btn.innerText = '전체화면';
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    if (gameInstance && gameInstance.scale) {
      setTimeout(() => gameInstance.scale.refresh(), 80);
    }
  }

  function startVillageWorld() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) {
      setTimeout(startVillageWorld, 100);
      return;
    }

    const localName = detectLocalUserName();
    myPlayerName = localName || guestDefaultName;

    if (!window.Phaser) {
      if (!document.getElementById('vw-phaser-cdn')) {
        const script = document.createElement('script');
        script.id = 'vw-phaser-cdn';
        script.src = 'https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js';
        script.onload = createGameCanvas;
        script.onerror = function () {
          container.innerHTML = '<div style="padding:40px; text-align:center; color:#bf616a;">게임 엔진을 불러오지 못했습니다.</div>';
        };
        document.head.appendChild(script);
      } else {
        setTimeout(startVillageWorld, 150);
      }
      return;
    }

    createGameCanvas();
  }

  function createGameCanvas() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) return;

    if (gameInstance) {
      try {
        gameInstance.destroy(true);
      } catch (e) {}
      gameInstance = null;
    }
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }

    container.innerHTML = '';
    npcSprites = {};
    npcLabels = {};
    otherPlayers = {};
    joyPointerId = null;
    joyVector = { x: 0, y: 0 };

    const btnTalk = document.getElementById('vw-btn-talk');
    const btnBuy = document.getElementById('vw-btn-buy');
    const btnTakeover = document.getElementById('vw-btn-takeover');
    const btnClose = document.getElementById('vw-btn-close');
    const btnFs = document.getElementById('vw-btn-fullscreen');

    if (btnTalk) btnTalk.onclick = () => sendAction('talk');
    if (btnBuy) btnBuy.onclick = () => sendAction('buy');
    if (btnTakeover) btnTakeover.onclick = () => sendAction('takeover');
    if (btnClose) btnClose.onclick = closeDialog;
    if (btnFs) btnFs.onclick = () => toggleFullscreen();

    // 휴대폰 화면으로 접속한 경우 자동으로 전체화면 모드 진입
    if (isMobileDevice()) {
      toggleFullscreen(true);
    }

    const config = {
      type: Phaser.CANVAS,
      width: 960,
      height: 600,
      parent: 'vw-phaser-container',
      pixelArt: true,
      input: {
        activePointers: 3 // 조이스틱 이동 + 대화 버튼 동시 터치 지원
      },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
      physics: {
        default: 'arcade',
        arcade: { debug: false }
      },
      scene: {
        preload: preload,
        create: create,
        update: update
      }
    };

    gameInstance = new Phaser.Game(config);
    fetchLoggedInUserFromServer();
    findApiBaseInBackground();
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

  function preload() {
    generatePixelCharacterTexture(this, 'vw_player_tex', 0x3b6ea5, 0x2b2118, 0x88c0d0);
    generatePixelCharacterTexture(this, 'vw_other_player_tex', 0x8b5cf6, 0x3d2b1f, 0xeceff4);
    generatePixelCharacterTexture(this, 'vw_npc_tex', 0xd97706, 0x4b5563, 0xfcd34d);
    generatePixelCharacterTexture(this, 'vw_user_npc_tex', 0x16a34a, 0x1f2937, 0x86efac);

    const g = this.make.graphics({ x: 0, y: 0, add: false });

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

  function drawIsometricVillageFloor(scene) {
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
  }

  function setupVirtualJoystick(scene) {
    // 화면에 고정(setScrollFactor(0))되는 가상 조이스틱과 대화 버튼 생성
    joyOriginX = 115;
    joyOriginY = 485;

    joyBase = scene.add.circle(joyOriginX, joyOriginY, JOY_RADIUS, 0x0f172a, 0.45);
    joyBase.setStrokeStyle(3, 0x88c0d0, 0.7);
    joyBase.setScrollFactor(0);
    joyBase.setDepth(5000);

    joyThumb = scene.add.circle(joyOriginX, joyOriginY, 24, 0x88c0d0, 0.8);
    joyThumb.setStrokeStyle(2, 0xffffff, 0.9);
    joyThumb.setScrollFactor(0);
    joyThumb.setDepth(5001);

    // 오른쪽 하단 '대화' 액션 버튼
    joyActionBtn = scene.add.circle(855, 495, 44, 0xd08770, 0.75);
    joyActionBtn.setStrokeStyle(3, 0xffffff, 0.85);
    joyActionBtn.setScrollFactor(0);
    joyActionBtn.setDepth(5000);
    joyActionBtn.setInteractive();

    joyActionText = scene.add.text(855, 495, '대화', {
      fontSize: '16px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    joyActionText.setScrollFactor(0);
    joyActionText.setDepth(5001);

    joyActionBtn.on('pointerdown', () => {
      const dialogBox = document.getElementById('vw-dialog-box');
      if (dialogBox && dialogBox.style.display === 'block') return;
      openNearestNpcDialog();
    });

    // 조이스틱 터치 제어 (왼쪽 하단 영역 터치 시 손가락 위치에 맞춰 조이스틱 작동)
    scene.input.on('pointerdown', (pointer) => {
      const dialogBox = document.getElementById('vw-dialog-box');
      if (dialogBox && dialogBox.style.display === 'block') return;

      // 오른쪽 대화 버튼 영역이면 조이스틱 무시
      const distToAction = Phaser.Math.Distance.Between(pointer.x, pointer.y, 855, 495);
      if (distToAction < 55) return;

      // 화면 왼쪽 절반 아래쪽을 터치하면 조이스틱 활성화
      if (pointer.x < 480 && pointer.y > 160 && joyPointerId === null) {
        joyPointerId = pointer.id;
        joyOriginX = Phaser.Math.Clamp(pointer.x, 75, 260);
        joyOriginY = Phaser.Math.Clamp(pointer.y, 320, 525);
        joyBase.setPosition(joyOriginX, joyOriginY);
        joyThumb.setPosition(joyOriginX, joyOriginY);
        joyBase.setAlpha(0.75);
        joyThumb.setAlpha(0.95);
      }
    });

    scene.input.on('pointermove', (pointer) => {
      if (pointer.id !== joyPointerId) return;

      const dx = pointer.x - joyOriginX;
      const dy = pointer.y - joyOriginY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, JOY_RADIUS);

      joyThumb.setPosition(
        joyOriginX + Math.cos(angle) * clampedDist,
        joyOriginY + Math.sin(angle) * clampedDist
      );

      if (dist > 8) {
        const power = clampedDist / JOY_RADIUS;
        joyVector.x = Math.cos(angle) * power;
        joyVector.y = Math.sin(angle) * power;
      } else {
        joyVector.x = 0;
        joyVector.y = 0;
      }
    });

    const resetJoystick = (pointer) => {
      if (pointer.id !== joyPointerId) return;
      joyPointerId = null;
      joyVector.x = 0;
      joyVector.y = 0;
      joyOriginX = 115;
      joyOriginY = 485;
      joyBase.setPosition(joyOriginX, joyOriginY);
      joyThumb.setPosition(joyOriginX, joyOriginY);
      joyBase.setAlpha(0.45);
      joyThumb.setAlpha(0.8);
    };

    scene.input.on('pointerup', resetJoystick);
    scene.input.on('pointercancel', resetJoystick);
  }

  function create() {
    activeScene = this;

    this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
    drawIsometricVillageFloor(this);

    const fountain = this.physics.add.staticSprite(1200, 780, 'vw_fountain');
    fountain.setDepth(fountain.y);

    const shopPositions = [
      { x: 960, y: 650, label: '대장간 부스' },
      { x: 1440, y: 670, label: '식량 거래소' },
      { x: 1200, y: 1020, label: '한국어 학당' }
    ];

    shopPositions.forEach(s => {
      const shop = this.physics.add.staticSprite(s.x, s.y, 'vw_shop_building');
      shop.setDepth(shop.y);
      const sign = this.add.text(s.x, s.y - 54, s.label, {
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
      const tree = this.add.sprite(tx, ty, 'vw_pixel_tree');
      tree.setDepth(ty + 30);
    });

    // 내 플레이어 생성
    player = this.physics.add.sprite(START_X, START_Y, 'vw_player_tex');
    player.setCollideWorldBounds(true);
    player.setDepth(player.y);

    playerLabel = this.add.text(START_X, START_Y + 32, `${myPlayerName} (나)`, {
      fontSize: '13px',
      color: '#7dd3fc',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      padding: { x: 6, y: 2 },
      fontStyle: 'bold'
    }).setOrigin(0.5);
    playerLabel.setDepth(player.y + 1);

    // 메인 카메라: 캐릭터 중심 추적
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.startFollow(player, true, 0.12, 0.12);

    // 가상 조이스틱 & 대화 버튼 생성
    setupVirtualJoystick(this);

    // 우측 상단 미니맵 (PC 화면에서만 표시, 모바일에서는 조이스틱 시야 확보를 위해 생략)
    if (!isMobileDevice()) {
      minimapCam = this.cameras.add(795, 12, 150, 100)
        .setZoom(0.0625)
        .setName('minimap');
      minimapCam.setBackgroundColor(0x1e293b);
      minimapCam.centerOn(WORLD_W / 2, WORLD_H / 2);
      minimapCam.ignore([playerLabel, joyBase, joyThumb, joyActionBtn, joyActionText]);
    }

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    syncTimer = setInterval(() => {
      if (!document.getElementById('vw-phaser-container')) {
        clearInterval(syncTimer);
        return;
      }
      if (apiBase) {
        syncWithServer();
      }
    }, 150);
  }

  async function syncWithServer() {
    if (isSyncing || !player || !apiBase) return;
    isSyncing = true;

    try {
      const res = await fetch(`${apiBase}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          player_id: myPlayerId,
          name: myPlayerName,
          x: Math.round(player.x),
          y: Math.round(player.y)
        })
      });

      if (!res.ok) return;
      const data = await res.json();

      syncPlayers(data.players || []);
      syncResidents(data.residents || []);
    } catch (e) {
    } finally {
      isSyncing = false;
    }
  }

  function syncPlayers(players) {
    if (!activeScene) return;

    const countEl = document.getElementById('vw-online-count');
    if (countEl) countEl.innerText = players.length;

    const currentIds = new Set();

    players.forEach(p => {
      if (p.id === myPlayerId) return;
      currentIds.add(p.id);

      if (!otherPlayers[p.id]) {
        const sprite = activeScene.add.sprite(p.x, p.y, 'vw_other_player_tex');
        sprite.setDepth(p.y);
        const label = activeScene.add.text(p.x, p.y + 32, p.name, {
          fontSize: '12px',
          color: '#ffffff',
          backgroundColor: 'rgba(139, 92, 246, 0.85)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);
        label.setDepth(p.y + 1);
        if (minimapCam) minimapCam.ignore(label);

        otherPlayers[p.id] = { sprite, label };
      } else {
        const target = otherPlayers[p.id];
        target.label.setText(p.name);
        target.sprite.setDepth(p.y);
        target.label.setDepth(p.y + 1);

        activeScene.tweens.add({
          targets: target.sprite,
          x: p.x,
          y: p.y,
          duration: 140,
          ease: 'Linear'
        });
        activeScene.tweens.add({
          targets: target.label,
          x: p.x,
          y: p.y + 32,
          duration: 140,
          ease: 'Linear'
        });
      }
    });

    Object.keys(otherPlayers).forEach(id => {
      if (!currentIds.has(id)) {
        otherPlayers[id].sprite.destroy();
        otherPlayers[id].label.destroy();
        delete otherPlayers[id];
      }
    });
  }

  function syncResidents(residents) {
    if (!activeScene) return;

    residents.forEach(npc => {
      const tex = npc.occupied_by_user ? 'vw_user_npc_tex' : 'vw_npc_tex';

      if (!npcSprites[npc.id]) {
        const sprite = activeScene.physics.add.sprite(npc.x, npc.y, tex);
        sprite.npcData = npc;
        sprite.setDepth(npc.y);
        npcSprites[npc.id] = sprite;

        const label = activeScene.add.text(npc.x, npc.y + 32, npc.name, {
          fontSize: '12px',
          color: '#fde047',
          backgroundColor: 'rgba(0,0,0,0.65)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);
        label.setDepth(npc.y + 1);
        if (minimapCam) minimapCam.ignore(label);
        npcLabels[npc.id] = label;
      } else {
        const sprite = npcSprites[npc.id];
        sprite.setTexture(tex);
        sprite.npcData = npc;
        sprite.setDepth(npc.y);
        npcLabels[npc.id].setDepth(npc.y + 1);

        activeScene.tweens.add({
          targets: sprite,
          x: npc.x,
          y: npc.y,
          duration: 1000,
          ease: 'Power1'
        });
        activeScene.tweens.add({
          targets: npcLabels[npc.id],
          x: npc.x,
          y: npc.y + 32,
          duration: 1000,
          ease: 'Power1'
        });
        npcLabels[npc.id].setText(npc.name);
      }
    });
  }

  function update() {
    if (!player) return;
    const speed = 240;
    player.setVelocity(0);

    const dialogBox = document.getElementById('vw-dialog-box');
    if (dialogBox && dialogBox.style.display === 'block') {
      if (Phaser.Input.Keyboard.JustDown(escKey)) {
        closeDialog();
      }
      return;
    }

    // 1. 키보드 입력 확인
    let vx = 0;
    let vy = 0;
    if (cursors.left.isDown || wasd.A.isDown) vx -= 1;
    if (cursors.right.isDown || wasd.D.isDown) vx += 1;
    if (cursors.up.isDown || wasd.W.isDown) vy -= 1;
    if (cursors.down.isDown || wasd.S.isDown) vy += 1;

    if (vx !== 0 || vy !== 0) {
      const len = Math.sqrt(vx * vx + vy * vy);
      player.setVelocity((vx / len) * speed, (vy / len) * speed);
    } else if (joyVector.x !== 0 || joyVector.y !== 0) {
      // 2. 조이스틱 입력 적용 (기울인 만큼 속도 조절)
      player.setVelocity(joyVector.x * speed, joyVector.y * speed);
    }

    // 근처에 대화 가능한 주민이 있으면 '대화' 버튼 강조 표시
    let hasNearbyNpc = false;
    Object.values(npcSprites).forEach(sprite => {
      const dist = Phaser.Math.Distance.Between(player.x, player.y, sprite.x, sprite.y);
      if (dist < 110) hasNearbyNpc = true;
    });
    if (joyActionBtn) {
      joyActionBtn.setFillStyle(hasNearbyNpc ? 0xa3be8c : 0x4c566a, hasNearbyNpc ? 0.9 : 0.55);
    }

    // 2.5D 원근 정렬
    player.setDepth(player.y);
    if (playerLabel) {
      playerLabel.setPosition(player.x, player.y + 32);
      playerLabel.setDepth(player.y + 1);
    }

    const coordsEl = document.getElementById('vw-coords');
    if (coordsEl) {
      coordsEl.innerText = `${Math.round(player.x)}, ${Math.round(player.y)}`;
    }

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      openNearestNpcDialog();
    }
  }

  function openNearestNpcDialog() {
    let nearest = null;
    let minDist = 110;

    Object.values(npcSprites).forEach(sprite => {
      const dist = Phaser.Math.Distance.Between(player.x, player.y, sprite.x, sprite.y);
      if (dist < minDist) {
        minDist = dist;
        nearest = sprite.npcData;
      }
    });

    if (nearest) {
      openNpcDialog(nearest);
    }
  }

  function openNpcDialog(npc) {
    selectedNpc = npc;
    document.getElementById('vw-dialog-title').innerText = `${npc.name} - [${npc.role}]`;
    document.getElementById('vw-dialog-text').innerText =
      `판매 물품: ${npc.item} (${npc.price} P)\n원하시는 행동을 선택하세요.`;
    document.getElementById('vw-dialog-box').style.display = 'block';
  }

  async function sendAction(action) {
    if (!selectedNpc || !apiBase) return;

    if (action === 'buy' && userPoints < selectedNpc.price) {
      document.getElementById('vw-dialog-text').innerText = '포인트가 부족합니다!';
      return;
    }

    const res = await fetch(`${apiBase}/api/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        npc_id: selectedNpc.id,
        action: action,
        user_name: myPlayerName
      })
    });
    const result = await res.json();

    if (result.status === 'ok' && action === 'buy') {
      userPoints -= selectedNpc.price;
      document.getElementById('vw-user-points').innerText = userPoints;
    }

    document.getElementById('vw-dialog-text').innerText = result.message;
  }

  function closeDialog() {
    const dialogBox = document.getElementById('vw-dialog-box');
    if (dialogBox) dialogBox.style.display = 'none';
    selectedNpc = null;
  }

  window.init_village_world = startVillageWorld;
  startVillageWorld();
})();