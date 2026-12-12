// Paste this file into the target browser's remote console on the classroom page.
// It leaves the production bundle and exercise state alone.
(() => {
  const key = 'soonamiPilot';
  if (globalThis[key]) {
    throw new Error('Pilot probe already installed. Reload the lesson to reinstall.');
  }

  const scene = document.querySelector('.terrain-rehearsal');
  const button = scene?.querySelector('.classroom-start .rehearsal-play');
  if (!button) throw new Error('Open the classroom lesson and wait for Start.');

  const clock = () => Number(scene.dataset.exerciseSeconds);
  const rounded = value => Math.round(value * 10) / 10;
  const windowMs = 8000;
  const firstClockLimitMs = 3000;
  let active = false;

  globalThis[key] = {
    next() {
      if (active) throw new Error('A sample is already armed.');
      if (document.hidden || !button.isConnected || button.disabled || clock() !== 0) {
        throw new Error('Reset to 0, wait for Start, and keep the lesson visible.');
      }

      active = true;
      return new Promise(resolve => {
        let tap;
        let request;
        let firstClock;
        let lastFrame;
        let lastClock = 0;
        const intervals = [];
        let context;

        const finish = (status, now) => {
          button.removeEventListener('pointerup', onPointerUp, true);
          document.removeEventListener('visibilitychange', onVisibility);
          cancelAnimationFrame(request);
          active = false;
          if (status === 'complete') intervals.sort((a, b) => a - b);
          const result = {
            status,
            ...context,
            tapToClockMs: firstClock === undefined ? null : rounded(firstClock - tap),
            clockStartSeconds: 0,
            clockEndSeconds: lastClock,
            clockAdvanceDuringSampleSeconds: firstClock === undefined
              ? null
              : Number((lastClock - context.clockAtWindowStartSeconds).toFixed(3)),
            sampleMs: firstClock === undefined ? null : rounded(now - firstClock),
            frameIntervals: intervals.length,
            p95RafIntervalMs: status === 'complete' ? rounded(intervals[Math.ceil(intervals.length * 0.95) - 1]) : null,
            intervalsOver50Ms: intervals.filter(value => value > 50).length,
          };
          resolve(result);
        };

        const onVisibility = () => {
          if (document.hidden) finish('backgrounded', performance.now());
        };

        const tick = now => {
          if (!button.isConnected) return finish('classroom changed', now);
          const seconds = clock();
          if (seconds < lastClock) return finish('clock moved backwards', now);
          lastClock = seconds;

          if (firstClock === undefined) {
            const elapsed = now - tap;
            if (elapsed >= firstClockLimitMs) return finish('clock start timeout', now);
            if (seconds > 0) {
              firstClock = now;
              lastFrame = now;
              context.clockAtWindowStartSeconds = seconds;
            }
          } else {
            intervals.push(now - lastFrame);
            lastFrame = now;
            if (now - firstClock >= windowMs) return finish('complete', now);
          }
          request = requestAnimationFrame(tick);
        };

        const onPointerUp = event => {
          if (!event.isTrusted || event.pointerType !== 'touch') return;
          button.removeEventListener('pointerup', onPointerUp, true);
          tap = event.timeStamp;
          const url = new URL(location.href);
          const assetPaths = Array.from(document.querySelectorAll(
            'script[type="module"][src], link[rel="stylesheet"][href]',
          )).map(element => new URL(element.src || element.href).pathname);
          context = {
            recordedAt: new Date().toISOString(),
            origin: url.origin,
            language: url.searchParams.get('lang'),
            lesson: url.searchParams.get('lesson'),
            enlargedText: url.searchParams.get('text') === 'large',
            assets: assetPaths,
            viewport: [innerWidth, innerHeight],
            devicePixelRatio,
            reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
            rate: Number(scene.querySelector('.rehearsal-timeline select')?.value) || null,
            initialCamera: scene.dataset.camera,
            initialSceneState: scene.dataset.state,
          };
          request = requestAnimationFrame(tick);
        };

        button.addEventListener('pointerup', onPointerUp, true);
        document.addEventListener('visibilitychange', onVisibility);
      });
    },
  };
})();
