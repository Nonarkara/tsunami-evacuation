// Paste into the classroom page's remote console. Trials stay in this browser.
(() => {
  if (globalThis.soonamiPilot) throw new Error('Pilot probe already installed. Reload to reinstall.');
  const key = 'soonami.field-pilot.trials';
  const pauseNames = ['Pause rehearsal', 'หยุดชั่วคราวแบบฝึก'];
  const round = value => Math.round(value * 10) / 10;
  const windowMs = 8000;
  const firstClockLimitMs = 3000;
  const progressLimitMs = 1000;
  let active = false;

  globalThis.soonamiPilot = {
    trials: () => JSON.parse(localStorage.getItem(key) ?? '[]'),
    next({input = 'touch pointer'} = {}) {
      if (active) throw new Error('A sample is already armed.');
      const scene = document.querySelector('.terrain-rehearsal[data-state="ready"][data-experiment="crowd"]');
      const button = scene?.querySelector('.classroom-start .rehearsal-play');
      const speed = scene?.querySelector('.classroom-console .rehearsal-timeline select');
      const clock = () => Number(scene.dataset.exerciseSeconds);
      const playing = () => pauseNames.includes(button.getAttribute('aria-label'));
      if (document.hidden || !button || button.disabled || !Number(speed?.value) || clock() !== 0 || playing()) {
        throw new Error('Open the ready classroom, reset to 0, and keep it visible with Start or Resume available.');
      }

      const url = new URL(location.href);
      const modeButton = document.querySelector('button[aria-label="2D map"]');
      const mapMode = () => modeButton?.getAttribute('aria-pressed') === 'true' ? '2D' : '3D';
      const gl = scene.querySelector('.maplibregl-canvas')?.getContext('webgl2');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      const context = {
        recordedAt: new Date().toISOString(),
        origin: url.origin,
        language: url.searchParams.get('lang') ?? document.documentElement.lang,
        lesson: url.searchParams.get('lesson'),
        enlargedText: url.searchParams.get('text') === 'large',
        assets: Array.from(document.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]'),
          element => new URL(element.src || element.href).pathname),
        viewport: [innerWidth, innerHeight],
        devicePixelRatio,
        userAgent: navigator.userAgent,
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        rate: Number(speed.value),
        mode: mapMode(),
        initialCamera: scene.dataset.camera,
        initialSceneState: scene.dataset.state,
        input,
      };

      active = true;
      return new Promise(resolve => {
        let tap;
        let request;
        let firstClock;
        let lastFrame;
        let lastProgress;
        let lastClock = 0;
        let clockAtWindowStartSeconds;
        const intervals = [];

        const finish = (status, now) => {
          clearTimeout(armTimeout);
          button.removeEventListener('pointerup', onPointerUp, true);
          document.removeEventListener('visibilitychange', onVisibility);
          scene.removeEventListener('input', onInput);
          cancelAnimationFrame(request);
          active = false;
          if (status === 'complete') intervals.sort((a, b) => a - b);
          const result = {
            status,
            ...context,
            tapToClockMs: firstClock === undefined ? null : round(firstClock - tap),
            clockStartSeconds: 0,
            clockAtWindowStartSeconds: clockAtWindowStartSeconds ?? null,
            clockEndSeconds: lastClock,
            clockAdvanceDuringSampleSeconds: firstClock === undefined
              ? null : Number((lastClock - clockAtWindowStartSeconds).toFixed(3)),
            sampleMs: firstClock === undefined ? null : round(now - firstClock),
            frameIntervals: intervals.length,
            p95RafIntervalMs: status === 'complete' ? round(intervals[Math.ceil(intervals.length * 0.95) - 1]) : null,
            intervalsOver50Ms: intervals.filter(value => value > 50).length,
          };
          try {
            localStorage.setItem(key, JSON.stringify([...globalThis.soonamiPilot.trials(), result]));
          } catch (error) {
            result.storageError = String(error);
          }
          resolve(result);
        };

        const onVisibility = () => {
          if (document.hidden) finish('backgrounded', performance.now());
        };
        const onInput = event => {
          if (event.target.matches('.classroom-console input[type="range"], .classroom-console select')) {
            finish('playback controls changed', performance.now());
          }
        };
        const tick = now => {
          if (!button.isConnected || !modeButton?.isConnected || scene.dataset.state !== 'ready' || scene.dataset.experiment !== 'crowd' ||
              mapMode() !== context.mode || Number(speed.value) !== context.rate) {
            return finish('classroom changed', now);
          }
          const seconds = clock();
          if (!Number.isFinite(seconds) || seconds < lastClock) return finish('clock invalid or moved backwards', now);
          if (seconds > lastClock) lastProgress = now;
          lastClock = seconds;

          if (firstClock === undefined) {
            if (now - tap >= firstClockLimitMs) return finish('clock start timeout', now);
            if (seconds > 0 && playing()) {
              firstClock = lastFrame = now;
              clockAtWindowStartSeconds = seconds;
            }
          } else {
            if (!playing()) return finish('playback paused, stalled or finished', now);
            if (now - lastProgress >= progressLimitMs) return finish('clock stopped advancing', now);
            intervals.push(now - lastFrame);
            lastFrame = now;
            if (now - firstClock >= windowMs) {
              return finish(seconds > clockAtWindowStartSeconds ? 'complete' : 'clock did not advance', now);
            }
          }
          request = requestAnimationFrame(tick);
        };

        const onPointerUp = event => {
          if (!event.isTrusted || event.pointerType !== 'touch') return;
          clearTimeout(armTimeout);
          button.removeEventListener('pointerup', onPointerUp, true);
          tap = event.timeStamp;
          request = requestAnimationFrame(tick);
        };

        const armTimeout = setTimeout(() => finish('no Start tap', performance.now()), 30000);
        button.addEventListener('pointerup', onPointerUp, true);
        document.addEventListener('visibilitychange', onVisibility);
        scene.addEventListener('input', onInput);
      });
    },
  };
})();
