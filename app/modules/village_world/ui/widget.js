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
      script.onerror = () => reject(new Error('스크립트 로드 실패: ' + src));
      document.head.appendChild(script);
    });
  }

  async function resolveUiBasePath() {
    const candidates = [
      '/api/village_world/ui',
      '/api/modules/village_world/ui',
      '/village_world/ui',
      '/modules/village_world/ui'
    ];

    try {
      const specRes = await fetch('/openapi.json');
      if (specRes.ok) {
        const spec = await specRes.json();
        const paths = Object.keys(spec.paths || {});
        const uiPath = paths.find(p => p.includes('village_world') && p.includes('/ui/'));
        if (uiPath) {
          candidates.unshift(uiPath.replace(/\/\{filename\}$/, ''));
        }
      }
    } catch (e) {}

    for (const base of [...new Set(candidates)]) {
      try {
        const res = await fetch(`${base}/world_core.js`, { method: 'GET' });
        if (res.ok) return base;
      } catch (e) {}
    }
    throw new Error('UI 경로를 찾을 수 없습니다.');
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
      container.innerHTML = `<div style="padding:40px; text-align:center; color:#bf616a;">마을 모듈 파일을 불러오지 못했습니다.<br><small>${e.message}</small></div>`;
    }
  }

  window.init_village_world = bootstrapVillageWorld;
  bootstrapVillageWorld();
})();