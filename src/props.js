import * as THREE from 'three';

// Simple stylized scale props: a person (~1.75 m), a car (~4.4 m), a pine tree.

export const PROP_TYPES = {
  person: { label: 'Person' },
  car: { label: 'Car' },
  tree: { label: 'Tree' },
};

function mat(color, rough = 0.8, metal = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

export function buildPropGroup(data) {
  const g = new THREE.Group();
  g.userData.propId = data.id;
  if (data.type === 'person') buildPerson(g);
  else if (data.type === 'car') buildCar(g);
  else buildTree(g);
  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return g;
}

function buildPerson(g) {
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.8, 10), mat(0x3a4a5c));
  legs.position.y = 0.4;
  g.add(legs);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), mat(0xc2572e));
  torso.position.y = 1.1;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), mat(0xd9b08c));
  head.position.y = 1.62;
  g.add(head);
}

function buildCar(g) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.55, 1.78), mat(0x8a2f2b, 0.4, 0.5));
  body.position.y = 0.62;
  g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 1.6), mat(0x273138, 0.2, 0.3));
  cabin.position.set(-0.2, 1.12, 0);
  g.add(cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16);
  wheelGeo.rotateX(Math.PI / 2);
  const wheelMat = mat(0x1a1d20, 0.9);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(sx * 1.35, 0.32, sz * 0.8);
      g.add(w);
    }
  }
}

function buildTree(g) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.1, 8), mat(0x5c4530));
  trunk.position.y = 0.55;
  g.add(trunk);
  const folMat = mat(0x3c5e38);
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.9, 10), folMat);
  c1.position.y = 1.9;
  g.add(c1);
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.5, 10), folMat);
  c2.position.y = 2.8;
  g.add(c2);
}
