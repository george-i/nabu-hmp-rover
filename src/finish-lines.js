import * as THREE from 'three/webgpu';

const HALF_WIDTH = 9;
const POST_HEIGHT = 7;

// Start at the pad and finish at the 1,000 m goal along the starting heading (+z).
export function raceLines({ config, pad, groundHeight, passDistance = 1000 }) {
  const edge = config.size / 2 - 2;
  const lines = [{ kind: 'start', x: pad.x, z: pad.z }];
  const z = pad.z + passDistance;
  if (Math.abs(pad.x) < edge && Math.abs(z) < edge) lines.push({ kind: 'finish', x: pad.x, z });
  return lines.map(line => {
    const ground = groundHeight(line.x, line.z);
    return { ...line, ground, y: config.flight ? ground + config.flight.startAltitude - POST_HEIGHT / 2 : ground };
  });
}

function checkerTexture(track, label, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const cell = 24;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 22; col++) {
    ctx.fillStyle = (row + col) % 2 ? '#101418' : '#f4f6f8';
    ctx.fillRect(col * cell, row * cell, cell, cell);
  }
  if (label) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, cell, 512, 96 - 2 * cell);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 48);
  }
  const texture = track(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createRaceLines(scene, lines, track) {
  const postGeometry = track(new THREE.CylinderGeometry(0.35, 0.35, POST_HEIGHT, 12));
  const postMaterial = track(new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 0.4, roughness: 0.5 }));
  const stripeGeometry = track(new THREE.PlaneGeometry(HALF_WIDTH * 2, 2.4));
  const bannerGeometry = track(new THREE.PlaneGeometry(HALF_WIDTH * 2, 3));
  const stripeTexture = track(checkerTexture(track, '', 'rgba(0,0,0,0)'));
  stripeTexture.wrapS = stripeTexture.wrapT = THREE.ClampToEdgeWrapping;

  for (const line of lines) {
    const isFinish = line.kind === 'finish';
    const group = new THREE.Group();
    group.position.set(line.x, line.y, line.z);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeometry, postMaterial);
      post.position.set(side * HALF_WIDTH, POST_HEIGHT / 2, 0);
      group.add(post);
    }
    const bannerMaterial = track(new THREE.MeshBasicMaterial({
      map: checkerTexture(track, isFinish ? 'FINISH' : 'START', isFinish ? '#c0392b' : '#1f9d55'),
      side: THREE.DoubleSide,
    }));
    const banner = new THREE.Mesh(bannerGeometry, bannerMaterial);
    banner.position.set(0, POST_HEIGHT - 1.5, 0);
    group.add(banner);
    // The ground stripe only makes sense where the rover drives on the surface.
    if (line.ground === line.y) {
      const stripe = new THREE.Mesh(stripeGeometry, track(new THREE.MeshBasicMaterial({ map: stripeTexture, side: THREE.DoubleSide })));
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.08, 0);
      group.add(stripe);
    }
    scene.add(group);
  }
}
