import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { buildHeavyRover, roverThemes } from './heavy-rover.js';
import { orbitRover } from './rover-camera.js';
import { useLocale } from './Locale.jsx';

export function RoverThemes({ theme, setTheme }) {
  const { t } = useLocale();
  return (
    <div className="rover-themes" role="group" aria-label={t('Rover color theme')}>
      {Object.entries(roverThemes).map(([id, { label }]) => (
        <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>{t(label)}</button>
      ))}
    </div>
  );
}

export default function WorkshopRover({ theme, setTheme, overlay, plate, build }) {
  const { t } = useLocale();
  const host = useRef(null);
  const session = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const container = host.current;
    const resources = [];
    const track = resource => {
      resources.push(resource);
      return resource;
    };
    let renderer, orbit, observer, stopped = false, initializing = false;
    const disposeRenderer = () => { if (renderer) void renderer.dispose().catch(() => {}); };
    function cleanUp() {
      stopped = true;
      session.current = null;
      observer?.disconnect();
      orbit?.dispose();
      renderer?.domElement.remove();
      resources.splice(0).reverse().forEach(resource => resource.dispose());
      if (!initializing) disposeRenderer();
    }
    function fallback() {
      if (stopped) return;
      setReady(false);
      cleanUp();
    }
    async function mount() {
      renderer = new THREE.WebGPURenderer({ antialias: true });
      initializing = true;
      try { await renderer.init(); } finally {
        initializing = false;
        if (stopped) disposeRenderer();
      }
      if (stopped) return;
      renderer.onDeviceLost = fallback;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#18202a');
      scene.add(new THREE.HemisphereLight('#d5e8ff', '#82664d', 2));
      const light = new THREE.DirectionalLight('#fff1df', 3);
      light.position.set(4, 7, 5);
      scene.add(light);
      const grid = new THREE.GridHelper(24, 24, '#526a7d', '#344453');
      track(grid);
      grid.position.y = -0.01;
      scene.add(grid);
      const rover = buildHeavyRover(track, { plate, build });
      scene.add(rover.root);
      const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 60);
      let firstFrame = true;
      const draw = () => {
        if (stopped || !container.clientWidth || !container.clientHeight) return;
        try {
          orbit.position(0, 1.15, 0);
          renderer.render(scene, camera);
          if (firstFrame) {
            firstFrame = false;
            setReady(true);
          }
        } catch { fallback(); }
      };
      const canvas = renderer.domElement;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Stationary six-wheeled ARES-IX rover');
      container.append(canvas);
      orbit = orbitRover(camera, canvas, draw, { distance: 6.8 });
      observer = new ResizeObserver(() => {
        const { clientWidth: width, clientHeight: height } = container;
        if (!width || !height || stopped) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        draw();
      });
      observer.observe(container);
      session.current = { setTheme(id) { rover.setTheme(id); draw(); } };
    }
    mount().catch(fallback);
    return () => { if (!stopped) cleanUp(); };
  }, [plate, build]);

  useEffect(() => { if (ready) session.current?.setTheme(theme); }, [ready, theme]);
  useEffect(() => {
    if (ready) host.current?.querySelector('canvas')?.setAttribute('aria-label', t('Stationary six-wheeled ARES-IX rover'));
  }, [ready, t]);

  return (
    <div className="preview">
      <div className="workshop-canvas" ref={host} data-ready={ready} />
      <span className="preview-label">{t(ready ? 'ARES-IX · REFERENCE BUILD' : 'RV-01 · STATIC REFERENCE')}</span>
      {overlay}
      {ready && <div className="workshop-themes">
        <span className="preview-hint">{t('Drag to orbit · Scroll to zoom')}</span>
        <RoverThemes theme={theme} setTheme={setTheme} />
      </div>}
    </div>
  );
}
