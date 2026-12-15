window.VW_Mobile = (function () {
  const core = window.VW_Core;
  const state = core.state;

  let joyBase = null;
  let joyThumb = null;
  let joyActionBtn = null;
  let joyActionText = null;
  let joyPointerId = null;
  let joyOriginX = 115;
  let joyOriginY = 485;
  let joyVector = { x: 0, y: 0 };
  const JOY_RADIUS = 56;

  function setMobileFullscreen(enable) {
    const wrapper = document.getElementById('vw-wrapper');
    const btn = document.getElementById('vw-btn-fullscreen');
    if (!wrapper) return;

    wrapper.classList.add('vw-mobile-mode');

    if (enable) {
      wrapper.classList.add('vw-fullscreen');
      if (btn) btn.innerText = '나가기';
      if (wrapper.requestFullscreen) {
        wrapper.requestFullscreen().catch(() => {});
      }
    } else {
      wrapper.classList.remove('vw-fullscreen');
      if (btn) btn.innerText = '전체화면';
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    if (state.gameInstance && state.gameInstance.scale) {
      setTimeout(() => state.gameInstance.scale.refresh(), 80);
    }
  }

  function init() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) return;

    const guideEl = document.getElementById('vw-hud-guide');
    if (guideEl) guideEl.innerHTML = '';

    const coordsWrap = document.getElementById('vw-coords-wrap');
    if (coordsWrap) coordsWrap.style.display = 'none';

    core.cleanup();
    container.innerHTML = '';
    joyPointerId = null;
    joyVector = { x: 0, y: 0 };
    core.bindDialogButtons();

    setMobileFullscreen(true);

    const btnFs = document.getElementById('vw-btn-fullscreen');
    if (btnFs) {
      btnFs.onclick = () => {
        const wrapper = document.getElementById('vw-wrapper');
        const isFull = wrapper && wrapper.classList.contains('vw-fullscreen');
        setMobileFullscreen(!isFull);
      };
    }

    const config = {
      type: Phaser.CANVAS,
      width: 960,
      height: 600,
      parent: 'vw-phaser-container',
      pixelArt: true,
      input: {
        activePointers: 3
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

    state.gameInstance = new Phaser.Game(config);
    core.fetchLoggedInUserFromServer();
    core.findApiBaseInBackground();
  }

  function preload() {
    core.preloadCommonTextures(this);
  }

  function buildJoystickVisuals(scene) {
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

    joyActionBtn = scene.add.circle(855, 495, 44, 0x4c566a, 0.65);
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
      if (core.isDialogOpen()) return;
      core.openNearestNpcDialog();
    });
  }

  function create() {
    this.onMapRebuilt = () => buildJoystickVisuals(this);
    core.buildWorldEnvironment(this);
    buildJoystickVisuals(this);

    this.input.on('pointerdown', (pointer) => {
      if (core.isDialogOpen()) return;

      const distToAction = Phaser.Math.Distance.Between(pointer.x, pointer.y, 855, 495);
      if (distToAction < 55) return;

      if (pointer.x < 480 && pointer.y > 160 && joyPointerId === null) {
        joyPointerId = pointer.id;
        joyOriginX = Phaser.Math.Clamp(pointer.x, 75, 260);
        joyOriginY = Phaser.Math.Clamp(pointer.y, 320, 525);
        if (joyBase) {
          joyBase.setPosition(joyOriginX, joyOriginY);
          joyBase.setAlpha(0.75);
        }
        if (joyThumb) {
          joyThumb.setPosition(joyOriginX, joyOriginY);
          joyThumb.setAlpha(0.95);
        }
      }
    });

    this.input.on('pointermove', (pointer) => {
      if (pointer.id !== joyPointerId) return;

      const dx = pointer.x - joyOriginX;
      const dy = pointer.y - joyOriginY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, JOY_RADIUS);

      if (joyThumb) {
        joyThumb.setPosition(
          joyOriginX + Math.cos(angle) * clampedDist,
          joyOriginY + Math.sin(angle) * clampedDist
        );
      }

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
      if (joyBase) {
        joyBase.setPosition(joyOriginX, joyOriginY);
        joyBase.setAlpha(0.45);
      }
      if (joyThumb) {
        joyThumb.setPosition(joyOriginX, joyOriginY);
        joyThumb.setAlpha(0.8);
      }
    };

    this.input.on('pointerup', resetJoystick);
    this.input.on('pointercancel', resetJoystick);
  }

  function update(time) {
    if (!state.player) return;
    const speed = 240;
    state.player.setVelocity(0);

    if (core.isDialogOpen()) {
      core.updatePlayerDepthAndHud(time, false);
      return;
    }

    const isMovingNow = joyVector.x !== 0 || joyVector.y !== 0;
    if (isMovingNow) {
      state.player.setVelocity(joyVector.x * speed, joyVector.y * speed);
    }

    const nearbyNpc = core.getNearestNpc(110);
    if (joyActionBtn) {
      joyActionBtn.setFillStyle(nearbyNpc ? 0xa3be8c : 0x4c566a, nearbyNpc ? 0.9 : 0.6);
    }

    core.updatePlayerDepthAndHud(time, isMovingNow);
  }

  return { init };
})();