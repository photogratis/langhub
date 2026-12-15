(function () {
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

  // 1단계: 브라우저 메모리·저장소·화면 상단에서 로그인 유저 닉네임 즉시 탐색
  function detectLocalUserName() {
    try {
      // 1) 전역 변수 확인 (shell.js 등에서 관리하는 사용자 객체)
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

      // 2) localStorage / sessionStorage 확인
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

      // 3) 상단 네비게이션 바에 표시된 로그인 사용자 이름 요소 확인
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

  // 2단계: 서버 인증 API에서 로그인 사용자 정보 조회 (토큰/쿠키 기반)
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
            x: 480,
            y: 480
          })
        });
        if (res.ok) {
          apiBase = base;
          const statusEl = document.getElementById('vw-conn-status');
          if (statusEl) {
            statusEl.innerText = '실시간 동기화 중';
            statusEl.style.color = '#a3be8c';
          }
          return;
        }
      } catch (e) {}
    }

    const statusEl = document.getElementById('vw-conn-status');
    if (statusEl) {
      statusEl.innerText = '오프라인 모드';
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

    // 백그라운드에서 로그인 정보 및 서버 경로 동기화
    fetchLoggedInUserFromServer();
    findApiBaseInBackground();
  }

  function preload() {
    const g = this.make.graphics({ x: 0, y: 0, add: false });

    // 내 캐릭터 (파란색)
    g.fillStyle(0x5e81ac, 1);
    g.fillCircle(18, 18, 18);
    g.lineStyle(3, 0xffffff, 1);
    g.strokeCircle(18, 18, 17);
    g.generateTexture('vw_player_tex', 36, 36);
    g.clear();

    // 다른 접속 유저 (보라색)
    g.fillStyle(0xb48ead, 1);
    g.fillCircle(18, 18, 18);
    g.lineStyle(3, 0xeceff4, 1);
    g.strokeCircle(18, 18, 17);
    g.generateTexture('vw_other_player_tex', 36, 36);
    g.clear();

    // AI 주민 (주황색)
    g.fillStyle(0xd08770, 1);
    g.fillCircle(18, 18, 18);
    g.lineStyle(2, 0xebcb8b, 1);
    g.strokeCircle(18, 18, 17);
    g.generateTexture('vw_npc_tex', 36, 36);
    g.clear();

    // 유저가 인수한 자리 (초록색)
    g.fillStyle(0xa3be8c, 1);
    g.fillCircle(18, 18, 18);
    g.lineStyle(3, 0xffffff, 1);
    g.strokeCircle(18, 18, 17);
    g.generateTexture('vw_user_npc_tex', 36, 36);
    g.clear();
  }

  function create() {
    activeScene = this;

    const bg = this.add.graphics();
    bg.fillStyle(0x2e3440, 1);
    bg.fillRect(0, 0, 960, 600);

    bg.lineStyle(1, 0x3b4252, 0.7);
    for (let x = 0; x <= 960; x += 48) {
      bg.moveTo(x, 0);
      bg.lineTo(x, 600);
    }
    for (let y = 0; y <= 600; y += 48) {
      bg.moveTo(0, y);
      bg.lineTo(960, y);
    }
    bg.strokePath();

    // 중앙 광장 분수대
    bg.fillStyle(0x434c5e, 1);
    bg.fillCircle(480, 300, 55);
    bg.fillStyle(0x88c0d0, 0.5);
    bg.fillCircle(480, 300, 38);

    // 터치 목적지 표시 원
    targetMarker = this.add.circle(0, 0, 10, 0x88c0d0, 0.5);
    targetMarker.setVisible(false);

    // 내 플레이어 생성
    player = this.physics.add.sprite(480, 480, 'vw_player_tex');
    player.setCollideWorldBounds(true);

    playerLabel = this.add.text(480, 508, `${myPlayerName} (나)`, {
      fontSize: '13px',
      color: '#88c0d0',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    this.input.on('pointerdown', (pointer) => {
      const dialogBox = document.getElementById('vw-dialog-box');
      if (dialogBox && dialogBox.style.display === 'block') return;

      let clickedNpc = null;
      Object.values(npcSprites).forEach(sprite => {
        const distToClick = Phaser.Math.Distance.Between(pointer.x, pointer.y, sprite.x, sprite.y);
        if (distToClick < 32) {
          clickedNpc = sprite;
        }
      });

      if (clickedNpc) {
        const distToPlayer = Phaser.Math.Distance.Between(player.x, player.y, clickedNpc.x, clickedNpc.y);
        if (distToPlayer < 95) {
          openNpcDialog(clickedNpc.npcData);
          return;
        }
      }

      targetPoint = { x: pointer.x, y: pointer.y };
      targetMarker.setPosition(pointer.x, pointer.y);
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
        const label = activeScene.add.text(p.x, p.y + 28, p.name, {
          fontSize: '12px',
          color: '#ffffff',
          backgroundColor: 'rgba(180,142,173,0.85)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);

        otherPlayers[p.id] = { sprite, label };
      } else {
        const target = otherPlayers[p.id];
        target.label.setText(p.name);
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
          y: p.y + 28,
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
        npcSprites[npc.id] = sprite;

        const label = activeScene.add.text(npc.x, npc.y + 28, npc.name, {
          fontSize: '12px',
          color: '#ebcb8b',
          backgroundColor: 'rgba(0,0,0,0.55)',
          padding: { x: 4, y: 2 }
        }).setOrigin(0.5);
        npcLabels[npc.id] = label;
      } else {
        const sprite = npcSprites[npc.id];
        sprite.setTexture(tex);
        sprite.npcData = npc;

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
          y: npc.y + 28,
          duration: 1000,
          ease: 'Power1'
        });
        npcLabels[npc.id].setText(npc.name);
      }
    });
  }

  function update() {
    if (!player) return;
    const speed = 220;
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

    if (playerLabel) {
      playerLabel.setPosition(player.x, player.y + 28);
    }

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      openNearestNpcDialog();
    }
  }

  function openNearestNpcDialog() {
    let nearest = null;
    let minDist = 95;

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