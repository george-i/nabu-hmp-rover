export function orbitRover(camera, canvas, redraw, { yaw = 0.72, distance = 7.2 } = {}) {
  let pitch = 0.32;
  let pointer = null;
  let x, y;
  const controller = new AbortController();
  const { signal } = controller;
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer !== null) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    x = event.clientX;
    y = event.clientY;
  }, { signal });
  canvas.addEventListener('lostpointercapture', event => {
    if (pointer === event.pointerId) pointer = null;
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId) return;
    yaw -= (event.clientX - x) * 0.007;
    pitch = Math.max(0.12, Math.min(1.35, pitch + (event.clientY - y) * 0.007));
    x = event.clientX;
    y = event.clientY;
    redraw();
  }, { signal });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    distance = Math.max(3.5, Math.min(18, distance + event.deltaY * scale * 0.006));
    redraw();
  }, { signal, passive: false });

  return {
    position(x, y, z, heading = 0, ground) {
      const horizontal = Math.cos(pitch) * distance;
      const eyeX = x + Math.sin(yaw + heading) * horizontal;
      const eyeZ = z + Math.cos(yaw + heading) * horizontal;
      camera.position.set(eyeX, Math.max(y + Math.sin(pitch) * distance, (ground?.(eyeX, eyeZ) ?? -Infinity) + 0.4), eyeZ);
      camera.lookAt(x, y, z);
    },
    dispose: () => controller.abort(),
  };
}

