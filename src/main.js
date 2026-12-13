import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as S from './state.js';
import { initEditor } from './editor.js';
import { initUI } from './ui.js';
import { applyEnvironment, applySun } from './environment.js';

const app = {};

const viewport = document.getElementById('viewport');

// ---- Renderer / scene --------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const perspCam = new THREE.PerspectiveCamera(55, 1, 0.1, 1200);
perspCam.position.set(18, 13, 18);

const orthoCam = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 400);
orthoCam.position.set(0, 90, 0);
orthoCam.up.set(0, 0, -1);
orthoCam.lookAt(0, 0, 0);

const controls = new OrbitControls(perspCam, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.target.set(0, 1, 0);

const orthoControls = new OrbitControls(orthoCam, renderer.domElement);
orthoControls.enableRotate = false;
orthoControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
orthoControls.enabled = false;

let planMode = false;
let orbitAllowed = true;

// ---- Lights / ground ---------------------------------------------------------

const hemiLight = new THREE.HemisphereLight(0xdfeaf2, 0x44503c, 0.6);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.left = -70;
dirLight.shadow.camera.right = 70;
dirLight.shadow.camera.top = 70;
dirLight.shadow.camera.bottom = -70;
dirLight.shadow.camera.far = 300;
dirLight.shadow.bias = -0.0004;
scene.add(dirLight);
scene.add(dirLight.target);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(500, 64).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x5d7c4c, roughness: 1 }),
);
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(60, 120, 0x222222, 0x222222);
grid.material.transparent = true;
grid.material.opacity = 0.14;
grid.position.y = 0.012;
scene.add(grid);

// ---- App context -------------------------------------------------------------

app.scene = scene;
app.renderer = renderer;
app.ground = ground;
app.dirLight = dirLight;
app.hemiLight = hemiLight;
app.activeCamera = () => (planMode ? orthoCam : perspCam);
app.setOrbitEnabled = (v) => {
  orbitAllowed = v;
  controls.enabled = v && !planMode;
  orthoControls.enabled = v && planMode;
};
app.setEnvironment = (key) => applyEnvironment(app, key);
app.setHour = (h) => applySun(app, h);
app.setGridVisible = (v) => { grid.visible = v; };

app.togglePlan = () => {
  planMode = !planMode;
  if (planMode) {
    const box = new THREE.Box3();
    const groups = S.pickableGroups();
    if (groups.length) {
      for (const g of groups) box.expandByObject(g);
    } else {
      box.set(new THREE.Vector3(-15, 0, -15), new THREE.Vector3(15, 5, 15));
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
    const halfH = Math.max(size.z / 2, (size.x / 2) / aspect, 6) * 1.3;
    orthoCam.left = -halfH * aspect;
    orthoCam.right = halfH * aspect;
    orthoCam.top = halfH;
    orthoCam.bottom = -halfH;
    orthoCam.zoom = 1;
    orthoCam.position.set(center.x, 90, center.z);
    orthoCam.up.set(0, 0, -1);
    orthoCam.lookAt(center.x, 0, center.z);
    orthoCam.updateProjectionMatrix();
    orthoControls.target.set(center.x, 0, center.z);
  }
  app.setOrbitEnabled(orbitAllowed);
  return planMode;
};

app.screenshot = () => {
  renderer.render(scene, app.activeCamera());
  const a = document.createElement('a');
  a.href = renderer.domElement.toDataURL('image/png');
  a.download = 'steelframe-design.png';
  a.click();
};

// ---- Boot --------------------------------------------------------------------

S.initState(app);
initEditor(app);
initUI(app);

function resize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  renderer.setSize(w, h);
  perspCam.aspect = w / Math.max(1, h);
  perspCam.updateProjectionMatrix();
  const aspect = w / Math.max(1, h);
  const halfH = orthoCam.top;
  orthoCam.left = -halfH * aspect;
  orthoCam.right = halfH * aspect;
  orthoCam.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

if (!S.loadSaved()) {
  // Starter scene so first launch isn't an empty field.
  S.registerModule({ ...structuredClone(starterContainer()), position: [0, 0, 0], rotY: 0 });
  S.registerProp({ type: 'person', position: [4.5, 0, 2.5], rotY: 0.6 });
  S.registerProp({ type: 'car', position: [-2, 0, 7], rotY: 0.35 });
  app.setEnvironment(S.state.env);
  app.setHour(S.state.hour);
}
app.ui.refresh();

function starterContainer() {
  return {
    type: 'container40',
    params: {},
    position: [0, 0, 0],
    rotY: 0,
    cladding: {
      left: 'corr:#4a708c', right: 'corr:#4a708c',
      frontEnd: 'corr:#4a708c', backEnd: 'corr:#4a708c',
      roof: 'corr:#3b5a70',
    },
    openings: { left: [], right: [], frontEnd: [], backEnd: [] },
  };
}

renderer.setAnimationLoop(() => {
  if (planMode) orthoControls.update();
  else controls.update();
  app.editor.tick();
  renderer.render(scene, app.activeCamera());
});
