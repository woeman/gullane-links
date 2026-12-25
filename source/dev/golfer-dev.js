// Golfer viewer: npx vite, then open /dev/golfer-dev.html. window.golferDev poses the figure for contact sheets.
import * as THREE from 'three';
import { createGolfer } from '../src/game/golfer.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc3d3de);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-5, 7, 4); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); sun.shadow.mapSize.set(1024, 1024);
scene.add(sun, new THREE.HemisphereLight(0xcfe2f2, 0x8a8456, 1.1));
const ground = new THREE.Mesh(new THREE.CircleGeometry(12, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x77854a }));
ground.receiveShadow = true; scene.add(ground);
const ball = new THREE.Vector3(0, 0.0214, 0);
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.0214, 16, 12), new THREE.MeshLambertMaterial({ color: 0xffffff }));
ballMesh.position.copy(ball); scene.add(ballMesh);
const golfer = createGolfer(scene);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);

// Ball flies towards -Z. Views are [camera position, look-at point].
const VIEWS = {
  game: [[0.3, 1.65, 6], [0.1, 0.95, 0]], front: [[4.6, 1.3, 0.1], [-0.4, 0.95, 0.1]], back: [[-5.4, 1.3, 0.1], [-0.4, 0.95, 0.1]],
  target: [[-0.1, 1.4, -5.2], [-0.45, 0.95, 0]], face: [[0.7, 1.45, -0.5], [-0.62, 1.42, 0]], top: [[-0.4, 6, 0.4], [-0.4, 0, 0]],
};
window.golferDev = {
  THREE, golfer, scene, camera, renderer, ball, ground,
  step(dt, n = 1) { for (let i = 0; i < n; i++) golfer.update(dt, null); },
  shot(view, w = 300, h = 380) {
    const [p, l] = Array.isArray(view) ? view : VIEWS[view];
    renderer.setSize(w, h); camera.aspect = w / h; camera.position.fromArray(p); camera.lookAt(...l); camera.updateProjectionMatrix();
    golfer.root.visible = true; renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', 0.92);
  },
};
golfer.setPlayer(0); golfer.place(ball, 0); window.golferDev.step(1 / 60); window.golferDev.shot('front', innerWidth, innerHeight);
window.golferDevReady = true;
