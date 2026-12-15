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
  let targetPoint = null;
  let targetMarker = null;

  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;

  let syncTimer = null;
  let isSyncing = false;
  let gameInstance = null;
  let activeScene = null;
  let minimapCam = null;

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
    targetPoint = null;

    const btnTalk = document.getElementById('vw-btn-talk');
    const btnBuy = document.getElementById('vw-btn-buy');
    const btnTakeover = document.getElementById('vw-btn-takeover');
    const btnClose = document.getElementById('vw-btn-close');

    if (btnTalk) btnTalk.onclick = () => sendAction('talk');
    if (btnBuy) btnBuy.onclick = () => sendAction('buy');
    if (btnTakeover) btnTakeover.onclick = () => sendAction('takeover');
    if (btnClose) btnClose.onclick = closeDialog;

    const config = {
      type: Phaser.CANVAS,
      width: 960,
      height: 600,
      parent: 'vw-phaser-container',
      pixelArt: true,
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

  // 도트 캐릭터 스프라이트 코드 생성 함수 (머리카락, 얼굴, 눈, 망토, 그림자)
  function generatePixelCharacterTexture(scene, key, cloakColor, hairColor, trimColor) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // 발밑 타원형 그림자 (2.5D 입체감 핵심)
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(24, 42, 28, 12);

    // 다리 및 부츠
    g.fillStyle(0x2e3440, 1);
    g.fillRect(16, 34, 6, 8);
    g.fillRect(26, 34, 6, 8);

    // 몸통 (망토/갑옷)
    g.fillStyle(cloakColor, 1);
    g.fillRect(14, 20, 20, 16);
    g.fillStyle(trimColor, 1);
    g.fillRect(22, 20, 4, 16); // 중앙 장식선

    // 팔
    g.fillStyle(cloakColor, 1);
    g.fillRect(10, 22, 4, 11);
    g.fillRect(34, 22, 4, 11);

    // 얼굴 (살구색)
    g.fillStyle(0xffd5b8, 1);
    g.fillRect(15, 8, 18, 13);

    // 머리카락
    g.fillStyle(hairColor, 1);
    g.fillRect(14, 5, 20, 6);
    g.fillRect(13, 8, 3, 8);
    g.fillRect(32, 8, 3, 8);

    // 눈 (픽셀 도트)
    g.fillStyle(0x1a1d24, 1);
    g.fillRect(18, 13, 3, 4);
    g.fillRect(27, 13, 3, 4);

    g.generateTexture(key, 48, 48);
    g.clear();
  }

  function preload() {
    // 1. 도트 캐릭터 4종 생성 (나, 다른 유저, AI 주민, 유저 운영 상인)
    generatePixelCharacterTexture(this, 'vw_player_tex', 0x3b6ea5, 0x2b2118, 0x88c0d0);
    generatePixelCharacterTexture(this, 'vw_other_player_tex', 0x8b5cf6, 0x3d2b1f, 0xeceff4);
    generatePixelCharacterTexture(this, 'vw_npc_tex', 0xd97706, 0x4b5563, 0xfcd34d);
    generatePixelCharacterTexture(this, 'vw_user_npc_tex', 0x16a34a, 0x1f2937, 0x86efac);

    const g = this.make.graphics({ x: 0, y: 0, add: false });

    // 2. 2.5D 입체 상점 부스 (지붕 + 기둥 + 카운터)
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(70, 92, 120, 32); // 건물 그림자
    g.fillStyle(0x7c4a2d, 1);
    g.fillRect(22, 46, 96, 44); // 나무 벽면
    g.fillStyle(0x5c341d, 1);
    g.fillRect(22, 72, 96, 18); // 판매 카운터
    // 대각선 느낌의 지붕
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

    // 3. 2.5D 도트 나무
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(36, 78, 44, 16);
    g.fillStyle(0x6b4226, 1);
    g.fillRect(30, 50, 12, 28); // 기둥
    g.fillStyle(0x2d6a4f, 1);
    g.fillCircle(36, 38, 24);
    g.fillStyle(0x40916c, 1);
    g.fillCircle(30, 32, 17);
    g.fillStyle(0x52b788, 1);
    g.fillCircle(42, 34, 15);
    g.generateTexture('vw_pixel_tree', 72, 88);
    g.clear();

    // 4. 2.5D 중앙 광장 분수대
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(90, 72, 168, 86);
    g.fillStyle(0x64748b, 1);
    g.fillEllipse(90, 66, 160, 80); // 외벽 석재
    g.fillStyle(0x38bdf8, 0.85);
    g.fillEllipse(90, 64, 136, 64); // 물 표면
    g.fillStyle(0x94a3b8, 1);
    g.fillRect(80, 26, 20, 38); // 중앙 기둥
    g.fillStyle(0xe0f2fe, 0.9);
    g.fillEllipse(90, 26, 42, 18); // 물줄기 상단
    g.generateTexture('vw_fountain', 180, 115);
    g.clear();
  }

  function drawIsometricVillageFloor(scene) {
    const g = scene.add.graphics();
    g.setDepth(-1000);

    // 기본 초원 배경
    g.fillStyle(0x3a5a40, 1);
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // 2.5D 마름모(다이아몬드) 격자 타일 패턴
    const tileW = 96;
    const tileH = 48;

    for (let y = 0; y <= WORLD_H + tileH; y += tileH) {
      for (let x = 0; x <= WORLD_W + tileW; x += tileW) {
        const offsetX = (Math.floor(y / tileH) % 2) * (tileW / 2);
        const cx = x + offsetX;
        const cy = y;

        // 중앙 광장 영역(1200, 800 주변)은 2.5D 돌바닥 타일, 외곽은 잔디 타일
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

    // 광장 외곽 테두리 도로
    g.lineStyle(4, 0xadb5bd, 0.6);
    g.strokeEllipse(1200, 800, 920, 520);
  }

  function create() {
    activeScene = this;

    // 1. 월드 물리 경계 확장 (2400 x 1600)
    this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);

    // 2. 2.5D 마름모 타일 바닥 그리기
    drawIsometricVillageFloor(this);

    // 3. 정적 오브젝트(분수대, 상점 건물, 나무) 배치 및 Y좌표 기반 깊이 정렬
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

    // 광장 주변에 2.5D 도트 나무 배치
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

    // 4. 터치 목적지 표시 원
    targetMarker = this.add.circle(0, 0, 12, 0x38bdf8, 0.6);
    targetMarker.setVisible(false);
    targetMarker.setDepth(5);

    // 5. 내 플레이어 생성 (화면 중앙에 카메라가 고정되어 따라다님!)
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

    // 6. 메인 카메라 설정: 캐릭터를 화면 중앙에 두고 배경이 움직이도록 추적
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.startFollow(player, true, 0.12, 0.12);

    // 7. 오른쪽 상단 전체 마을 미니맵 카메라 추가
    minimapCam = this.cameras.add(795, 12, 150, 100)
      .setZoom(0.0625)
      .setName('minimap');
    minimapCam.setBackgroundColor(0x1e293b);
    minimapCam.centerOn(WORLD_W / 2, WORLD_H / 2);
    minimapCam.ignore([playerLabel]);

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    // 8. 카메라 스크롤 좌표를 반영한 클릭/터치 이동 및 주민 상호작용
    this.input.on('pointerdown', (pointer) => {
      const dialogBox = document.getElementById('vw-dialog-box');
      if (dialogBox && dialogBox.style.display === 'block') return;

      // 카메라가 이동한 만큼 실제 월드 좌표(worldX, worldY)로 변환
      const worldX = pointer.worldX;
      const worldY = pointer.worldY;

      let clickedNpc = null;
      Object.values(npcSprites).forEach(sprite => {
        const distToClick = Phaser.Math.Distance.Between(worldX, worldY, sprite.x, sprite.y);
        if (distToClick < 40) {
          clickedNpc = sprite;
        }
      });

      if (clickedNpc) {
        const distToPlayer = Phaser.Math.Distance.Between(player.x, player.y, clickedNpc.x, clickedNpc.y);
        if (distToPlayer < 110) {
          openNpcDialog(clickedNpc.npcData);
          return;
        }
      }

      targetPoint = { x: worldX, y: worldY };
      targetMarker.setPosition(worldX, worldY);
      targetMarker.setVisible(true);
    });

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

    let keyPressed = false;
    if (cursors.left.isDown || wasd.A.isDown) {
      player.setVelocityX(-speed);
      keyPressed = true;
    } else if (cursors.right.isDown || wasd.D.isDown) {
      player.setVelocityX(speed);
      keyPressed = true;
    }

    if (cursors.up.isDown || wasd.W.isDown) {
      player.setVelocityY(-speed);
      keyPressed = true;
    } else if (cursors.down.isDown || wasd.S.isDown) {
      player.setVelocityY(speed);
      keyPressed = true;
    }

    if (keyPressed && targetPoint) {
      targetPoint = null;
      if (targetMarker) targetMarker.setVisible(false);
    }

    if (!keyPressed && targetPoint) {
      const dist = Phaser.Math.Distance.Between(player.x, player.y, targetPoint.x, targetPoint.y);
      if (dist > 6) {
        activeScene.physics.moveTo(player, targetPoint.x, targetPoint.y, speed);
      } else {
        player.setVelocity(0);
        targetPoint = null;
        if (targetMarker) targetMarker.setVisible(false);
      }
    }

    // 2.5D 원근 정렬: 내 캐릭터의 Y좌표가 바뀔 때마다 앞뒤 겹침 순서 갱신
    player.setDepth(player.y);
    if (playerLabel) {
      playerLabel.setPosition(player.x, player.y + 32);
      playerLabel.setDepth(player.y + 1);
    }

    // 상단 좌표 HUD 실시간 갱신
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