(function () {
  let userPoints = 100;
  let selectedNpc = null;
  let npcSprites = {};
  let npcLabels = {};
  let player = null;
  let playerLabel = null;
  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;
  let pollTimer = null;
  let gameInstance = null;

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

    // 기존 인스턴스가 남아있다면 정리
    if (gameInstance) {
      gameInstance.destroy(true);
      gameInstance = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    npcSprites = {};
    npcLabels = {};

    // 버튼 이벤트 연결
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

    // 플레이어 (파란색)
    g.fillStyle(0x5e81ac, 1);
    g.fillCircle(18, 18, 18);
    g.lineStyle(3, 0xffffff, 1);
    g.strokeCircle(18, 18, 17);
    g.generateTexture('vw_player_tex', 36, 36);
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

    // 플레이어 생성
    player = this.physics.add.sprite(480, 480, 'vw_player_tex');
    player.setCollideWorldBounds(true);

    playerLabel = this.add.text(480, 508, '나 (플레이어)', {
      fontSize: '13px',
      color: '#88c0d0',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    fetchResidents(this);
    pollTimer = setInterval(() => {
      if (!document.getElementById('vw-phaser-container')) {
        clearInterval(pollTimer);
        return;
      }
      fetchResidents(this);
    }, 3000);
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

    if (cursors.left.isDown || wasd.A.isDown) player.setVelocityX(-speed);
    else if (cursors.right.isDown || wasd.D.isDown) player.setVelocityX(speed);

    if (cursors.up.isDown || wasd.W.isDown) player.setVelocityY(-speed);
    else if (cursors.down.isDown || wasd.S.isDown) player.setVelocityY(speed);

    if (playerLabel) {
      playerLabel.setPosition(player.x, player.y + 28);
    }

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      openNearestNpcDialog();
    }
  }

  async function fetchResidents(scene) {
    try {
      const res = await fetch('/village_world/api/residents');
      const data = await res.json();

      data.residents.forEach(npc => {
        const tex = npc.occupied_by_user ? 'vw_user_npc_tex' : 'vw_npc_tex';

        if (!npcSprites[npc.id]) {
          const sprite = scene.physics.add.sprite(npc.x, npc.y, tex);
          sprite.npcData = npc;
          npcSprites[npc.id] = sprite;

          const label = scene.add.text(npc.x, npc.y + 28, npc.name, {
            fontSize: '12px',
            color: '#ebcb8b',
            backgroundColor: 'rgba(0,0,0,0.5)',
            padding: { x: 4, y: 2 }
          }).setOrigin(0.5);
          npcLabels[npc.id] = label;
        } else {
          const sprite = npcSprites[npc.id];
          sprite.setTexture(tex);
          sprite.npcData = npc;

          scene.tweens.add({
            targets: sprite,
            x: npc.x,
            y: npc.y,
            duration: 1200,
            ease: 'Power1'
          });
          scene.tweens.add({
            targets: npcLabels[npc.id],
            x: npc.x,
            y: npc.y + 28,
            duration: 1200,
            ease: 'Power1'
          });
          npcLabels[npc.id].setText(npc.name);
        }
      });
    } catch (e) {
      console.error('주민 데이터 로드 실패:', e);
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
        user_name: '나(유저)'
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