import * as THREE from 'three/webgpu';

export const roverThemes = {
  industrial: { label: 'Industrial Blue', hull: [0.68, 0.65, 0.60], trim: [0.22, 0.20, 0.19], frame: [0.36, 0.34, 0.32], glow: [0.42, 0.78, 1], thruster: [0.35, 0.75, 1] },
  cyan: { label: 'Cyberpunk Cyan', hull: [0.24, 0.28, 0.34], trim: [0.10, 0.13, 0.18], frame: [0.18, 0.45, 0.56], glow: [0.05, 0.95, 1], thruster: [0.10, 0.90, 1] },
  magenta: { label: 'Plasma Magenta', hull: [0.28, 0.22, 0.30], trim: [0.14, 0.10, 0.16], frame: [0.48, 0.18, 0.38], glow: [1, 0.20, 0.72], thruster: [1, 0.25, 0.65] },
  gold: { label: 'Stealth Gold', hull: [0.18, 0.18, 0.20], trim: [0.10, 0.10, 0.11], frame: [0.76, 0.58, 0.22], glow: [1, 0.78, 0.25], thruster: [1, 0.65, 0.18] },
};

const WHEEL_RADIUS = 0.56;
export const CHASSIS_HEIGHT = 0.48 + WHEEL_RADIUS * 1.045;

function hollowWheel() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 32; i++) {
    const radius = WHEEL_RADIUS * (i % 2 ? 0.985 : 1.045);
    const a = i / 32 * Math.PI * 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * radius, Math.sin(a) * radius);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.35, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const tire = new THREE.ExtrudeGeometry(shape, { depth: 0.44, bevelEnabled: false, curveSegments: 16 });
  tire.translate(0, 0, -0.22);
  tire.rotateY(Math.PI / 2);
  return tire;
}

export function buildHeavyRover(track) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = CHASSIS_HEIGHT;
  root.add(body);
  const box = track(new THREE.BoxGeometry());
  const tire = track(hollowWheel());
  const material = (color, metalness, roughness) => track(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const paint = {
    hull: material(0xffffff, 0.35, 0.42), trim: material(0xffffff, 0.55, 0.35), frame: material(0xffffff, 0.45, 0.38),
    glow: track(new THREE.MeshBasicMaterial({ toneMapped: false })),
    thruster: track(new THREE.MeshBasicMaterial({ toneMapped: false })),
  };
  const glass = material(0x192634, 0.45, 0.16);
  const solar = material(0x263e60, 0.45, 0.22);
  const rubber = material(0x403832, 0.2, 0.65);

  function part(mat, position, scale, rotation = [0, 0, 0], parent = body) {
    const mesh = new THREE.Mesh(box, mat);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rotation, 'ZYX');
    parent.add(mesh);
    return mesh;
  }

  const { hull, trim, frame, glow, thruster } = paint;
  part(trim, [0, -0.15, -0.05], [1.45, 0.34, 3.25]);
  part(frame, [0, -0.45, 1.38], [1.85, 0.22, 0.26]);
  part(trim, [0, -0.45, 1.38], [0.46, 0.36, 0.42]);
  part(hull, [0, 0.56, -0.58], [1.82, 0.98, 2.15]);
  part(hull, [0, 1.20, -0.58], [1.48, 0.30, 2.05]);
  part(frame, [0, 0.14, 1.48], [1.56, 0.34, 0.72], [0.18, 0, 0]);
  part(frame, [0, 0.58, 1.24], [1.62, 0.82, 0.92]);
  part(glass, [0, 0.58, 1.66], [1.46, 0.66, 0.14], [-0.18, 0, 0]);
  for (const x of [-0.74, 0, 0.74]) part(frame, [x, 0.58, 1.71], [0.10, 0.72, 0.10], [-0.18, 0, 0]);
  part(glass, [0, 1.04, 1.46], [1.34, 0.24, 0.12], [-0.68, 0, 0]);
  part(hull, [0, 1.18, 1.18], [1.42, 0.18, 0.62]);
  part(glow, [0, 1.24, 1.48], [0.92, 0.07, 0.09], [-0.25, 0, 0]);
  for (const x of [-0.64, -0.50, 0.50, 0.64]) part(glow, [x, 1.16, 1.58], [0.11, 0.11, 0.10]);

  const wheels = [];
  const boosters = [];
  const jets = [];
  for (const side of [-1, 1]) {
    part(frame, [side * 0.94, 0.48, -0.58], [0.10, 0.54, 2.08]);
    for (const z of [-0.18, -1.02]) part(glass, [side * 0.98, 0.64, z], [0.04, 0.14, 0.66]);
    part(frame, [side * 0.93, 0.52, 0.58], [0.08, 0.88, 0.50]);
    part(glass, [side * 0.96, 0.72, 0.58], [0.04, 0.34, 0.32]);
    part(glass, [side * 0.82, 0.58, 1.24], [0.06, 0.62, 0.64]);
    const rail = side * 0.58;
    part(frame, [rail, 1.38, -0.45], [0.06, 0.06, 2.15]);
    for (const z of [-1.35, -0.45, 0.45]) part(frame, [rail, 1.31, z], [0.05, 0.14, 0.05]);
    part(solar, [rail * 1.15, 1.24, -0.82], [0.46, 0.05, 0.92], [0, 0, -rail * 0.42]);
    part(glow, [side * 0.45, 0.14, 1.85], [0.24, 0.07, 0.07]);
    part(trim, [side * 0.52, 0.35, -1.75], [0.34, 0.32, 0.28]);
    boosters.push(part(thruster, [side * 0.52, 0.35, -2.25], [0.24, 0.22, 0.85]));
    for (const z of [-1, 1]) jets.push(part(glow, [side * 0.72, -0.35, z], [0.26, 1, 0.26]));

    for (const [z, steerFactor, width] of [[1.38, 1, 1.16], [0, 0, 1.18], [-1.32, -0.75, 1.16]]) {
      const x = side * width;
      part(frame, [x * 0.72, -0.32, z], [0.42, 0.14, 0.16]);
      const pivot = new THREE.Group();
      pivot.position.set(x, -0.48, z);
      const wheel = new THREE.Mesh(tire, rubber);
      pivot.add(wheel);
      body.add(pivot);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.4;
        part(frame, [0, Math.sin(a) * 0.18, Math.cos(a) * 0.18], [0.23, 0.09, 0.36], [-a, 0, 0], wheel);
      }
      wheels.push({ pivot, wheel, steerFactor });
    }
  }

  function pose({ travel = 0, steer = 0, boost = false, hover = 0, time = 0, pitch = 0, roll = 0 } = {}) {
    body.rotation.set(pitch, 0, roll, 'ZYX');
    for (const { pivot, wheel, steerFactor } of wheels) {
      pivot.rotation.y = steerFactor * steer;
      wheel.rotation.x = travel / WHEEL_RADIUS;
    }
    const pulse = 1 + Math.sin(time * 0.025) * 0.14;
    for (const flame of boosters) {
      flame.visible = boost;
      flame.scale.z = 0.85 * pulse;
      flame.position.z = -1.89 - flame.scale.z / 2;
    }
    for (const jet of jets) {
      jet.visible = hover > 0;
      jet.scale.y = hover * pulse;
      jet.position.y = -0.35 - jet.scale.y / 2;
    }
  }

  function setTheme(id) {
    const theme = roverThemes[id];
    for (const [key, mat] of Object.entries(paint)) mat.color.setRGB(...theme[key]);
  }

  setTheme('industrial');
  pose();
  return { root, pose, setTheme };
}
