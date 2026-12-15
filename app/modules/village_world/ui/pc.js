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

  function isTypingInForm() {
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable;
  }

  function syncKeyboardCaptureState(scene) {
    if (!scene || !scene.input || !scene.input.keyboard) return;
    const typing = isTypingInForm() || core.isDialogOpen();
    scene.input.keyboard.enabled = !typing;
  }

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
      guideEl.innerHTML = '| 이동: 클릭·방향키 | 대화: 클릭·스페이스';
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

  function setupSceneOverlays(scene) {
    targetPoint = null;
    targetMarker = scene.add.circle(0, 0, 12, 0x38bdf8, 0.55);
    targetMarker.setStrokeStyle(2, 0xffffff, 0.8);
    targetMarker.setVisible(false);
    targetMarker.setDepth(5);
    if (minimapCam) {
      minimapCam.setZoom(Math.min(150 / state.WORLD_W, 100 / state.WORLD_H));
      minimapCam.centerOn(state.WORLD_W / 2, state.WORLD_H / 2);
      if (state.playerLabel) minimapCam.ignore(state.playerLabel);
    }
  }

  function create() {
    this.onMapRebuilt = () => setupSceneOverlays(this);
    core.buildWorldEnvironment(this);

    minimapCam = this.cameras.add(795, 12, 150, 100)
      .setZoom(Math.min(150 / state.WORLD_W, 100 / state.WORLD_H))
      .setName('minimap');
    minimapCam.setBackgroundColor(0x1e293b);
    minimapCam.centerOn(state.WORLD_W / 2, state.WORLD_H / 2);
    state.minimapCam = minimapCam;

    state.ignoreLabelsCallback = (label) => {
      if (minimapCam) minimapCam.ignore(label);
    };

    setupSceneOverlays(this);

    // 입력 칸(input/select/textarea)에 포커스가 있을 때 Phaser가 W, A, S, D, Space 키를 가로채지 않도록 설정
    this.input.keyboard.disableGlobalCapture();

    cursors = this.input.keyboard.createCursorKeys();
    wasd = {
      W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
      A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
      S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
      D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false)
    };
    spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);
    escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC, false);

    this.input.on('pointerdown', (pointer) => {
      if (core.isDialogOpen() || isTypingInForm()) return;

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
      if (targetMarker) {
        targetMarker.setPosition(worldX, worldY);
        targetMarker.setVisible(true);
      }
    });
  }

  function update(time) {
    if (!state.player) return;
    const speed = 240;
    state.player.setVelocity(0);

    syncKeyboardCaptureState(this);

    if (core.isDialogOpen() || isTypingInForm()) {
      if (!isTypingInForm() && Phaser.Input.Keyboard.JustDown(escKey)) {
        core.closeDialog();
      }
      core.updatePlayerDepthAndHud(time, false);
      return;
    }

    let vx = 0;
    let vy = 0;
    if (cursors.left.isDown || wasd.A.isDown) vx -= 1;
    if (cursors.right.isDown || wasd.D.isDown) vx += 1;
    if (cursors.up.isDown || wasd.W.isDown) vy -= 1;
    if (cursors.down.isDown || wasd.S.isDown) vy += 1;

    const keyPressed = vx !== 0 || vy !== 0;
    let isMovingNow = false;

    if (keyPressed) {
      if (targetPoint) {
        targetPoint = null;
        if (targetMarker) targetMarker.setVisible(false);
      }
      const len = Math.sqrt(vx * vx + vy * vy);
      state.player.setVelocity((vx / len) * speed, (vy / len) * speed);
      isMovingNow = true;
    } else if (targetPoint) {
      const dist = Phaser.Math.Distance.Between(state.player.x, state.player.y, targetPoint.x, targetPoint.y);
      if (dist > 6) {
        state.activeScene.physics.moveTo(state.player, targetPoint.x, targetPoint.y, speed);
        isMovingNow = true;
      } else {
        state.player.setVelocity(0);
        targetPoint = null;
        if (targetMarker) targetMarker.setVisible(false);
      }
    }

    core.updatePlayerDepthAndHud(time, isMovingNow);

    if (Phaser.Input.Keyboard.JustDown(spaceKey)) {
      core.openNearestNpcDialog();
    }
  }

  return { init };
})();