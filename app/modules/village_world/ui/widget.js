(function () {
  let userPoints = 100;
  let myPlayerId = null;
  let myPlayerName = '모험가';
  let selectedNpc = null;

  let npcSprites = {};
  let npcLabels = {};
  let otherPlayers = {}; // { id: { sprite, label } }

  let player = null;
  let playerLabel = null;
  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;

  let socket = null;
  let gameInstance = null;
  let activeScene = null;
  let lastSentX = 0;
  let lastSentY = 0;
  let lastSendTime = 0;

  // 기존 로그인 유저 이름 가져오기 시도
  function detectUserName() {
    try {
      const savedUser = localStorage.getItem('user_name') || localStorage.getItem('username');
      if (savedUser) return savedUser;
      const headerName = document.querySelector('#user-display-name, .user-name');
      if (headerName && headerName.textContent.trim()) {
        return headerName.textContent.trim();
      }
    } catch (e) {}
    return '';
  }

  function loadPhaserAndInit() {
    if (window.Phaser) {
      initVillageWorld();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js';
    script.onload = initVillageWorld;
    document.head.appendChild(script);
  }

  function initVillageWorld() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) return;

    if (gameInstance) {
      gameInstance.destroy(true);
      gameInstance = null;
    }
    if (socket) {
      socket.close();
      socket = null;
    }

    npcSprites = {};
    npcLabels = {};
    otherPlayers = {};

    document.getElementById('vw-btn-talk').onclick = () => sendAction('talk');
    document.getElementById('vw-btn-buy').onclick = () => sendAction('buy');
    document.getElementById('vw-btn-takeover').onclick = () => sendAction('takeover');
    document.getElementById('vw-btn-close').onclick = closeDialog;

    const config = {
      type: Phaser.AUTO,
      width: 960,
      height: 600,
      parent: 'vw-phaser-container',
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

    // 유저가 인수한 직업 자리 (초록색)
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

    // 내 플레이어 생성
    player = this.physics.add.sprite(480, 480, 'vw_player_tex');
    player.setCollideWorldBounds(true);

    playerLabel = this.add.text(480, 508, '나 (접속 중...)', {
      fontSize: '13px',
      color: '#88c0d0',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    connectWebSocket();
  }

  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const userName = encodeURIComponent(detectUserName());
    const wsUrl = `${protocol}//${window.location.host}/village_world/ws?name=${userName}`;

    socket = new WebSocket(wsUrl);

    socket.onmessage = (event) => {
      if (!document.getElementById('vw-phaser-container')) {
        socket.close();
        return;
      }

      const data = JSON.parse(event.data);

      if (data.type === 'welcome') {
        myPlayerId = data.player_id;
        myPlayerName = data.name;
        if (playerLabel) {
          playerLabel.setText(`${myPlayerName} (나)`);
        }
      } else if (data.type === 'state') {
        syncPlayers(data.players);
        syncResidents(data.residents);
      }
    };

    socket.onclose = () => {
      // 화면이 아직 열려있다면 2초 후 자동 재연결
      if (document.getElementById('vw-phaser-container')) {
        setTimeout(connectWebSocket, 2000);
      }
    };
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
          color: '#d8dee9',
          backgroundColor: 'rgba(67,76,94,0.85)',
          padding: { x: 5, y: 2 }
        }).setOrigin(0.5);

        otherPlayers[p.id] = { sprite, label };
      } else {
        const target = otherPlayers[p.id];
        activeScene.tweens.add({
          targets: target.sprite,
          x: p.x,
          y: p.y,
          duration: 120,
          ease: 'Linear'
        });
        activeScene.tweens.add({
          targets: target.label,
          x: p.x,
          y: p.y + 28,
          duration: 120,
          ease: 'Linear'
        });
      }
    });

    // 퇴장한 유저 제거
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

  function update(time) {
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

    if (cursors.left.isDown || wasd.A.isDown) player.setVelocityX(-speed);
    else if (cursors.right.isDown || wasd.D.isDown) player.setVelocityX(speed);

    if (cursors.up.isDown || wasd.W.isDown) player.setVelocityY(-speed);
    else if (cursors.down.isDown || wasd.S.isDown) player.setVelocityY(speed);

    if (playerLabel) {
      playerLabel.setPosition(player.x, player.y + 28);
    }

    // 위치가 변했을 때 초당 약 15회 간격으로 서버에 좌표 전송
    if (
      socket &&
      socket.readyState === WebSocket.OPEN &&
      time - lastSendTime > 65 &&
      (Math.abs(player.x - lastSentX) > 1 || Math.abs(player.y - lastSentY) > 1)
    ) {
      lastSentX = Math.round(player.x);
      lastSentY = Math.round(player.y);
      lastSendTime = time;

      socket.send(JSON.stringify({
        type: 'move',
        x: lastSentX,
        y: lastSentY
      }));
    }

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      openNearestNpcDialog();
    }
  }

  function openNearestNpcDialog() {
    let nearest = null;
    let minDist = 90;

    Object.values(npcSprites).forEach(sprite => {
      const dist = Phaser.Math.Distance.Between(player.x, player.y, sprite.x, sprite.y);
      if (dist < minDist) {
        minDist = dist;
        nearest = sprite.npcData;
      }
    });

    if (nearest) {
      selectedNpc = nearest;
      document.getElementById('vw-dialog-title').innerText = `${nearest.name} - [${nearest.role}]`;
      document.getElementById('vw-dialog-text').innerText =
        `판매 물품: ${nearest.item} (${nearest.price} P)\n원하시는 행동을 선택하세요.`;
      document.getElementById('vw-dialog-box').style.display = 'block';
    }
  }

  async function sendAction(action) {
    if (!selectedNpc) return;

    if (action === 'buy' && userPoints < selectedNpc.price) {
      document.getElementById('vw-dialog-text').innerText = '포인트가 부족합니다!';
      return;
    }

    const res = await fetch('/village_world/api/interact', {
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

  loadPhaserAndInit();
})();