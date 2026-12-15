(function () {
  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 768;
  }

  function loadScriptOnce(id, src) {
    return new Promise((resolve, reject) => {
      const existing = document.getElementById(id);
      if (existing) {
        existing.remove();
      }
      const script = document.createElement('script');
      script.id = id;
      script.src = src + '?v=' + Date.now();
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  async function resolveUiBasePath() {
    // 기존 플랫폼 정적 경로 후보 탐색
    const candidates = [
      '/modules/village_world/ui',
      '/village_world/ui',
      '/app/modules/village_world/ui'
    ];
    for (const base of candidates) {
      try {
        const res = await fetch(`${base}/world_core.js`, { method: 'HEAD' });
        if (res.ok) return base;
      } catch (e) {}
    }
    return '/modules/village_world/ui';
  }

  async function bootstrapVillageWorld() {
    const container = document.getElementById('vw-phaser-container');
    if (!container) {
      setTimeout(bootstrapVillageWorld, 100);
      return;
    }

    try {
      if (!window.Phaser) {
        await loadScriptOnce('vw-phaser-cdn', 'https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js');
      }

      const uiBase = await resolveUiBasePath();
      await loadScriptOnce('vw-core-script', `${uiBase}/world_core.js`);

      if (isMobileDevice()) {
        await loadScriptOnce('vw-device-script', `${uiBase}/mobile.js`);
        if (window.VW_Mobile && window.VW_Mobile.init) {
          window.VW_Mobile.init();
        }
      } else {
        await loadScriptOnce('vw-device-script', `${uiBase}/pc.js`);
        if (window.VW_PC && window.VW_PC.init) {
          window.VW_PC.init();
        }
      }
    } catch (e) {
      container.innerHTML = '<div style="padding:40px; text-align:center; color:#bf616a;">마을 모듈 파일을 불러오지 못했습니다.</div>';
    }
  }

  window.init_village_world = bootstrapVillageWorld;
  bootstrapVillageWorld();
})();