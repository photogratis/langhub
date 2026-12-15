window.VW_PC = (function () {
  const core = window.VW_Core;
  const state = core.state;

  let targetPoint = null;
  let targetMarker = null;
  let minimapCam = null;
  let cursors = null;
  let wasd = null;
  let spaceKey = null;
  let escKey = null;

  function togglePcFullscreen() {
    const wrapper = document.getElementById('vw-wrapper');
    const btn = document.getElementById('vw-btn-fullscreen');
    if (!wrapper) return;

    const enable = !wrapper.classList.contains('vw-fullscreen');
    if (enable) {
      wrapper.classList.add('vw-fullscreen');
      if (btn) btn.innerText = '원래 크기로';
    } else {
      wrapper.classList.remove('vw-fullscreen');
      if (btn) btn.innerText = '전체화면';
    }

    if (state.gameInstance && state.gameInstance.scale) {
      setTimeout(() => state.gameInstance.scale.refresh(), 80);
    }
  }

  function init() {
    const container = document.getElementById('vw-phaser-container');
    const wrapper = document.getElementById('vw-wrapper');
    if (!container) return;

    if (wrapper) {
      wrapper.classList.remove('vw-mobile-mode');
      wrapper.classList.remove('vw-fullscreen');
    }

    const guideEl = document.getElementById('vw-hud-guide');
    if (guideEl) {
      guideEl.innerHTML = '<strong>2.5D 마을 광장</strong> | 이동: 마우스 클릭 · 방향키 | 대화: 주민 클릭 · 스페이스';
    }

    core.cleanup();
    container.innerHTML = '';
    targetPoint = null;
    core.bindDialogButtons();

    const btnFs = document.getElementById('vw-btn-fullscreen');
    if (btnFs) {
      btnFs.innerText = '전체화면';
      btnFs.onclick = togglePcFullscreen;
    }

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

    state.gameInstance = new Phaser.Game(config);
    core.fetchLoggedInUserFromServer();
    core.findApiBaseInBackground();
  }

  function preload() {
    core.preloadCommonTextures(this);
  }

  function create() {
    core.buildWorldEnvironment(this);

    // 마우스 클릭 목적지 표시 링
    targetMarker = this.add.circle(0, 0, 12, 0x38bdf8, 0.55);
    targetMarker.setStrokeStyle(2, 0xffffff, 0.8);
    targetMarker.setVisible(false);
    targetMarker.setDepth(5);

    // PC 우측 상단 미니맵 카메라
    minimapCam = this.cameras.add(795, 12, 150, 100)
      .setZoom(0.0625)
      .setName('minimap');
    minimapCam.setBackgroundColor(0x1e293b);
    minimapCam.centerOn(state.WORLD_W / 2, state.WORLD_H / 2);
    if (state.playerLabel) minimapCam.ignore(state.playerLabel);

    state.ignoreLabelsCallback = (label) => {
      if (minimapCam) minimapCam.ignore(label);
    };

    cursors = this.input.keyboard.createCursorKeys();
    wasd = this.input.keyboard.addKeys('W,A,S,D');
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);

    // PC 마우스 클릭 이동 및 주민 직접 클릭
    this.input.on('pointerdown', (pointer) => {
      if (core.isDialogOpen()) return;

      const worldX = pointer.worldX;
      const worldY = pointer.worldY;

      let clickedNpc = null;
      Object.values(state.npcSprites).forEach(sprite => {
        const distToClick = Phaser.Math.Distance.Between(worldX, worldY, sprite.x, sprite.y);
        if (distToClick < 40) {
          clickedNpc = sprite;
        }
      });

      if (clickedNpc) {
        const distToPlayer = Phaser.Math.Distance.Between(state.player.x, state.player.y, clickedNpc.x, clickedNpc.y);
        if (distToPlayer < 115) {
          core.openNpcDialog(clickedNpc.npcData);
          return;
        }
      }

      targetPoint = { x: worldX, y: worldY };
      targetMarker.setPosition(worldX, worldY);
      targetMarker.setVisible(true);
    });
  }

  function update() {
    if (!state.player) return;
    const speed = 240;
    state.player.setVelocity(0);

    if (core.isDialogOpen()) {
      if (Phaser.Input.Keyboard.JustDown(escKey)) {
        core.closeDialog();
      }
      return;
    }

    let vx = 0;
    let vy = 0;
    if (cursors.left.isDown || wasd.A.isDown) vx -= 1;
    if (cursors.right.isDown || wasd.D.isDown) vx += 1;
    if (cursors.up.isDown || wasd.W.isDown) vy -= 1;
    if (cursors.down.isDown || wasd.S.isDown) vy += 1;

    const keyPressed = vx !== 0 || vy !== 0;

    if (keyPressed) {
      if (targetPoint) {
        targetPoint = null;
        if (targetMarker) targetMarker.setVisible(false);
      }
      const len = Math.sqrt(vx * vx + vy * vy);
      state.player.setVelocity((vx / len) * speed, (vy / len) * speed);
    } else if (targetPoint) {
      const dist = Phaser.Math.Distance.Between(state.player.x, state.player.y, targetPoint.x, targetPoint.y);
      if (dist > 6) {
        state.activeScene.physics.moveTo(state.player, targetPoint.x, targetPoint.y, speed);
      } else {
        state.player.setVelocity(0);
        targetPoint = null;
        if (targetMarker) targetMarker.setVisible(false);
      }
    }

    core.updatePlayerDepthAndHud();

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      core.openNearestNpcDialog();
    }
  }

  return { init };
})();