import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import "./style.css";

const STORAGE_KEY = "campo.environments.v1";
const libraryScreen = document.querySelector("#library-screen");
const worldScreen = document.querySelector("#world-screen");
const createForm = document.querySelector("#create-form");
const createButton = document.querySelector("#show-create");
const environmentList = document.querySelector("#environment-list");
const environmentLibrary = document.querySelector("#environment-library");
const rendererCanvas = document.querySelector("#world-canvas");
const lookHint = document.querySelector("#look-hint");
const heldKeys = new Set();
const movement = new THREE.Vector3();
const forward = new THREE.Vector3();
const side = new THREE.Vector3();

let renderer;
let scene;
let camera;
let controls;
let animationFrame;
let activeEnvironment;
let previousFrame = 0;

function readEnvironments() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved)
      ? saved.filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            typeof item.name === "string" &&
            [16, 24, 32].includes(item.size),
        )
      : [];
  } catch {
    return [];
  }
}

function saveEnvironments(environments) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(environments));
}

function renderLibrary() {
  const environments = readEnvironments();
  environmentList.replaceChildren();
  environmentLibrary.hidden = environments.length === 0;
  document.querySelector("#environment-count").textContent =
    environments.length === 1 ? "01 AMBIENTE" : `${String(environments.length).padStart(2, "0")} AMBIENTES`;

  for (const environment of environments) {
    const card = document.createElement("article");
    card.className = "environment-card";

    const preview = document.createElement("span");
    preview.className = "environment-preview";
    preview.setAttribute("aria-hidden", "true");
    preview.textContent = "⌁";

    const info = document.createElement("div");
    info.className = "environment-info";
    const name = document.createElement("strong");
    name.textContent = environment.name;
    const details = document.createElement("span");
    details.textContent = `${environment.size} × ${environment.size} m · AMBIENTE 3D`;
    info.append(name, details);

    const enter = document.createElement("button");
    enter.className = "environment-enter";
    enter.type = "button";
    enter.setAttribute("aria-label", `Entrar em ${environment.name}`);
    enter.textContent = "→";
    enter.addEventListener("click", () => enterEnvironment(environment));

    card.append(preview, info, enter);
    environmentList.append(card);
  }
}

function makeEnvironment(name, size) {
  return {
    id: crypto.randomUUID(),
    name,
    size,
    createdAt: new Date().toISOString(),
  };
}

function makeMaterial(color, roughness = 0.92) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

function addBox(parent, x, y, z, width, height, depth, material) {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material,
  );
  box.position.set(x, y, z);
  box.castShadow = true;
  box.receiveShadow = true;
  parent.add(box);
}

function createWorld(size) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#a8b99a");
  scene.fog = new THREE.Fog("#a8b99a", size * 0.75, size * 2.8);

  camera = new THREE.PerspectiveCamera(
    70,
    window.innerWidth / window.innerHeight,
    0.1,
    size * 4,
  );
  camera.position.set(0, 1.7, Math.min(size * 0.32, 7));
  controls = new PointerLockControls(camera, rendererCanvas);
  controls.pointerSpeed = 0.75;
  controls.addEventListener("lock", () => lookHint.classList.remove("visible"));
  controls.addEventListener("unlock", () => lookHint.classList.add("visible"));

  scene.add(new THREE.HemisphereLight("#e3e9d7", "#555746", 2.1));
  const sunlight = new THREE.DirectionalLight("#fff0cf", 3);
  sunlight.position.set(-7, 12, 8);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  scene.add(sunlight);

  const groundMaterial = makeMaterial("#8a9477");
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    groundMaterial,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(size, size, "#536349", "#737d65");
  grid.position.y = 0.012;
  grid.material.transparent = true;
  grid.material.opacity = 0.52;
  scene.add(grid);

  const stone = makeMaterial("#817e67");
  const lightStone = makeMaterial("#a49b7c");
  const darkStone = makeMaterial("#696952");
  const half = size / 2;
  const baseHeight = Math.max(1.7, size * 0.1);
  const width = Math.min(5.2, size * 0.24);

  addBox(scene, -half * 0.35, baseHeight / 2, -half * 0.25, width, baseHeight, width, stone);
  addBox(scene, -half * 0.35, baseHeight + 0.12, -half * 0.25, width + 0.3, 0.24, width + 0.3, lightStone);
  addBox(scene, half * 0.38, baseHeight * 0.34, -half * 0.04, width * 0.68, baseHeight * 0.68, width * 0.68, darkStone);
  addBox(scene, half * 0.03, baseHeight * 0.22, half * 0.38, width * 0.46, baseHeight * 0.44, width * 0.46, lightStone);

  const markerMaterial = makeMaterial("#707e55");
  const markerCount = Math.max(6, Math.floor(size / 2));
  for (let index = 0; index < markerCount; index += 1) {
    const angle = (index / markerCount) * Math.PI * 2;
    const radius = half * (0.72 + (index % 3) * 0.035);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    addBox(scene, x, 0.45, z, 0.3, 0.9, 0.3, markerMaterial);
  }
}

