(function () {
  let userPoints = 100;
  let apiBase = null;

  // 브라우저 탭(계정)마다 고유 ID 생성
  const myPlayerId = 'p_' + Math.random().toString(36).substring(2, 10);
  let myPlayerName = '모험가-' + myPlayerId.slice(2, 6);
  let selectedNpc = null;

  let npcSprites = {};
  let npcLabels = {};
  let otherPlayers = {};

  let player = null;
  let playerLabel = null;
  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;

  let syncTimer = null;
  let isSyncing = false;
  let gameInstance = null;
  let activeScene = null;

  function detectUserName() {
    try {
      const savedUser = localStorage.getItem('user_name') || localStorage.getItem('username');
      if (savedUser && savedUser.trim()) return savedUser.trim();
      const headerName = document.querySelector('#user-display-name, .user-name, [data-user-name]');
      if (headerName && headerName.textContent.trim()) {
        return headerName.textContent.trim();
      }
    } catch (e) {}
    return myPlayerName;
  }

  // 기존 플랫폼의 모든 가능한 라우터 경로 후보를 자동으로 탐색
  async function detectApiBase() {
    const candidates = [
      '/api/village_world',
      '/api/modules/village_world',
      '/village_world',
      '/modules/village_world'
    ];

    // 1단계: 현재 FastAPI 서버에 등록된 경로 목록(/openapi.json)에서 직접 찾기
    try {
      const specRes = await fetch('/openapi.json');
      if (specRes.ok) {
        const spec = await specRes.json();
        const paths = Object.keys(spec.paths || {});
        const syncPath = paths.find(p => p.includes('village_world') && p.endsWith('/api/sync'));
        if (syncPath) {
          const foundBase = syncPath.replace(/\/api\/sync$/, '');
          candidates.unshift(foundBase);
        }
      }
    } catch (e) {}

    // 2단계: 후보 경로들에 실제 요청을 보내 응답하는 경로 확정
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
          console.log('[village_world] 연결된 API 경로:', apiBase);
          return true;
        }
      } catch (e) {}
    }
    return false;
  }

  function loadPhaserAndInit() {
    myPlayerName = detectUserName();
    if (window.Phaser) {
      initVillageWorld();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js';
    script.onload = initVillageWorld;
    document.head.appendChild(script);
  }

  async function initVillageWorld() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) return;

    if (gameInstance) {
      gameInstance.destroy(true);
      gameInstance = null;
    }
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }

    npcSprites = {};
    npcLabels = {};
    otherPlayers = {};

    document.getElementById('vw-btn-talk').onclick = () => sendAction('talk');
    document.getElementById('vw-btn-buy').onclick = () => sendAction('buy');
    document.getElementById('vw-btn-takeover').onclick = () => sendAction('takeover');
    document.getElementById('vw-btn-close').onclick = closeDialog;

    const connected = await detectApiBase();
    const statusEl = document.getElementById('vw-conn-status');
    if (statusEl) {
      statusEl.innerText = connected ? '실시간 동기화 중' : '경로 확인 필요 (라우터 미등록)';
      statusEl.style.color = connected ? '#a3be8c' : '#bf616a';
    }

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

    if (apiBase) {
      syncWithServer();
      syncTimer = setInterval(() => {
        if (!document.getElementById('vw-phaser-container')) {
          clearInterval(syncTimer);
          return;
        }
        syncWithServer();
      }, 150);
    }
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

      const statusEl = document.getElementById('vw-conn-status');
      if (statusEl) {
        statusEl.innerText = '실시간 동기화 중';
        statusEl.style.color = '#a3be8c';
      }

      syncPlayers(data.players || []);
      syncResidents(data.residents || []);
    } catch (e) {
      const statusEl = document.getElementById('vw-conn-status');
      if (statusEl) {
        statusEl.innerText = '연결 재시도 중...';
        statusEl.style.color = '#bf616a';
      }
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
      current