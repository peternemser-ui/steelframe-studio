import * as THREE from 'three';
import { speckleTexture } from './materials.js';

export const ENVIRONMENTS = {
  grass: { label: 'Grassland', ground: '#5d7c4c', speck: '#4a663c', sky: '#9fc3e0', fog: 0.0022 },
  desert: { label: 'Desert', ground: '#c9a96e', speck: '#b3905a', sky: '#b8d2e6', fog: 0.0018 },
  forest: { label: 'Forest clearing', ground: '#46603c', speck: '#38502e', sky: '#8fb4cd', fog: 0.003 },
  urban: { label: 'Urban lot', ground: '#9a9a9a', speck: '#848484', sky: '#a7bccb', fog: 0.002 },
  snow: { label: 'Snowfield', ground: '#e8edf2', speck: '#d5dde4', sky: '#c7d6e2', fog: 0.0026 },
};

export function applyEnvironment(app, key) {
  const env = ENVIRONMENTS[key] || ENVIRONMENTS.grass;
  const tex = speckleTexture(key, env.ground, env.speck);
  tex.repeat.set(160, 160);
  app.ground.material.map = tex;
  app.ground.material.color.set(0xffffff);
  app.ground.material.needsUpdate = true;
  app.scene.background = new THREE.Color(env.sky);
  app.scene.fog = new THREE.FogExp2(new THREE.Color(env.sky), env.fog);
}

// hour in [6, 18]; moves the sun east → overhead → west.
export function applySun(app, hour) {
  const t = Math.min(0.98, Math.max(0.02, (hour - 6) / 12));
  const theta = Math.PI * t;
  const elev = Math.sin(theta);
  app.dirLight.position.set(Math.cos(theta) * 70, elev * 65 + 6, 28);
  app.dirLight.intensity = 0.5 + elev * 1.6;
  const warm = new THREE.Color(0xffd3a3);
  const noon = new THREE.Color(0xffffff);
  app.dirLight.color.copy(warm).lerp(noon, Math.min(1, elev * 1.6));
  app.hemiLight.intensity = 0.35 + elev * 0.35;
}