function updateCamera(delta) {
  if (!controls?.isLocked) return;

  const speed = heldKeys.has("shift") ? 11 : 5;
  const horizontal = Number(heldKeys.has("d")) - Number(heldKeys.has("a"));
  const depth = Number(heldKeys.has("s")) - Number(heldKeys.has("w"));
  const vertical = Number(heldKeys.has("e")) - Number(heldKeys.has("q"));

  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  side.crossVectors(forward, camera.up).normalize();
  movement.set(0, 0, 0);
  movement.addScaledVector(forward, -depth);
  movement.addScaledVector(side, horizontal);
  if (movement.lengthSq() > 0) {
    movement.normalize().multiplyScalar(speed * delta);
    controls.getObject().position.add(movement);
  }
  controls.getObject().position.y += vertical * speed * delta;

  const boundary = activeEnvironment.size / 2 - 0.55;
  controls.getObject().position.x = THREE.MathUtils.clamp(
    controls.getObject().position.x,
    -boundary,
    boundary,
  );
  controls.getObject().position.z = THREE.MathUtils.clamp(
    controls.getObject().position.z,
    -boundary,
    boundary,
  );
  controls.getObject().position.y = Math.max(
    0.25,
    controls.getObject().position.y,
  );
}

function animate(time) {
  animationFrame = requestAnimationFrame(animate);
  const delta = Math.min((time - previousFrame) / 1000, 0.05);
  previousFrame = time;
  updateCamera(delta);
  if (renderer && scene && camera) renderer.render(scene, camera);
}

function startRenderer() {
  if (renderer) return true;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: rendererCanvas,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setSize(window.innerWidth, window.innerHeight);
    return true;
  } catch (error) {
    console.error("Não foi possível iniciar o renderizador 3D.", error);
    document.querySelector("#webgl-message").hidden = false;
    return false;
  }
}

function enterEnvironment(environment) {
  activeEnvironment = environment;
  document.querySelector("#world-name").textContent = environment.name;
  libraryScreen.hidden = true;
  worldScreen.hidden = false;
  if (!startRenderer()) return;

  createWorld(environment.size);
  window.cancelAnimationFrame(animationFrame);
  previousFrame = 0;
  animationFrame = requestAnimationFrame(animate);
  lookHint.classList.add("visible");
}

function leaveEnvironment() {
  controls?.unlock();
  heldKeys.clear();
  worldScreen.hidden = true;
  libraryScreen.hidden = false;
  lookHint.classList.remove("visible");
}

createButton.addEventListener("click", () => {
  createButton.hidden = true;
  createForm.hidden = false;
  document.querySelector("#environment-name").focus();
});

document.querySelector("#cancel-create").addEventListener("click", () => {
  createForm.reset();
  createForm.hidden = true;
  createButton.hidden = false;
});

createForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(createForm);
  const name = String(formData.get("name")).trim();
  const size = Number(formData.get("size"));
  if (!name || ![16, 24, 32].includes(size)) return;

  const environment = makeEnvironment(name, size);
  saveEnvironments([environment, ...readEnvironments()]);
  renderLibrary();
  createForm.reset();
  createForm.hidden = true;
  createButton.hidden = false;
  enterEnvironment(environment);
});

document.querySelector("#leave-world").addEventListener("click", leaveEnvironment);
document.querySelector("#look-button").addEventListener("click", () => controls?.lock());
rendererCanvas.addEventListener("click", () => {
  if (worldScreen.hidden || !controls) return;
  if (!controls.isLocked) controls.lock();
});

window.addEventListener("keydown", (event) => {
  if (worldScreen.hidden) return;
  const key = event.key.toLowerCase();
  if (["w", "a", "s", "d", "q", "e", "shift"].includes(key)) {
    event.preventDefault();
    heldKeys.add(key);
  }
});

window.addEventListener("keyup", (event) => {
  heldKeys.delete(event.key.toLowerCase());
});

window.addEventListener("blur", () => heldKeys.clear());
window.addEventListener("resize", () => {
  if (!renderer) return;
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (camera) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
});

renderLibrary();
