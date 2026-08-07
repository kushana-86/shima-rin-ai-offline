const DEFAULT_MODEL_JSON = "/rinlive2d/rin.model3.json";
const PIXI_SCRIPT_URL = "/vendor/pixi.min.js?v=6.5.10";
const CUBISM_CORE_URL = "/vendor/live2dcubismcore.min.js?v=4";
const PIXI_LIVE2D_SCRIPT_URL = "/vendor/pixi-live2d-cubism4.min.js?v=0.4.0";
const THREE_SCRIPT_URL = "/vendor/three.min.js?v=0.124.0";
const THREE_ORBIT_CONTROLS_SCRIPT_URL = "/vendor/OrbitControls.js?v=0.124.0";
const THREE_INFLATE_SCRIPT_URL = "/vendor/inflate.min.js?v=0.124.0";
const THREE_GLTF_LOADER_SCRIPT_URL = "/vendor/GLTFLoader.js?v=0.124.0";
const ENABLE_PROCEDURAL_GLTF_RIG = false;

const DEFAULT_MODEL_CONFIG = Object.freeze({
  id: "rin-default",
  modelType: "live2d",
  modelJsonPath: DEFAULT_MODEL_JSON,
});

const live2dState = {
  ready: false,
  app: null,
  model: null,
  currentModel: DEFAULT_MODEL_CONFIG,
  motionGroups: [],
  isSpeaking: false,
  speechAnimationFrame: null,
  expressionTimer: null,
  effectTimer: null,
  effectLayer: null,
  idleStarted: false,
  resizeModel: null,
};

let live2dLoadPromise = null;
let threeLoadPromise = null;

const fbxState = {
  scene: null,
  camera: null,
  renderer: null,
  controls: null,
  loader: null,
  model: null,
  mixer: null,
  clips: [],
  activeAction: null,
  activeClipName: "",
  clock: null,
  baseY: 0,
  baseX: 0,
  baseZ: 0,
  baseRotY: 0,
  animationFrame: null,
  resize: null,
  autoSpin: 0,
  status: "idle",
  expression: "softSmile",
  rig: null,
  lookYaw: 0,
  lookPitch: 0,
  lookTargetYaw: 0,
  lookTargetPitch: 0,
  roamCenterX: 0,
  roamCenterZ: 0,
  roamTargetX: 0,
  roamTargetZ: 0,
  roamX: 0,
  roamZ: 0,
  roamYaw: 0,
  roamTargetYaw: 0,
  roamTimer: 0,
};

let viewportRelayoutFrame = null;

function scheduleViewportRelayout() {
  if (viewportRelayoutFrame != null) {
    return;
  }

  viewportRelayoutFrame = requestAnimationFrame(() => {
    viewportRelayoutFrame = null;
    live2dState.resizeModel?.();
    fbxState.resize?.();
  });
}

const EXPRESSION_PRESETS = {
  happy: { motions: ["Happy", "Smile", "Joy"], duration: 1800, effect: "spark", values: { ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamMouthForm: 1, ParamCheek: 0.35, ParamEyeLOpen: 0.88, ParamEyeROpen: 0.88 } },
  softSmile: { motions: ["Idle", "TapHead"], duration: 2000, effect: "warm", values: { ParamEyeLSmile: 0.4, ParamEyeRSmile: 0.4, ParamMouthForm: 0.45, ParamCheek: 0.18, ParamEyeLOpen: 0.84, ParamEyeROpen: 0.84 } },
  shy: { motions: ["Shy", "TapHead", "Idle"], duration: 1800, effect: "warm", values: { ParamBrowLY: -0.2, ParamBrowRY: -0.2, ParamMouthForm: 0.15, ParamCheek: 0.56, ParamEyeLOpen: 0.62, ParamEyeROpen: 0.62, ParamAngleY: 4 } },
  calm: { motions: ["Idle", "TapHead"], duration: 2200, effect: "calm", values: { ParamMouthForm: 0.08, ParamEyeLOpen: 0.76, ParamEyeROpen: 0.76, ParamBrowLY: 0.08, ParamBrowRY: 0.08 } },
  curious: { motions: ["TapHead", "Idle"], duration: 1800, effect: "spark", values: { ParamAngleX: 8, ParamEyeBallX: 0.25, ParamEyeLOpen: 0.92, ParamEyeROpen: 0.92, ParamMouthForm: 0.18, ParamBrowLForm: -0.18, ParamBrowRForm: 0.18 } },
  focus: { motions: ["Idle", "Talk"], duration: 1800, effect: "calm", values: { ParamBrowLForm: 0.28, ParamBrowRForm: -0.28, ParamMouthForm: -0.08, ParamEyeLOpen: 0.84, ParamEyeROpen: 0.84 } },
  confident: { motions: ["TapBody", "Idle"], duration: 1800, effect: "spark", values: { ParamAngleX: 4, ParamBrowLForm: -0.15, ParamBrowRForm: 0.15, ParamMouthForm: 0.35, ParamEyeLOpen: 0.9, ParamEyeROpen: 0.9, ParamCheek: 0.12 } },
  surprise: { motions: ["Surprise", "Oh", "Idle"], duration: 1400, effect: "spark", values: { ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamMouthForm: 0.42, ParamBrowLForm: 0.5, ParamBrowRForm: -0.5, ParamCheek: 0.2 } },
  angry: { motions: ["Angry", "Furious", "Worry"], duration: 1600, effect: "spark", values: { ParamBrowLForm: 1, ParamBrowRForm: -1, ParamMouthForm: -0.35, ParamEyeLOpen: 0.56, ParamEyeROpen: 0.56, ParamAngleX: 5 } },
  sad: { motions: ["Sad", "Worry", "Cry"], duration: 1900, effect: "calm", values: { ParamEyeLOpen: 0.42, ParamEyeROpen: 0.42, ParamMouthForm: -0.2, ParamCheek: 0.12, ParamBrowLY: -0.1, ParamBrowRY: -0.1, ParamAngleY: -3 } },
  sleepy: { motions: ["Idle"], duration: 2200, effect: "warm", values: { ParamEyeLOpen: 0.35, ParamEyeROpen: 0.35, ParamMouthForm: 0.05, ParamAngleY: -5, ParamCheek: 0.08 } },
  listening: { motions: ["TapHead", "Idle"], duration: 1500, effect: "calm", values: { ParamBrowLY: 0.1, ParamBrowRY: 0.1, ParamMouthForm: -0.04, ParamEyeLOpen: 0.82, ParamEyeROpen: 0.82, ParamAngleX: 3 } },
  tap: { motions: ["TapBody", "TapHead", "Idle"], duration: 1300, effect: "spark", values: { ParamAngleX: 6, ParamMouthForm: 0.28, ParamCheek: 0.16 } },
  talk: { motions: ["Talk", "Idle"], duration: 0, effect: "warm", values: { ParamEyeLOpen: 0.84, ParamEyeROpen: 0.84, ParamCheek: 0.15 } },
};

function normalizeModelConfig(modelConfig) {
  if (typeof modelConfig === "string") {
    return {
      modelType: "live2d",
      modelJsonPath: modelConfig,
    };
  }

  if (modelConfig && typeof modelConfig === "object") {
    if (modelConfig.modelType === "fbx" && modelConfig.modelPath) {
      return modelConfig;
    }

    if (modelConfig.modelJsonPath) {
      return {
        modelType: "live2d",
        ...modelConfig,
      };
    }
  }

  return DEFAULT_MODEL_CONFIG;
}

function getMotionGroups(model) {
  const groups = [];
  const manager = model?.internalModel?.motionManager;
  if (!manager) {
    return groups;
  }
  if (manager.groups) {
    groups.push(...Object.keys(manager.groups));
  }
  if (manager._motionGroups) {
    groups.push(...Object.keys(manager._motionGroups));
  }
  if (manager._groups) {
    groups.push(...Object.keys(manager._groups));
  }
  return Array.from(new Set(groups));
}

function playMotionGroup(groupName) {
  const model = live2dState.model;
  if (!model || !groupName) {
    return false;
  }

  try {
    if (typeof model.motion === "function") {
      model.motion(groupName);
      return true;
    }

    const manager = model.internalModel?.motionManager;
    if (manager?.startMotionGroup) {
      manager.startMotionGroup(groupName, 0, 3);
      return true;
    }
  } catch (error) {
    console.warn("Live2D motion failed:", error);
  }

  return false;
}

function playRandomMotion() {
  if (!live2dState.ready) {
    return;
  }

  if (live2dState.currentModel?.modelType === "fbx") {
    fbxState.autoSpin = 0.0015 + Math.random() * 0.004;
    return;
  }

  const groups = live2dState.motionGroups.length ? live2dState.motionGroups : ["Idle", "TapBody", "TapHead", "Happy", "Sad", "Angry", "Special"];
  const groupName = groups[Math.floor(Math.random() * groups.length)];
  playMotionGroup(groupName);
}

function setParameter(id, value) {
  const internal = live2dState.model?.internalModel;
  if (!internal || typeof internal.setParameterValueById !== "function") {
    return;
  }

  try {
    internal.setParameterValueById(id, value);
  } catch (_) {
    // Ignore missing parameters on this model.
  }
}

function applyParameterMap(values) {
  Object.entries(values || {}).forEach(([id, value]) => {
    setParameter(id, value);
  });
}

function resetExpression() {
  applyParameterMap({
    ParamAngleX: 0,
    ParamAngleY: 0,
    ParamEyeBallX: 0,
    ParamEyeBallY: 0,
    ParamBrowLY: 0,
    ParamBrowRY: 0,
    ParamBrowLForm: 0,
    ParamBrowRForm: 0,
    ParamMouthForm: 0.08,
    ParamCheek: 0,
    ParamMouthOpenY: 0,
    ParamEyeLSmile: 0,
    ParamEyeRSmile: 0,
    ParamEyeLOpen: 0.82,
    ParamEyeROpen: 0.82,
  });
}

function triggerEffect(type) {
  if (!live2dState.effectLayer) {
    return;
  }

  const layer = live2dState.effectLayer;
  layer.classList.remove("effect-calm", "effect-spark", "effect-warm");
  void layer.offsetWidth;
  layer.classList.add(type === "spark" ? "effect-spark" : type === "calm" ? "effect-calm" : "effect-warm");
  layer.classList.add("active");

  clearTimeout(live2dState.effectTimer);
  live2dState.effectTimer = setTimeout(() => {
    layer.classList.remove("active", "effect-calm", "effect-spark", "effect-warm");
  }, 1200);
}

function applyExpression(name) {
  if (!live2dState.ready) {
    return;
  }

  const preset = EXPRESSION_PRESETS[name] || EXPRESSION_PRESETS.softSmile;
  clearTimeout(live2dState.expressionTimer);
  if (live2dState.currentModel?.modelType === "fbx") {
    fbxState.expression = name in EXPRESSION_PRESETS ? name : "softSmile";
    if (preset.effect) {
      triggerEffect(preset.effect);
    }

    if (preset.duration) {
      live2dState.expressionTimer = setTimeout(() => {
        if (!live2dState.isSpeaking && live2dState.currentModel?.modelType === "fbx") {
          fbxState.expression = "softSmile";
        }
      }, preset.duration);
    }
    return;
  }

  resetExpression();

  if (preset.effect) {
    triggerEffect(preset.effect);
  }

  for (const motion of preset.motions || []) {
    if (playMotionGroup(motion)) {
      break;
    }
  }

  applyParameterMap(preset.values);

  if (preset.duration) {
    live2dState.expressionTimer = setTimeout(() => {
      if (!live2dState.isSpeaking) {
        applyExpression("softSmile");
      }
    }, preset.duration);
  }
}

function setModelStatus(statusKey) {
  if (!live2dState.ready) {
    return;
  }

  if (live2dState.currentModel?.modelType === "fbx") {
    fbxState.status = statusKey;
  }

  if (statusKey === "speaking") {
    live2dState.isSpeaking = true;
    applyExpression("talk");
    return;
  }

  live2dState.isSpeaking = false;

  if (statusKey === "listening") {
    applyExpression("listening");
    return;
  }

  if (statusKey === "thinking") {
    applyExpression("focus");
    return;
  }

  applyExpression("softSmile");
}

function moveHeadToPoint(pointX, pointY) {
  if (live2dState.currentModel?.modelType === "fbx" && fbxState.model) {
    fbxState.lookTargetYaw = pointX * 0.35;
    fbxState.lookTargetPitch = -pointY * 0.12;
    return;
  }

  if (!live2dState.ready || live2dState.isSpeaking) {
    return;
  }

  setParameter("ParamAngleX", pointX * 15);
  setParameter("ParamAngleY", pointY * 10);
  setParameter("ParamEyeBallX", pointX * 0.45);
  setParameter("ParamEyeBallY", pointY * 0.45);
}

function resetHeadLook() {
  if (live2dState.currentModel?.modelType === "fbx" && fbxState.model) {
    fbxState.lookTargetYaw = 0;
    fbxState.lookTargetPitch = 0;
    return;
  }

  setParameter("ParamAngleX", 0);
  setParameter("ParamAngleY", 0);
  setParameter("ParamEyeBallX", 0);
  setParameter("ParamEyeBallY", 0);
}

function setSpeechMouth(active) {
  if (!live2dState.ready) {
    return;
  }

  if (live2dState.currentModel?.modelType !== "live2d") {
    return;
  }

  if (active) {
    if (live2dState.speechAnimationFrame == null) {
      live2dState.speechAnimationFrame = requestAnimationFrame(runSpeechMouthAnimation);
    }
    return;
  }

  if (live2dState.speechAnimationFrame != null) {
    cancelAnimationFrame(live2dState.speechAnimationFrame);
    live2dState.speechAnimationFrame = null;
  }
  setParameter("ParamMouthOpenY", 0);
}

function runSpeechMouthAnimation() {
  if (!live2dState.ready || !live2dState.isSpeaking || live2dState.currentModel?.modelType !== "live2d") {
    return;
  }

  const now = performance.now();
  const amplitude = 0.28 + Math.abs(Math.sin(now * 0.01)) * 0.38;
  const form = 0.18 + Math.sin(now * 0.014) * 0.2;

  setParameter("ParamMouthOpenY", amplitude);
  setParameter("ParamMouthForm", form);
  setParameter("ParamCheek", Math.max(0.08, amplitude - 0.18));
  live2dState.speechAnimationFrame = requestAnimationFrame(runSpeechMouthAnimation);
}

function setTalking(active) {
  if (!live2dState.ready) {
    return;
  }

  live2dState.isSpeaking = Boolean(active);
  setSpeechMouth(active);

  if (!active) {
    applyExpression("softSmile");
    playRandomMotion();
  }
}

function reactToReply(reply) {
  const text = String(reply || "");
  if (/(太好了|开心|喜欢|真不错|没问题|当然)/.test(text)) {
    applyExpression("happy");
    return;
  }
  if (/(难过|不舒服|先慢一点|别急|抱抱|累)/.test(text)) {
    applyExpression("calm");
    return;
  }
  if (/(露营|装备|路线|保暖|注意事项)/.test(text)) {
    applyExpression("focus");
    return;
  }
  if (/(真的|惊讶|不可思议|诶)/.test(text)) {
    applyExpression("surprise");
    return;
  }
  playRandomMotion();
}

function bindLive2DInteractions(host) {
  host.addEventListener("click", () => applyExpression("tap"));
  host.addEventListener("pointerenter", () => playRandomMotion());
  host.addEventListener("pointermove", (event) => {
    const rect = host.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    moveHeadToPoint(x, y);
  });
  host.addEventListener("pointerleave", () => resetHeadLook());
}

function createIdleMicroMotion() {
  if (live2dState.idleStarted) {
    return;
  }

  live2dState.idleStarted = true;
  const startTime = performance.now();
  const step = () => {
    if (!live2dState.ready || live2dState.isSpeaking) {
      requestAnimationFrame(step);
      return;
    }

    const now = performance.now();
    const drift = Math.sin((now - startTime) * 0.0015);
    const side = Math.sin((now - startTime) * 0.0011);
    const blink = Math.abs(Math.sin((now - startTime) * 0.0031));

    setParameter("ParamAngleX", drift * 5);
    setParameter("ParamAngleY", side * 3);
    setParameter("ParamEyeBallX", drift * 0.16);
    setParameter("ParamEyeBallY", side * 0.12);
    setParameter("ParamEyeLOpen", 0.78 + blink * 0.08);
    setParameter("ParamEyeROpen", 0.78 + blink * 0.08);
    setParameter("ParamBreath", 0.5 + Math.sin((now - startTime) * 0.0013) * 0.14);
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

function showLive2DError(message) {
  const host = document.getElementById("live2dHost");
  if (!host) {
    return;
  }

  const existing = host.querySelector(".live2d-error-message");
  if (existing) {
    existing.textContent = message;
    return;
  }

  const errorOverlay = document.createElement("div");
  errorOverlay.className = "live2d-error-message";
  errorOverlay.textContent = message;
  host.appendChild(errorOverlay);
}

function clearLive2DError() {
  const host = document.getElementById("live2dHost");
  const existing = host?.querySelector(".live2d-error-message");
  existing?.remove();
}

function getScriptLoaderCache() {
  if (!window.__live2dScriptLoaders) {
    window.__live2dScriptLoaders = new Map();
  }
  return window.__live2dScriptLoaders;
}

function loadScript(src) {
  const cache = getScriptLoaderCache();
  if (cache.has(src)) {
    return cache.get(src);
  }

  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-live2d-src="${src}"]`);
    if (existing?.dataset.loaded === "true") {
      resolve(src);
      return;
    }

    const script = existing || document.createElement("script");
    if (!existing) {
      script.src = src;
      script.async = false;
      script.dataset.live2dSrc = src;
    }

    const handleLoad = () => {
      script.dataset.loaded = "true";
      resolve(src);
    };

    const handleError = () => {
      cache.delete(src);
      reject(new Error(src));
    };

    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });

    if (!existing) {
      document.head.appendChild(script);
    }
  });

  cache.set(src, promise);
  return promise;
}

async function loadScriptWithFallback(sources, errorMessage) {
  let lastError = null;
  for (const src of sources) {
    try {
      await loadScript(src);
      return src;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`${errorMessage}${lastError ? ` (${lastError.message})` : ""}`);
}

async function ensureLive2DScripts() {
  if (!live2dLoadPromise) {
    live2dLoadPromise = (async () => {
      await loadScript(PIXI_SCRIPT_URL);
      await loadScriptWithFallback(
        [CUBISM_CORE_URL, "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js"],
        "Could not load Cubism 4 Core. Put live2dcubismcore.min.js in public/vendor/."
      );
      await loadScript(PIXI_LIVE2D_SCRIPT_URL);

      if (!window.Live2DCubismCore) {
        throw new Error("Cubism 4 Core is still missing after script load.");
      }
      if (!window.PIXI?.live2d?.Live2DModel) {
        throw new Error("pixi-live2d-display did not expose PIXI.live2d.Live2DModel.");
      }
    })().catch((error) => {
      live2dLoadPromise = null;
      throw error;
    });
  }

  return live2dLoadPromise;
}

async function ensureThreeScripts() {
  if (!threeLoadPromise) {
    threeLoadPromise = (async () => {
      await loadScript(THREE_SCRIPT_URL);
      await loadScript(THREE_ORBIT_CONTROLS_SCRIPT_URL);
      await loadScript(THREE_INFLATE_SCRIPT_URL);
      await loadScript(THREE_GLTF_LOADER_SCRIPT_URL);

      if (!window.THREE?.GLTFLoader) {
        throw new Error("GLTFLoader is unavailable after script load.");
      }
    })().catch((error) => {
      threeLoadPromise = null;
      throw error;
    });
  }

  return threeLoadPromise;
}

function clearHostCanvases(host) {
  host.querySelectorAll("canvas").forEach((canvas) => canvas.remove());
}

function disposeMaterial(material) {
  if (!material) {
    return;
  }
  if (Array.isArray(material)) {
    material.forEach((entry) => disposeMaterial(entry));
    return;
  }
  if (material.map?.dispose) {
    material.map.dispose();
  }
  material.dispose?.();
}

function disposeThreeObject(root) {
  if (!root) {
    return;
  }

  root.traverse?.((node) => {
    node.geometry?.dispose?.();
    disposeMaterial(node.material);
  });
}

function stopFbxLoop() {
  if (fbxState.animationFrame != null) {
    cancelAnimationFrame(fbxState.animationFrame);
    fbxState.animationFrame = null;
  }
}

function destroyFbxModelOnly() {
  if (!fbxState.model || !fbxState.scene) {
    fbxState.rig = null;
    return;
  }

  fbxState.scene.remove(fbxState.model);
  disposeThreeObject(fbxState.model);
  fbxState.model = null;
  fbxState.mixer = null;
  fbxState.clips = [];
  fbxState.activeAction = null;
  fbxState.activeClipName = "";
  fbxState.rig = null;
  fbxState.baseX = 0;
  fbxState.baseY = 0;
  fbxState.baseZ = 0;
  fbxState.baseRotY = 0;
  fbxState.lookYaw = 0;
  fbxState.lookPitch = 0;
  fbxState.lookTargetYaw = 0;
  fbxState.lookTargetPitch = 0;
  fbxState.roamCenterX = 0;
  fbxState.roamCenterZ = 0;
  fbxState.roamTargetX = 0;
  fbxState.roamTargetZ = 0;
  fbxState.roamX = 0;
  fbxState.roamZ = 0;
  fbxState.roamYaw = 0;
  fbxState.roamTargetYaw = 0;
  fbxState.roamTimer = 0;
}

function destroyFbxRenderer() {
  stopFbxLoop();
  destroyFbxModelOnly();
  fbxState.controls?.dispose?.();
  fbxState.controls = null;
  fbxState.loader = null;
  fbxState.clock = null;
  fbxState.resize = null;
  fbxState.baseX = 0;
  fbxState.baseY = 0;
  fbxState.baseZ = 0;
  fbxState.baseRotY = 0;
  fbxState.autoSpin = 0;

  if (fbxState.renderer) {
    fbxState.renderer.domElement?.remove();
    fbxState.renderer.dispose?.();
  }

  fbxState.renderer = null;
  fbxState.scene = null;
  fbxState.camera = null;
}

function ensureFbxRuntime(host) {
  if (fbxState.renderer && fbxState.scene && fbxState.camera && fbxState.loader) {
    if (!host.contains(fbxState.renderer.domElement)) {
      clearHostCanvases(host);
      host.appendChild(fbxState.renderer.domElement);
    }
    return;
  }

  const THREE = window.THREE;
  if (!THREE?.GLTFLoader) {
    throw new Error("Three.js GLB runtime is not ready.");
  }

  clearHostCanvases(host);

  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  if (THREE.ColorManagement) {
    THREE.ColorManagement.enabled = true;
  }
  if (THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  renderer.physicallyCorrectLights = true;
  if (THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
  }
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0f0f0);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  camera.position.set(0, 1.2, 4.5);
  
  console.log("[GLB] Camera initial position:", camera.position);

  // Ambient light (soft base light)
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  // Hemisphere light (sky + ground)
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8888aa, 0.5);
  scene.add(hemiLight);

  // Key light (main directional light)
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
  keyLight.position.set(1.2, 2.6, 2.2);
  keyLight.castShadow = true;
  scene.add(keyLight);

  // Fill light (secondary direction)
  const fillLight = new THREE.DirectionalLight(0x8fc0ff, 0.5);
  fillLight.position.set(-2.4, 0.7, -1.8);
  scene.add(fillLight);

  // Back light (rim light)
  const backLight = new THREE.DirectionalLight(0xffffff, 0.3);
  backLight.position.set(0, 1, -3);
  scene.add(backLight);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 1.8;
  controls.maxDistance = 5.5;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 1.72;
  controls.target.set(0, 1, 0);
  controls.update();

  const resize = () => {
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  host.appendChild(renderer.domElement);
  resize();

  fbxState.scene = scene;
  fbxState.camera = camera;
  fbxState.renderer = renderer;
  fbxState.controls = controls;
  fbxState.loader = new THREE.GLTFLoader();
  fbxState.clock = new THREE.Clock();
  fbxState.resize = resize;
}

function fitFbxModel(object) {
  const THREE = window.THREE;
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z, 1);
  
  // 如果模型太小（可能单位是mm），大幅放大
  let scale = 2.35 / maxDimension;
  if (maxDimension < 0.1) {
    // 模型极小，可能是毫米单位，放大100倍
    scale *= 100;
    console.log("[GLB] Model appears to be in mm units, applying 100x magnification");
  }

  object.scale.setScalar(scale);
  object.position.sub(center.multiplyScalar(scale));

  const adjustedBox = new THREE.Box3().setFromObject(object);
  object.position.y += -adjustedBox.min.y - 0.04;
  
  // 调试信息
  console.log("[GLB] Model size:", size, "maxDimension:", maxDimension, "scale:", scale);
  console.log("[GLB] Model position:", object.position, "Model scale:", object.scale);
}

function inspectGltfScene(root) {
  let meshCount = 0;
  let boneCount = 0;
  let skinnedMeshCount = 0;

  root?.traverse?.((node) => {
    if (node.isMesh) {
      meshCount += 1;
    }
    if (node.isSkinnedMesh) {
      skinnedMeshCount += 1;
    }
    if (node.isBone) {
      boneCount += 1;
    }
  });

  return { meshCount, boneCount, skinnedMeshCount };
}

function validateGltfPayload(gltf, modelPath) {
  const scene = gltf?.scene;
  const stats = inspectGltfScene(scene);
  const clipCount = Array.isArray(gltf?.animations) ? gltf.animations.length : 0;

  console.info("[GLB] payload stats:", {
    modelPath,
    meshCount: stats.meshCount,
    skinnedMeshCount: stats.skinnedMeshCount,
    boneCount: stats.boneCount,
    clipCount,
  });

  if (!scene || (stats.meshCount === 0 && stats.boneCount === 0 && clipCount === 0)) {
    throw new Error("GLB 文件里没有导出网格、骨架或动画。请在 Blender 导出时确认选中了模型和骨架，而不是只导出了空场景。");
  }

  if (stats.meshCount === 0) {
    throw new Error("GLB 文件里没有网格。请确认导出时选中了角色网格对象。");
  }

  if (stats.skinnedMeshCount === 0 && stats.boneCount > 0) {
    console.warn("[GLB] Model has bones but no skinned mesh. Skin export/binding may be missing.");
  }

  return stats;
}

function frameFbxCamera(object) {
  if (!object || !fbxState.camera || !fbxState.controls) {
    return;
  }

  const THREE = window.THREE;
  object.updateWorldMatrix(true, true);

  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) {
    return;
  }

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.8);
  const camera = fbxState.camera;
  const controls = fbxState.controls;
  const fovRadians = THREE.MathUtils.degToRad(camera.fov);
  const fitDistance = radius / Math.max(Math.tan(fovRadians * 0.5), 0.12);
  const distance = THREE.MathUtils.clamp(fitDistance * 1.1, 2.1, 7.5);
  const targetY = center.y + size.y * 0.12;

  controls.target.set(center.x, targetY, center.z);
  camera.position.set(center.x, targetY + radius * 0.06, center.z + distance);
  camera.near = Math.max(distance / 100, 0.01);
  camera.far = Math.max(distance * 8, 60);
  camera.updateProjectionMatrix();

  controls.minDistance = Math.max(distance * 0.45, 1.2);
  controls.maxDistance = Math.max(distance * 1.8, controls.minDistance + 0.5);
  controls.update();

  console.log("[GLB] Camera framed position:", camera.position, "target:", controls.target, "distance:", distance);
}

function applyGlbMaterialSettings(material) {
  if (!material) {
    return;
  }

  const THREE = window.THREE;
  const alphaMode = material.userData?.gltfExtensions?.KHR_materials_unlit ? "OPAQUE" : (material.userData?.alphaMode || material.alphaMode || "OPAQUE");
  const isBlend = alphaMode === "BLEND" || material.transparent === true;
  const isMask = alphaMode === "MASK" || Number(material.alphaTest) > 0;

  material.side = material.side ?? THREE.FrontSide;
  material.transparent = isBlend;
  material.alphaTest = isMask ? Math.max(material.alphaTest || 0, 0.5) : 0;
  material.depthWrite = !isBlend;
  material.needsUpdate = true;

  if (material.map) {
    material.map.flipY = false;
    if (THREE.SRGBColorSpace) {
      material.map.colorSpace = THREE.SRGBColorSpace;
    } else if ("encoding" in material.map && THREE.sRGBEncoding) {
      material.map.encoding = THREE.sRGBEncoding;
    }
    material.map.needsUpdate = true;
  }

  if (material.emissiveMap) {
    if (THREE.SRGBColorSpace) {
      material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    } else if ("encoding" in material.emissiveMap && THREE.sRGBEncoding) {
      material.emissiveMap.encoding = THREE.sRGBEncoding;
    }
    material.emissiveMap.needsUpdate = true;
  }
}

function applyInitialFbxPose() {
  if (!fbxState.rig) {
    return;
  }

  const profile = getFbxPoseProfile();
  const tmpQuat = fbxState.rig._tmpQuatA || new window.THREE.Quaternion();
  const snapBoneToTarget = (armRig) => {
    if (!armRig?.upper) {
      return;
    }

    const pose = getBlendedArmPose(armRig, profile.poseWeights);
    if (pose.upper) {
      armRig.upper.quaternion.copy(pose.upper);
      armRig.upper.updateMatrix();
      armRig.upper.updateMatrixWorld(true);
    }

    if (armRig.shoulder && pose.shoulder) {
      armRig.shoulder.quaternion.copy(pose.shoulder);
      armRig.shoulder.updateMatrix();
      armRig.shoulder.updateMatrixWorld(true);
    }

    if (armRig.lower && pose.lower) {
      armRig.lower.quaternion.copy(pose.lower);
      armRig.lower.updateMatrix();
      armRig.lower.updateMatrixWorld(true);
    }

    const ikTargets = getBlendedArmIkTargets(armRig, profile.poseWeights);
    if (ikTargets?.hand && ikTargets?.hint) {
      const solved = solveTwoBoneArmIk(armRig, ikTargets.hand, ikTargets.hint);
      if (solved?.upper) {
        armRig.upper.quaternion.copy(solved.upper);
        armRig.upper.updateMatrix();
        armRig.upper.updateMatrixWorld(true);
      }
      if (armRig.lower && solved?.lower) {
        armRig.lower.quaternion.copy(solved.lower);
        armRig.lower.updateMatrix();
        armRig.lower.updateMatrixWorld(true);
      }
    }
  };

  snapBoneToTarget(fbxState.rig.left);
  snapBoneToTarget(fbxState.rig.right);
  animateArmRig(fbxState.rig.left, profile, 0, tmpQuat);
  animateArmRig(fbxState.rig.right, profile, 0, tmpQuat);
}

function getAllFbxBones(root) {
  const bones = [];
  root?.traverse?.((node) => {
    if (node.isBone) {
      bones.push(node);
    }
  });
  return bones;
}

function getPrimaryBoneChild(bone) {
  if (!bone?.children?.length) {
    return null;
  }
  return bone.children.find((child) => child.isBone) || null;
}

function normalizeBoneName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function scoreArmBoneByName(bone, sidePattern) {
  const name = normalizeBoneName(bone?.name);
  if (!name || !sidePattern.test(name)) {
    return -1;
  }

  let score = 0;
  if (/upperarm|upper arm|upper_arm/.test(name)) score += 20;
  if (/shoulder|clavicle/.test(name)) score += 10;
  if (/\barm\b/.test(name)) score += 8;
  if (/forearm|lowerarm|lower arm|lower_arm|twist/.test(name)) score -= 10;
  if (/hand|wrist|finger|thumb|index|middle|ring|pinky|proximal|distal|metacarpal/.test(name)) score -= 30;
  if (getPrimaryBoneChild(bone)) score += 2;
  return score;
}

function findSideArmBone(bones, sideSign, excludeBoneUuid = "") {
  const exactUpperArmNames = sideSign < 0
    ? ["upper_arm.L", "upperarm.L", "UpperArm.L", "upper_arm_l", "upperarm_l"]
    : ["upper_arm.R", "upperarm.R", "UpperArm.R", "upper_arm_r", "upperarm_r"];
  const exactShoulderNames = sideSign < 0
    ? ["shoulder.L", "clavicle.L", "shoulder_l", "clavicle_l"]
    : ["shoulder.R", "clavicle.R", "shoulder_r", "clavicle_r"];

  for (const exactName of [...exactUpperArmNames, ...exactShoulderNames]) {
    const directMatch = bones.find((bone) => {
      if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
        return false;
      }
      return String(bone?.name || "") === exactName;
    });
    if (directMatch) {
      return directMatch;
    }
  }

  const sidePattern = sideSign < 0
    ? /(^| )left( |$)|(^| )l( |$)|_l\b|\.l\b| l_/i
    : /(^| )right( |$)|(^| )r( |$)|_r\b|\.r\b| r_/i;
  const rawSidePattern = sideSign < 0
    ? /(^|[._ -])(left|l)([._ -]|$)|\.l$|_l$/i
    : /(^|[._ -])(right|r)([._ -]|$)|\.r$|_r$/i;
  const exactArmPattern = /(^|[._ -])upper[ _.-]?arm([._ -]|$)/i;
  const exactShoulderPattern = /(^|[._ -])(shoulder|clavicle)([._ -]|$)/i;

  for (const preferredPattern of [exactArmPattern, exactShoulderPattern]) {
    const exactMatch = bones.find((bone) => {
      if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
        return false;
      }
      const rawName = String(bone?.name || "");
      return preferredPattern.test(rawName) && rawSidePattern.test(rawName);
    });
    if (exactMatch) {
      return exactMatch;
    }
  }

  const preferredPatterns = [
    /upperarm|upper arm|upper_arm/i,
    /shoulder|clavicle/i,
  ];

  for (const preferredPattern of preferredPatterns) {
    let bestPreferred = null;
    let bestPreferredScore = -Infinity;
    for (const bone of bones) {
      if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
        continue;
      }
      const name = normalizeBoneName(bone?.name);
      if (!name || !sidePattern.test(name) || !preferredPattern.test(name)) {
        continue;
      }
      const score = scoreArmBoneByName(bone, sidePattern);
      if (score > bestPreferredScore) {
        bestPreferred = bone;
        bestPreferredScore = score;
      }
    }
    if (bestPreferred) {
      return bestPreferred;
    }
  }

  let bestByName = null;
  let bestNameScore = -1;
  for (const bone of bones) {
    if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
      continue;
    }
    const score = scoreArmBoneByName(bone, sidePattern);
    if (score > bestNameScore) {
      bestByName = bone;
      bestNameScore = score;
    }
  }
  if (bestByName) {
    return bestByName;
  }

  const THREE = window.THREE;
  const pos = new THREE.Vector3();
  const childPos = new THREE.Vector3();
  const dir = new THREE.Vector3();

  let bestByDirection = null;
  let bestDirectionScore = -Infinity;
  for (const bone of bones) {
    if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
      continue;
    }
    const child = getPrimaryBoneChild(bone);
    if (!child) {
      continue;
    }

    bone.getWorldPosition(pos);
    child.getWorldPosition(childPos);
    dir.copy(childPos).sub(pos).normalize();

    const lateral = sideSign * dir.x;
    if (lateral <= 0.15) {
      continue;
    }

    const score = lateral * 4
      + (1 - Math.abs(dir.y)) * 1.4
      + Math.abs(pos.x) * 1.2
      + pos.y * 0.15
      - Math.abs(dir.z) * 0.5;

    if (score > bestDirectionScore) {
      bestDirectionScore = score;
      bestByDirection = bone;
    }
  }
  if (bestByDirection) {
    return bestByDirection;
  }

  let best = null;
  let bestScore = -Infinity;
  for (const bone of bones) {
    if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
      continue;
    }
    if (!getPrimaryBoneChild(bone)) {
      continue;
    }
    bone.getWorldPosition(pos);
    if (Math.sign(pos.x || sideSign) !== sideSign) {
      continue;
    }
    const score = Math.abs(pos.x) * 2 + pos.y * 0.4 - Math.abs(pos.z) * 0.2;
    if (score > bestScore) {
      best = bone;
      bestScore = score;
    }
  }
  return best;
}

function findCenterBoneByNameOrHeight(bones, regex) {
  let match = bones.find((bone) => regex.test(normalizeBoneName(bone.name)));
  if (match) {
    return match;
  }

  const THREE = window.THREE;
  const pos = new THREE.Vector3();
  let best = null;
  let bestScore = -Infinity;
  for (const bone of bones) {
    bone.getWorldPosition(pos);
    const score = pos.y - Math.abs(pos.x) * 0.8 - Math.abs(pos.z) * 0.2;
    if (score > bestScore) {
      best = bone;
      bestScore = score;
    }
  }
  return best;
}

function findBodyBone(bones, aliases, fallbackRegex = null) {
  const aliasMatch = findBoneByNormalizedAliases(bones, aliases || []);
  if (aliasMatch) {
    return aliasMatch;
  }
  if (fallbackRegex) {
    return bones.find((bone) => fallbackRegex.test(normalizeBoneName(bone?.name))) || null;
  }
  return null;
}

function solveBoneTargetQuaternion(bone, targetWorldDir) {
  const THREE = window.THREE;
  const child = getPrimaryBoneChild(bone);
  if (!bone || !child || !targetWorldDir) {
    return bone?.quaternion?.clone?.() || new THREE.Quaternion();
  }

  const bonePos = new THREE.Vector3();
  const childPos = new THREE.Vector3();
  bone.getWorldPosition(bonePos);
  child.getWorldPosition(childPos);

  const restDirWorld = childPos.sub(bonePos).normalize();
  if (restDirWorld.lengthSq() < 1e-8) {
    return bone.quaternion.clone();
  }

  const parentWorldQuat = new THREE.Quaternion();
  bone.parent?.getWorldQuaternion?.(parentWorldQuat);
  const parentInv = parentWorldQuat.clone().invert();

  const restDirParent = restDirWorld.clone().applyQuaternion(parentInv).normalize();
  const targetDirParent = targetWorldDir.clone().normalize().applyQuaternion(parentInv).normalize();

  const delta = new THREE.Quaternion().setFromUnitVectors(restDirParent, targetDirParent);
  return delta.multiply(bone.quaternion.clone());
}

function findBoneByNormalizedAliases(bones, aliases, excludeBoneUuid = "") {
  const aliasSet = new Set((aliases || []).map((item) => normalizeBoneName(item)));
  if (!aliasSet.size) {
    return null;
  }

  for (const bone of bones) {
    if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
      continue;
    }
    const normalized = normalizeBoneName(bone?.name);
    if (aliasSet.has(normalized)) {
      return bone;
    }
  }

  for (const bone of bones) {
    if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
      continue;
    }
    const normalized = normalizeBoneName(bone?.name);
    if ([...aliasSet].some((alias) => normalized.startsWith(alias))) {
      return bone;
    }
  }

  return null;
}

function findBoneByRawPatterns(bones, patterns, excludeBoneUuid = "") {
  for (const pattern of patterns || []) {
    const match = bones.find((bone) => {
      if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
        return false;
      }
      return pattern.test(String(bone?.name || ""));
    });
    if (match) {
      return match;
    }
  }
  return null;
}

function findPreferredArmBoneByName(bones, sideSign, excludeBoneUuid = "") {
  const sideSuffixPattern = sideSign < 0
    ? /(?:^|[ _.-])l(?:$|[ _.-])|(?:left)$|[._-]l$|l$/i
    : /(?:^|[ _.-])r(?:$|[ _.-])|(?:right)$|[._-]r$|r$/i;
  const bannedPattern = /finger|thumb|index|middle|ring|pinky|proximal|intermediate|distal|metacarpal|hand|wrist/i;
  const primaryPatterns = [
    /upper[ _.-]?arm|upperarm/i,
    /shoulder|clavicle/i,
  ];

  for (const primaryPattern of primaryPatterns) {
    const match = bones.find((bone) => {
      if (excludeBoneUuid && bone.uuid === excludeBoneUuid) {
        return false;
      }
      const rawName = String(bone?.name || "");
      return primaryPattern.test(rawName) && sideSuffixPattern.test(rawName) && !bannedPattern.test(rawName);
    });
    if (match) {
      return match;
    }
  }

  return null;
}

function createOffsetQuaternion(restQuaternion, eulerLike) {
  const THREE = window.THREE;
  const offsetEuler = new THREE.Euler(
    eulerLike?.x || 0,
    eulerLike?.y || 0,
    eulerLike?.z || 0,
    "XYZ"
  );
  const offsetQuat = new THREE.Quaternion().setFromEuler(offsetEuler);
  return restQuaternion.clone().multiply(offsetQuat);
}

function blendQuaternionList(quaternions, weights, fallbackQuaternion) {
  const active = [];
  let total = 0;

  for (const [key, quat] of Object.entries(quaternions || {})) {
    const weight = Number(weights?.[key] || 0);
    if (!quat || weight <= 0) {
      continue;
    }
    active.push({ quat, weight });
    total += weight;
  }

  if (!active.length) {
    return fallbackQuaternion?.clone?.() || new window.THREE.Quaternion();
  }

  const normalized = active.map((entry) => ({
    quat: entry.quat,
    weight: entry.weight / Math.max(total, 1e-5),
  }));

  let result = normalized[0].quat.clone();
  let accumulated = normalized[0].weight;
  for (let index = 1; index < normalized.length; index += 1) {
    const entry = normalized[index];
    const ratio = entry.weight / Math.max(accumulated + entry.weight, 1e-5);
    result.slerp(entry.quat, ratio);
    accumulated += entry.weight;
  }

  return result;
}

function blendVectorList(vectors, weights, fallbackVector) {
  const result = fallbackVector?.clone?.() || new window.THREE.Vector3();
  let total = 0;

  if (!vectors) {
    return result;
  }

  result.set(0, 0, 0);
  for (const [key, value] of Object.entries(vectors)) {
    const weight = Number(weights?.[key] || 0);
    if (!value || weight <= 0) {
      continue;
    }
    result.addScaledVector(value, weight);
    total += weight;
  }

  if (total <= 1e-5) {
    return fallbackVector?.clone?.() || new window.THREE.Vector3();
  }

  return result.multiplyScalar(1 / total);
}

function getBlendedArmPose(armRig, poseWeights) {
  if (!armRig?.poses) {
    return {
      shoulder: armRig?.shoulderRest?.clone?.() || null,
      upper: armRig?.upperRest?.clone?.() || null,
      lower: armRig?.lowerRest?.clone?.() || null,
    };
  }

  const poseNames = Object.keys(armRig.poses);
  const shoulderTargets = {};
  const upperTargets = {};
  const lowerTargets = {};
  poseNames.forEach((poseName) => {
    const pose = armRig.poses[poseName];
    if (pose?.shoulder) shoulderTargets[poseName] = pose.shoulder;
    if (pose?.upper) upperTargets[poseName] = pose.upper;
    if (pose?.lower) lowerTargets[poseName] = pose.lower;
  });

  return {
    shoulder: blendQuaternionList(shoulderTargets, poseWeights, armRig.shoulderRest),
    upper: blendQuaternionList(upperTargets, poseWeights, armRig.upperRest),
    lower: blendQuaternionList(lowerTargets, poseWeights, armRig.lowerRest),
  };
}

function getBlendedArmIkTargets(armRig, poseWeights) {
  if (!armRig?.ikTargets) {
    return null;
  }

  const handVectors = {};
  const hintVectors = {};
  for (const [poseName, pose] of Object.entries(armRig.ikTargets)) {
    if (pose?.hand) handVectors[poseName] = pose.hand;
    if (pose?.hint) hintVectors[poseName] = pose.hint;
  }

  return {
    hand: blendVectorList(handVectors, poseWeights, armRig.ikTargets.idle?.hand),
    hint: blendVectorList(hintVectors, poseWeights, armRig.ikTargets.idle?.hint),
  };
}

function constrainArmIkOffsets(armRig, handOffsetLocal, hintOffsetLocal) {
  const THREE = window.THREE;
  const hand = handOffsetLocal?.clone?.() || new THREE.Vector3();
  const hint = hintOffsetLocal?.clone?.() || new THREE.Vector3();
  const side = armRig?.sideSign || 1;

  hand.x = side * THREE.MathUtils.clamp(Math.abs(hand.x), 0.16, 0.58);
  hand.y = THREE.MathUtils.clamp(hand.y, -0.56, -0.04);
  hand.z = THREE.MathUtils.clamp(hand.z, -0.12, 0.34);

  hint.x = side * THREE.MathUtils.clamp(Math.abs(hint.x), 0.12, 0.42);
  hint.y = THREE.MathUtils.clamp(hint.y, -0.18, 0.22);
  hint.z = side > 0
    ? THREE.MathUtils.clamp(hint.z, -0.34, -0.04)
    : THREE.MathUtils.clamp(hint.z, 0.04, 0.34);

  return { hand, hint };
}

function solveTwoBoneArmIk(armRig, targetOffsetLocal, hintOffsetLocal) {
  if (!armRig?.upper || !armRig?.lower || !armRig?.hand || !fbxState.model) {
    return null;
  }

  const THREE = window.THREE;
  const constrained = constrainArmIkOffsets(armRig, targetOffsetLocal, hintOffsetLocal);
  const rootPos = new THREE.Vector3();
  const midPos = new THREE.Vector3();
  const tipPos = new THREE.Vector3();
  armRig.upper.getWorldPosition(rootPos);
  armRig.lower.getWorldPosition(midPos);
  armRig.hand.getWorldPosition(tipPos);

  const modelQuat = new THREE.Quaternion();
  const modelScale = new THREE.Vector3();
  fbxState.model.getWorldQuaternion(modelQuat);
  fbxState.model.getWorldScale(modelScale);
  const scale = modelScale.x || 1;

  const targetWorld = rootPos.clone().add(constrained.hand.clone().multiplyScalar(scale).applyQuaternion(modelQuat));
  const hintWorld = rootPos.clone().add(constrained.hint.clone().multiplyScalar(scale).applyQuaternion(modelQuat));

  const upperLength = rootPos.distanceTo(midPos);
  const lowerLength = midPos.distanceTo(tipPos);
  const reachMin = Math.max(Math.abs(upperLength - lowerLength) + 1e-4, 1e-4);
  const reachMax = Math.max(upperLength + lowerLength - 1e-4, reachMin + 1e-4);

  const rootToTarget = targetWorld.clone().sub(rootPos);
  const distance = THREE.MathUtils.clamp(rootToTarget.length(), reachMin, reachMax);
  const direction = rootToTarget.normalize();

  const hintDirection = hintWorld.clone().sub(rootPos).normalize();
  let planeNormal = new THREE.Vector3().crossVectors(direction, hintDirection).normalize();
  if (planeNormal.lengthSq() < 1e-6) {
    planeNormal = new THREE.Vector3().crossVectors(
      midPos.clone().sub(rootPos).normalize(),
      tipPos.clone().sub(midPos).normalize()
    ).normalize();
  }
  if (planeNormal.lengthSq() < 1e-6) {
    planeNormal.set(0, 0, armRig.sideSign > 0 ? 1 : -1);
  }

  let bendDirection = new THREE.Vector3().crossVectors(planeNormal, direction).normalize();
  if (bendDirection.dot(hintDirection) < 0) {
    bendDirection.multiplyScalar(-1);
  }

  const elbowDistance = (distance * distance + upperLength * upperLength - lowerLength * lowerLength) / (2 * distance);
  const elbowHeight = Math.sqrt(Math.max(upperLength * upperLength - elbowDistance * elbowDistance, 0));
  const elbowWorld = rootPos.clone()
    .add(direction.clone().multiplyScalar(elbowDistance))
    .add(bendDirection.multiplyScalar(elbowHeight));

  const upperTarget = solveBoneTargetQuaternion(armRig.upper, elbowWorld.clone().sub(rootPos).normalize());
  const lowerTarget = solveBoneTargetQuaternion(armRig.lower, targetWorld.clone().sub(elbowWorld).normalize());

  return {
    upper: upperTarget,
    lower: lowerTarget,
    targetWorld,
    elbowWorld,
  };
}

function getBoneDescendants(rootBone, maxDepth = 3) {
  const result = [];
  if (!rootBone || maxDepth < 1) {
    return result;
  }

  const queue = [{ bone: rootBone, depth: 0 }];
  while (queue.length) {
    const current = queue.shift();
    if (!current || current.depth >= maxDepth) {
      continue;
    }
    for (const child of current.bone.children || []) {
      if (!child?.isBone) {
        continue;
      }
      const next = { bone: child, depth: current.depth + 1 };
      result.push(next);
      queue.push(next);
    }
  }

  return result;
}

function getBoneChainDepth(descendantBone, ancestorBone, maxDepth = 4) {
  let depth = 0;
  let cursor = descendantBone;
  while (cursor?.parent && depth <= maxDepth) {
    if (cursor.parent === ancestorBone) {
      return depth + 1;
    }
    cursor = cursor.parent;
    depth += 1;
  }
  return -1;
}

function findHandDescendant(lowerBone, sideSign) {
  const descendants = getBoneDescendants(lowerBone, 3);
  for (const { bone } of descendants) {
    const normalized = normalizeBoneName(bone?.name);
    if (!/hand|wrist/.test(normalized)) {
      continue;
    }
    const position = new window.THREE.Vector3();
    bone.getWorldPosition(position);
    if (Math.sign(position.x || sideSign) !== sideSign) {
      continue;
    }
    return bone;
  }
  return null;
}

function findValidatedLowerArmBone(upperBone, sideSign) {
  if (!upperBone) {
    return { lowerBone: null, confidence: -Infinity, chainDepth: -1, handBone: null };
  }

  const descendants = getBoneDescendants(upperBone, 3);
  const upperPos = new window.THREE.Vector3();
  upperBone.getWorldPosition(upperPos);
  let best = { lowerBone: null, confidence: -Infinity, chainDepth: -1, handBone: null };

  for (const { bone, depth } of descendants) {
    const normalized = normalizeBoneName(bone?.name);
    if (/finger|thumb|index|middle|ring|pinky|hand|wrist|metacarpal/.test(normalized)) {
      continue;
    }

    const pos = new window.THREE.Vector3();
    bone.getWorldPosition(pos);
    let score = 0;

    if (/forearm|lowerarm|lower arm|lower_arm|elbow/.test(normalized)) score += 7;
    if (/twist/.test(normalized)) score -= 3;
    if (/\barm\b/.test(normalized)) score += 2;
    if (Math.sign(pos.x || sideSign) === sideSign) score += 1;
    if (Math.abs(pos.x) >= Math.abs(upperPos.x) - 0.04) score += 1;
    if (pos.y <= upperPos.y + 0.18) score += 1;
    score -= Math.max(0, depth - 1) * 0.5;

    const handBone = findHandDescendant(bone, sideSign);
    if (handBone) {
      score += 2;
    }

    if (score > best.confidence) {
      best = {
        lowerBone: bone,
        confidence: score,
        chainDepth: depth,
        handBone,
      };
    }
  }

  return best;
}

function validateArmChain(upperBone, lowerBone, sideSign) {
  const upperName = normalizeBoneName(upperBone?.name);
  const lowerName = normalizeBoneName(lowerBone?.name);
  const result = {
    valid: false,
    confidence: 0,
    chainDepth: -1,
    handBone: null,
    reasons: [],
  };

  if (!upperBone) {
    result.reasons.push("missing upper bone");
    return result;
  }

  if (/hand|wrist|finger|thumb|index|middle|ring|pinky/.test(upperName)) {
    result.reasons.push("upper bone looks like hand/finger");
    result.confidence -= 8;
    return result;
  }

  if (/upperarm|upper arm|upper_arm/.test(upperName)) result.confidence += 6;
  if (/shoulder|clavicle/.test(upperName)) result.confidence += 2;
  if (/\barm\b/.test(upperName)) result.confidence += 2;

  if (!lowerBone) {
    result.reasons.push("missing lower bone");
    result.confidence -= 6;
    return result;
  }

  result.chainDepth = getBoneChainDepth(lowerBone, upperBone, 4);
  if (result.chainDepth === -1) {
    result.reasons.push("lower bone is not a descendant of upper bone");
    result.confidence -= 8;
    return result;
  }

  if (result.chainDepth <= 2) {
    result.confidence += 4;
  } else {
    result.reasons.push(`deep chain depth ${result.chainDepth}`);
    result.confidence += 1;
  }

  if (/forearm|lowerarm|lower arm|lower_arm|elbow/.test(lowerName)) result.confidence += 6;
  if (/twist/.test(lowerName)) {
    result.reasons.push("lower bone looks like twist/helper");
    result.confidence -= 3;
  }
  if (/hand|wrist|finger|thumb|index|middle|ring|pinky/.test(lowerName)) {
    result.reasons.push("lower bone looks like hand/finger");
    result.confidence -= 8;
  }

  const upperPos = new window.THREE.Vector3();
  const lowerPos = new window.THREE.Vector3();
  upperBone.getWorldPosition(upperPos);
  lowerBone.getWorldPosition(lowerPos);

  if (Math.sign(upperPos.x || sideSign) === sideSign) result.confidence += 1;
  if (Math.sign(lowerPos.x || sideSign) === sideSign) result.confidence += 1;
  if (Math.abs(lowerPos.x) >= Math.abs(upperPos.x) - 0.04) result.confidence += 1;
  else result.reasons.push("lower bone is not farther outward than upper bone");
  if (lowerPos.y <= upperPos.y + 0.18) result.confidence += 1;
  else result.reasons.push("lower bone is unexpectedly above upper bone");

  result.handBone = findHandDescendant(lowerBone, sideSign);
  if (result.handBone) {
    result.confidence += 2;
  } else {
    result.reasons.push("no hand descendant found under lower bone");
  }

  result.valid = result.confidence >= 10;
  return result;
}

function buildArmRig(upperBone) {
  if (!upperBone) {
    return null;
  }

  const THREE = window.THREE;
  const upperPos = new THREE.Vector3();
  upperBone.getWorldPosition(upperPos);
  const name = normalizeBoneName(upperBone.name);
  const sideSign = /(^| )right( |$)|(^| )r( |$)|\.r\b|_r\b|r$/.test(name)
    ? 1
    : /(^| )left( |$)|(^| )l( |$)|\.l\b|_l\b|l$/.test(name)
      ? -1
      : (upperPos.x >= 0 ? 1 : -1);

  const shoulderBone = upperBone.parent?.isBone && /shoulder|clavicle/i.test(normalizeBoneName(upperBone.parent.name))
    ? upperBone.parent
    : null;
  const lowerCandidate = findValidatedLowerArmBone(upperBone, sideSign);
  const lowerBone = lowerCandidate.lowerBone;
  const validation = validateArmChain(upperBone, lowerBone, sideSign);
  if (!validation.valid) {
    console.warn("[GLB] Arm rig disabled due to invalid chain:", {
      upper: upperBone?.name || null,
      lower: lowerBone?.name || null,
      confidence: validation.confidence,
      chainDepth: validation.chainDepth,
      reasons: validation.reasons,
    });
    return null;
  }
  const shoulderRest = shoulderBone?.quaternion?.clone?.() || null;
  const upperRest = upperBone.quaternion.clone();
  const upperDown = solveBoneTargetQuaternion(upperBone, new THREE.Vector3(sideSign * 0.34, -0.94, -0.02).normalize());
  const shoulderDown = shoulderRest
    ? createOffsetQuaternion(shoulderRest, { x: 0.045, y: sideSign * 0.035, z: sideSign * -0.03 })
    : null;
  const shoulderTalk = shoulderRest
    ? createOffsetQuaternion(shoulderDown || shoulderRest, { x: -0.03, y: sideSign * 0.05, z: sideSign * 0.035 })
    : null;
  const shoulderHappy = shoulderRest
    ? createOffsetQuaternion(shoulderDown || shoulderRest, { x: -0.06, y: sideSign * 0.09, z: sideSign * 0.05 })
    : null;
  const upperTalk = solveBoneTargetQuaternion(upperBone, new THREE.Vector3(sideSign * 0.52, -0.8, 0.28).normalize());
  const upperHappy = solveBoneTargetQuaternion(upperBone, new THREE.Vector3(sideSign * 0.62, -0.64, 0.45).normalize());
  const upperListen = solveBoneTargetQuaternion(upperBone, new THREE.Vector3(sideSign * 0.42, -0.9, 0.08).normalize());
  const upperCalm = solveBoneTargetQuaternion(upperBone, new THREE.Vector3(sideSign * 0.3, -0.953, -0.01).normalize());

  const rig = {
    shoulder: shoulderBone,
    upper: upperBone,
    lower: lowerBone,
    confidence: validation.confidence,
    chainDepth: validation.chainDepth,
    hand: validation.handBone,
    sideSign,
    shoulderRest,
    upperRest,
    lowerRest: null,
    poses: {
      idle: {
        shoulder: shoulderDown || shoulderRest?.clone?.() || null,
        upper: upperDown,
        lower: null,
      },
      calm: {
        shoulder: shoulderDown || shoulderRest?.clone?.() || null,
        upper: upperCalm,
        lower: null,
      },
      listen: {
        shoulder: shoulderDown || shoulderRest?.clone?.() || null,
        upper: upperListen,
        lower: null,
      },
      talk: {
        shoulder: shoulderTalk || shoulderDown || shoulderRest?.clone?.() || null,
        upper: upperTalk,
        lower: null,
      },
      happy: {
        shoulder: shoulderHappy || shoulderDown || shoulderRest?.clone?.() || null,
        upper: upperHappy,
        lower: null,
      },
    },
    ik: {
      enabled: false,
      target: null,
      pole: null,
    },
    ikTargets: {
      idle: {
        hand: new THREE.Vector3(sideSign * 0.34, -0.34, -0.02),
        hint: new THREE.Vector3(sideSign * 0.2, 0.03, sideSign > 0 ? -0.16 : 0.16),
      },
      calm: {
        hand: new THREE.Vector3(sideSign * 0.32, -0.36, -0.02),
        hint: new THREE.Vector3(sideSign * 0.18, 0.02, sideSign > 0 ? -0.18 : 0.18),
      },
      listen: {
        hand: new THREE.Vector3(sideSign * 0.36, -0.3, 0.02),
        hint: new THREE.Vector3(sideSign * 0.21, 0.05, sideSign > 0 ? -0.2 : 0.2),
      },
      talk: {
        hand: new THREE.Vector3(sideSign * 0.42, -0.2, 0.12),
        hint: new THREE.Vector3(sideSign * 0.24, 0.08, sideSign > 0 ? -0.24 : 0.24),
      },
      happy: {
        hand: new THREE.Vector3(sideSign * 0.48, -0.08, 0.2),
        hint: new THREE.Vector3(sideSign * 0.28, 0.12, sideSign > 0 ? -0.28 : 0.28),
      },
    },
  };

  if (lowerBone) {
    const lowerRest = lowerBone.quaternion.clone();
    const lowerDown = solveBoneTargetQuaternion(lowerBone, new THREE.Vector3(sideSign * 0.22, -0.975, -0.015).normalize());
    const lowerTalk = solveBoneTargetQuaternion(lowerBone, new THREE.Vector3(sideSign * 0.34, -0.9, 0.22).normalize());
    const lowerHappy = solveBoneTargetQuaternion(lowerBone, new THREE.Vector3(sideSign * 0.44, -0.8, 0.4).normalize());
    const lowerListen = solveBoneTargetQuaternion(lowerBone, new THREE.Vector3(sideSign * 0.26, -0.96, 0.05).normalize());
    rig.lowerRest = lowerRest;
    rig.poses.idle.lower = lowerDown;
    rig.poses.calm.lower = lowerDown;
    rig.poses.listen.lower = lowerListen;
    rig.poses.talk.lower = lowerTalk;
    rig.poses.happy.lower = lowerHappy;
  }

  return rig;
}

function buildFbxRig(object) {
  const THREE = window.THREE;
  object.updateWorldMatrix(true, true);
  const bones = getAllFbxBones(object);

  if (!bones.length) {
    return null;
  }

  const restQuaternions = new Map();
  bones.forEach((bone) => {
    restQuaternions.set(bone.uuid, bone.quaternion.clone());
  });

  const leftUpperExact = findPreferredArmBoneByName(bones, -1);
  const rightUpperExact = findPreferredArmBoneByName(bones, 1, leftUpperExact?.uuid || "");
  const leftUpperFallback = findBoneByNormalizedAliases(
    bones,
    ["upper_arm.L", "upper arm l", "upperarm l", "shoulder.L", "shoulder l", "clavicle.L", "clavicle l"]
  ) || findSideArmBone(bones, -1);
  const rightUpperFallback = findBoneByNormalizedAliases(
    bones,
    ["upper_arm.R", "upper arm r", "upperarm r", "shoulder.R", "shoulder r", "clavicle.R", "clavicle r"],
    (leftUpperExact || leftUpperFallback)?.uuid || ""
  ) || findSideArmBone(bones, 1, (leftUpperExact || leftUpperFallback)?.uuid || "");
  const leftUpper = leftUpperExact || leftUpperFallback;
  const rightUpper = rightUpperExact || rightUpperFallback;
  const hipsBone = findBodyBone(bones, ["hips", "pelvis"], /\bhips\b|\bpelvis\b/i);
  const spineBone = findBodyBone(bones, ["spine"], /\bspine\b/i) || findCenterBoneByNameOrHeight(bones, /spine|torso|body/i);
  const chestBone = findBodyBone(bones, ["chest", "upper chest", "upperchest"], /\bchest\b|\bupperchest\b/i);
  const neckBone = findBodyBone(bones, ["neck"], /\bneck\b/i);
  const headBone = findBodyBone(bones, ["head"], /\bhead\b/i) || findCenterBoneByNameOrHeight(bones, /head|neck/i);
  const leftUpperLegBone = findBodyBone(bones, ["upper_leg.L", "upper leg l", "thigh.L", "thigh l"], /upper leg l|upper leg left|thigh l|thigh left/);
  const leftLowerLegBone = findBodyBone(bones, ["lower_leg.L", "lower leg l", "calf.L", "calf l", "shin.L", "shin l"], /lower leg l|lower leg left|calf l|shin l/);
  const leftFootBone = findBodyBone(bones, ["foot.L", "foot l", "ankle.L", "ankle l"], /\bfoot l\b|\bankle l\b/);
  const leftToesBone = findBodyBone(bones, ["toes.L", "toe.L", "toes l", "toe l"], /\btoes l\b|\btoe l\b/);
  const rightUpperLegBone = findBodyBone(bones, ["upper_leg.R", "upper leg r", "thigh.R", "thigh r"], /upper leg r|upper leg right|thigh r|thigh right/);
  const rightLowerLegBone = findBodyBone(bones, ["lower_leg.R", "lower leg r", "calf.R", "calf r", "shin.R", "shin r"], /lower leg r|lower leg right|calf r|shin r/);
  const rightFootBone = findBodyBone(bones, ["foot.R", "foot r", "ankle.R", "ankle r"], /\bfoot r\b|\bankle r\b/);
  const rightToesBone = findBodyBone(bones, ["toes.R", "toe.R", "toes r", "toe r"], /\btoes r\b|\btoe r\b/);
  const torsoBone = chestBone || spineBone || findCenterBoneByNameOrHeight(bones, /spine|chest|upperchest|torso|body/i);
  const armCandidates = bones
    .map((bone) => String(bone?.name || ""))
    .filter((name) => /arm|shoulder|clavicle|hand|finger|thumb|index|middle|ring|pinky/i.test(name))
    .slice(0, 40);

  console.info("[GLB] arm selection:", {
    leftUpperExact: leftUpperExact?.name || null,
    rightUpperExact: rightUpperExact?.name || null,
    leftUpperFallback: leftUpperFallback?.name || null,
    rightUpperFallback: rightUpperFallback?.name || null,
    finalLeftUpper: leftUpper?.name || null,
    finalRightUpper: rightUpper?.name || null,
    armCandidates,
  });

  const leftRig = buildArmRig(leftUpper);
  const rightRig = buildArmRig(rightUpper);
  console.info("[GLB] arm rig confidence:", {
    left: leftRig?.confidence ?? null,
    right: rightRig?.confidence ?? null,
    leftChainDepth: leftRig?.chainDepth ?? null,
    rightChainDepth: rightRig?.chainDepth ?? null,
    leftLower: leftRig?.lower?.name ?? null,
    rightLower: rightRig?.lower?.name ?? null,
    leftHand: leftRig?.hand?.name ?? null,
    rightHand: rightRig?.hand?.name ?? null,
    leftEnabled: Boolean(leftRig),
    rightEnabled: Boolean(rightRig),
  });

  console.info("[GLB] body joints:", {
    hips: hipsBone?.name || null,
    spine: spineBone?.name || null,
    chest: chestBone?.name || null,
    neck: neckBone?.name || null,
    head: headBone?.name || null,
    leftLeg: {
      upper: leftUpperLegBone?.name || null,
      lower: leftLowerLegBone?.name || null,
      foot: leftFootBone?.name || null,
      toes: leftToesBone?.name || null,
    },
    rightLeg: {
      upper: rightUpperLegBone?.name || null,
      lower: rightLowerLegBone?.name || null,
      foot: rightFootBone?.name || null,
      toes: rightToesBone?.name || null,
    },
  });

  const rig = {
    bonesCount: bones.length,
    restQuaternions,
    hips: hipsBone || null,
    left: leftRig,
    right: rightRig,
    spine: spineBone || null,
    torso: torsoBone || null,
    chest: chestBone || null,
    neck: neckBone || null,
    head: headBone || null,
    legs: {
      left: {
        upper: leftUpperLegBone || null,
        lower: leftLowerLegBone || null,
        foot: leftFootBone || null,
        toes: leftToesBone || null,
      },
      right: {
        upper: rightUpperLegBone || null,
        lower: rightLowerLegBone || null,
        foot: rightFootBone || null,
        toes: rightToesBone || null,
      },
    },
    _tmpQuatA: new THREE.Quaternion(),
    _tmpQuatB: new THREE.Quaternion(),
    _tmpEuler: new THREE.Euler(),
  };

  if (!rig.left && !rig.right) {
    console.warn("[FBX] Could not detect arm bones reliably; using torso/head-only motion.");
  }

  return rig;
}

function getFbxPoseProfile() {
  const expression = fbxState.expression || "softSmile";
  const status = fbxState.status || "idle";

  const profile = {
    poseWeights: {
      idle: 1,
      calm: 0,
      listen: 0,
      talk: 0,
      happy: 0,
    },
    gestureWeight: 0.04,
    gestureSpeed: 1.35,
    torsoNod: 0.03,
    torsoYaw: 0.025,
    headYaw: 0.04,
    headPitch: 0.03,
    spin: 0.0006,
    rootRoll: 0.02,
    rootPitch: 0.015,
  };

  if (expression === "happy" || expression === "confident" || expression === "surprise") {
    profile.poseWeights = { idle: 0.2, calm: 0, listen: 0, talk: 0, happy: 0.8 };
    profile.gestureWeight = 0.2;
    profile.gestureSpeed = 2.1;
    profile.torsoNod = 0.07;
    profile.headYaw = 0.08;
    profile.spin = 0.0012;
    profile.rootRoll = 0.05;
    profile.rootPitch = 0.028;
  } else if (expression === "sad" || expression === "sleepy" || expression === "calm") {
    profile.poseWeights = { idle: 0.82, calm: 0.18, listen: 0, talk: 0, happy: 0 };
    profile.gestureWeight = 0.018;
    profile.gestureSpeed = 0.9;
    profile.torsoNod = 0.02;
    profile.headPitch = 0.06;
    profile.spin = 0.0004;
    profile.rootRoll = 0.015;
    profile.rootPitch = 0.018;
  } else if (expression === "focus" || expression === "curious") {
    profile.poseWeights = { idle: 0.45, calm: 0, listen: 0.55, talk: 0, happy: 0 };
    profile.gestureWeight = 0.07;
    profile.gestureSpeed = 1.45;
    profile.torsoNod = 0.03;
    profile.headYaw = 0.09;
    profile.spin = 0.0008;
    profile.rootRoll = 0.028;
    profile.rootPitch = 0.024;
  }

  if (status === "speaking") {
    profile.poseWeights = { idle: 0.12, calm: 0, listen: 0.08, talk: 0.8, happy: 0 };
    profile.gestureWeight = Math.max(profile.gestureWeight, 0.22);
    profile.gestureSpeed = Math.max(profile.gestureSpeed, 2.5);
    profile.torsoNod = Math.max(profile.torsoNod, 0.12);
    profile.torsoYaw = Math.max(profile.torsoYaw, 0.09);
    profile.headYaw = Math.max(profile.headYaw, 0.12);
    profile.headPitch = Math.max(profile.headPitch, 0.08);
    profile.spin = Math.max(profile.spin, 0.0022);
    profile.rootRoll = Math.max(profile.rootRoll, 0.12);
    profile.rootPitch = Math.max(profile.rootPitch, 0.06);
  } else if (status === "listening") {
    profile.poseWeights = { idle: 0.4, calm: 0, listen: 0.6, talk: 0, happy: 0 };
    profile.gestureWeight = 0.05;
    profile.gestureSpeed = 1.3;
    profile.rootRoll = Math.max(profile.rootRoll, 0.035);
  } else if (status === "thinking") {
    profile.poseWeights = { idle: 0.5, calm: 0.14, listen: 0.36, talk: 0, happy: 0 };
    profile.gestureWeight = 0.04;
    profile.gestureSpeed = 1.15;
    profile.headYaw = 0.11;
    profile.rootPitch = Math.max(profile.rootPitch, 0.028);
  }

  return profile;
}

function getFbxLocomotionProfile() {
  const status = fbxState.status || "idle";
  const expression = fbxState.expression || "softSmile";
  const profile = {
    radius: 0.12,
    travelEase: 1.5,
    yawEase: 1.9,
    idleDuration: [2.2, 4.1],
    drift: 0.012,
    bob: 0.012,
    sway: 0.03,
    tilt: 0.025,
    turn: 0.08,
  };

  if (expression === "happy" || expression === "confident" || expression === "surprise") {
    profile.radius = 0.18;
    profile.travelEase = 2.1;
    profile.yawEase = 2.3;
    profile.drift = 0.016;
    profile.bob = 0.018;
    profile.sway = 0.05;
    profile.tilt = 0.04;
    profile.turn = 0.14;
  } else if (expression === "sad" || expression === "sleepy" || expression === "calm") {
    profile.radius = 0.08;
    profile.travelEase = 1.1;
    profile.yawEase = 1.5;
    profile.idleDuration = [3.4, 5.6];
    profile.drift = 0.008;
    profile.bob = 0.008;
    profile.sway = 0.018;
    profile.tilt = 0.018;
    profile.turn = 0.05;
  }

  if (status === "speaking") {
    profile.radius = Math.max(profile.radius, 0.16);
    profile.travelEase = Math.max(profile.travelEase, 2.4);
    profile.yawEase = Math.max(profile.yawEase, 2.8);
    profile.idleDuration = [1.2, 2.2];
    profile.drift = Math.max(profile.drift, 0.018);
    profile.bob = Math.max(profile.bob, 0.022);
    profile.sway = Math.max(profile.sway, 0.06);
    profile.tilt = Math.max(profile.tilt, 0.045);
    profile.turn = Math.max(profile.turn, 0.18);
  } else if (status === "thinking") {
    profile.radius = Math.max(profile.radius, 0.14);
    profile.travelEase = Math.max(profile.travelEase, 1.6);
    profile.idleDuration = [1.8, 3.3];
    profile.turn = Math.max(profile.turn, 0.1);
  } else if (status === "listening") {
    profile.radius = Math.min(profile.radius, 0.1);
    profile.travelEase = Math.min(profile.travelEase, 1.4);
    profile.idleDuration = [2.4, 4.4];
  }

  return profile;
}

function chooseNextFbxRoamTarget(profile = getFbxLocomotionProfile()) {
  const radius = profile.radius * (0.7 + Math.random() * 0.8);
  const angle = Math.random() * Math.PI * 2;
  fbxState.roamTargetX = Math.cos(angle) * radius;
  fbxState.roamTargetZ = Math.sin(angle) * radius * 0.55;
  fbxState.roamTargetYaw = Math.atan2(fbxState.roamTargetX, Math.max(0.01, 0.35 + Math.abs(fbxState.roamTargetZ))) * 0.9;
  const [minDelay, maxDelay] = profile.idleDuration;
  fbxState.roamTimer = minDelay + Math.random() * Math.max(0.2, maxDelay - minDelay);
}

function dampFbxValue(current, target, deltaSeconds, speed) {
  const t = 1 - Math.exp(-Math.max(speed, 0.001) * Math.max(deltaSeconds, 0));
  return current + (target - current) * t;
}

function blendBoneToQuaternion(bone, targetQuaternion, alpha = 0.14) {
  if (!bone || !targetQuaternion) {
    return;
  }
  bone.quaternion.slerp(targetQuaternion, alpha);
  bone.updateMatrix();
  bone.updateMatrixWorld(true);
}

function animateArmRig(armRig, profile, nowSeconds, tmpQuatA) {
  if (!armRig?.upper) {
    return;
  }

  const basePose = getBlendedArmPose(armRig, profile.poseWeights);
  const ikTargets = getBlendedArmIkTargets(armRig, profile.poseWeights);
  const activityWeight = (profile.poseWeights.talk || 0) + (profile.poseWeights.happy || 0) * 0.9 + (profile.poseWeights.listen || 0) * 0.35;
  const wave = (Math.sin(nowSeconds * profile.gestureSpeed + (armRig.sideSign > 0 ? 0 : Math.PI)) * 0.5 + 0.5) * profile.gestureWeight * Math.max(activityWeight, 0.12);
  const sway = Math.sin(nowSeconds * (profile.gestureSpeed * 0.72) + (armRig.sideSign > 0 ? 0.2 : Math.PI + 0.2)) * profile.gestureWeight * Math.max(activityWeight, 0.1);

  if (armRig.shoulder && basePose.shoulder) {
    tmpQuatA.copy(basePose.shoulder);
    if (profile.poseWeights.talk > 0.01 || profile.poseWeights.happy > 0.01) {
      tmpQuatA.multiply(createOffsetQuaternion(new window.THREE.Quaternion(), {
        x: -sway * 0.12,
        y: armRig.sideSign * wave * 0.08,
        z: armRig.sideSign * wave * 0.05,
      }));
    }
    blendBoneToQuaternion(armRig.shoulder, tmpQuatA, activityWeight > 0.2 ? 0.12 : 0.08);
  }

  if (ikTargets?.hand && ikTargets?.hint) {
    const handTarget = ikTargets.hand.clone();
    const hintTarget = ikTargets.hint.clone();
    if (activityWeight > 0.01) {
      handTarget.y += wave * 0.08;
      handTarget.z += wave * 0.06;
      handTarget.x += armRig.sideSign * sway * 0.03;
      hintTarget.y += wave * 0.04;
      hintTarget.z += armRig.sideSign > 0 ? -0.03 : 0.03;
    }

    const solved = solveTwoBoneArmIk(armRig, handTarget, hintTarget);
    if (solved?.upper) {
      blendBoneToQuaternion(armRig.upper, solved.upper, activityWeight > 0.2 ? 0.16 : 0.1);
    }
    if (armRig.lower && solved?.lower) {
      blendBoneToQuaternion(armRig.lower, solved.lower, activityWeight > 0.2 ? 0.14 : 0.09);
    }
  } else {
    if (basePose.upper) {
      blendBoneToQuaternion(armRig.upper, basePose.upper, 0.1);
    }
    if (armRig.lower && basePose.lower) {
      blendBoneToQuaternion(armRig.lower, basePose.lower, 0.09);
    }
  }
}

function animateFbxRig(nowSeconds) {
  const profile = getFbxPoseProfile();
  if (!fbxState.rig) {
    return profile;
  }
  const { torso, head, restQuaternions, _tmpQuatA, _tmpEuler } = fbxState.rig;

  animateArmRig(fbxState.rig.left, profile, nowSeconds, _tmpQuatA);
  animateArmRig(fbxState.rig.right, profile, nowSeconds, _tmpQuatA);

  if (torso) {
    const torsoBase = restQuaternions.get(torso.uuid) || torso.quaternion;
    const nod = Math.sin(nowSeconds * 1.8) * profile.torsoNod;
    const yaw = Math.sin(nowSeconds * 1.2) * profile.torsoYaw;
    _tmpEuler.set(nod, yaw, 0, "XYZ");
    _tmpQuatA.setFromEuler(_tmpEuler);
    _tmpQuatA.premultiply(torsoBase.clone());
    blendBoneToQuaternion(torso, _tmpQuatA, 0.1);
  }

  if (head) {
    const headBase = restQuaternions.get(head.uuid) || head.quaternion;
    const headYaw = Math.sin(nowSeconds * 1.6) * profile.headYaw;
    const headPitch = Math.sin(nowSeconds * 2.1) * profile.headPitch * (live2dState.isSpeaking ? 1.2 : 0.8);
    _tmpEuler.set(headPitch, headYaw, 0, "XYZ");
    _tmpQuatA.setFromEuler(_tmpEuler);
    _tmpQuatA.premultiply(headBase.clone());
    blendBoneToQuaternion(head, _tmpQuatA, 0.14);
  }

  fbxState.autoSpin = profile.spin;
  return profile;
}

function updateFbxFreeMotion(deltaSeconds, nowSeconds) {
  const object = fbxState.model;
  if (!object) {
    return;
  }

  const profile = getFbxLocomotionProfile();
  fbxState.roamTimer -= deltaSeconds;
  if (fbxState.roamTimer <= 0) {
    chooseNextFbxRoamTarget(profile);
  }

  fbxState.roamX = dampFbxValue(fbxState.roamX, fbxState.roamTargetX, deltaSeconds, profile.travelEase);
  fbxState.roamZ = dampFbxValue(fbxState.roamZ, fbxState.roamTargetZ, deltaSeconds, profile.travelEase * 0.92);
  fbxState.roamYaw = dampFbxValue(
    fbxState.roamYaw,
    fbxState.roamTargetYaw + Math.sin(nowSeconds * 0.6) * profile.turn + fbxState.autoSpin * 12,
    deltaSeconds,
    profile.yawEase
  );
  fbxState.lookYaw = dampFbxValue(fbxState.lookYaw, fbxState.lookTargetYaw, deltaSeconds, 5.8);
  fbxState.lookPitch = dampFbxValue(fbxState.lookPitch, fbxState.lookTargetPitch, deltaSeconds, 5.4);

  const breath = Math.sin(nowSeconds * 1.45) * profile.bob;
  const lateralSway = Math.sin(nowSeconds * 1.1 + 0.8) * profile.drift;
  const torsoRoll = Math.sin(nowSeconds * 1.25 + 0.4) * profile.tilt;
  const torsoPitch = Math.sin(nowSeconds * 1.75) * profile.sway;

  object.position.x = fbxState.baseX + fbxState.roamX + lateralSway;
  object.position.y = fbxState.baseY + breath + (live2dState.isSpeaking ? 0.018 : 0);
  object.position.z = fbxState.baseZ + fbxState.roamZ;
  object.rotation.x = fbxState.lookPitch + torsoPitch;
  object.rotation.y = fbxState.baseRotY + fbxState.roamYaw + fbxState.lookYaw;
  object.rotation.z = torsoRoll;
}

function animateFbx() {
  if (!fbxState.renderer || !fbxState.scene || !fbxState.camera) {
    return;
  }

  const delta = fbxState.clock?.getDelta?.() || 0;
  const nowSeconds = performance.now() * 0.001;
  if (fbxState.mixer) {
    fbxState.mixer.update(delta);
  }
  if (ENABLE_PROCEDURAL_GLTF_RIG && fbxState.rig) {
    animateFbxRig(nowSeconds);
  }
  updateFbxFreeMotion(delta, nowSeconds);

  fbxState.controls?.update?.();
  fbxState.renderer.render(fbxState.scene, fbxState.camera);
  fbxState.animationFrame = requestAnimationFrame(animateFbx);
}

function startFbxLoop() {
  stopFbxLoop();
  fbxState.animationFrame = requestAnimationFrame(animateFbx);
}

function pickDefaultAnimationClip(clips) {
  if (!Array.isArray(clips) || clips.length === 0) {
    return null;
  }
  const preferred = clips.find((clip) => /(^|[^a-z])idle([^a-z]|$)|rest|default|base/i.test(String(clip?.name || "")));
  return preferred || clips[0];
}

function normalizeActionName(value) {
  return String(value || "").trim().toLowerCase();
}

function playFbxClipByName(actionName) {
  if (!fbxState.mixer || !Array.isArray(fbxState.clips) || !fbxState.clips.length) {
    return { ok: false, reason: "当前模型没有可用动画。", available: [] };
  }

  const normalized = normalizeActionName(actionName);
  const exact = fbxState.clips.find((clip) => normalizeActionName(clip?.name) === normalized);
  const partial = exact || fbxState.clips.find((clip) => normalizeActionName(clip?.name).includes(normalized));
  const chosen = partial || null;
  if (!chosen) {
    return {
      ok: false,
      reason: `没找到动作 "${actionName}"。`,
      available: fbxState.clips.map((clip) => clip?.name || "(unnamed)"),
    };
  }

  if (fbxState.activeAction) {
    fbxState.activeAction.stop();
    fbxState.activeAction = null;
  }

  const action = fbxState.mixer.clipAction(chosen);
  action.reset();
  action.enabled = true;
  action.setEffectiveWeight(1);
  action.play();
  fbxState.activeAction = action;
  fbxState.activeClipName = chosen?.name || "";
  return {
    ok: true,
    clipName: chosen?.name || "(unnamed)",
    available: fbxState.clips.map((clip) => clip?.name || "(unnamed)"),
  };
}

function listModelActions() {
  const current = live2dState.currentModel?.modelType || "live2d";
  if (current !== "fbx") {
    return {
      modelType: current,
      actions: ["tap", "happy", "calm", "curious", "focus", "talk", "surprise", "angry", "sad", "sleepy", "listening"],
      currentAction: "",
    };
  }

  return {
    modelType: current,
    actions: (fbxState.clips || []).map((clip) => clip?.name || "(unnamed)"),
    currentAction: fbxState.activeClipName || "",
  };
}

function triggerModelAction(actionName) {
  const text = String(actionName || "").trim();
  if (!text) {
    return { ok: false, reason: "动作名不能为空。" };
  }

  if (live2dState.currentModel?.modelType === "fbx") {
    return playFbxClipByName(text);
  }

  const alias = {
    招手: "tap",
    挥手: "tap",
    点头: "listening",
    微笑: "softSmile",
    开心: "happy",
    生气: "angry",
    难过: "sad",
    惊讶: "surprise",
    思考: "focus",
    说话: "talk",
    倾听: "listening",
    平静: "calm",
    睡觉: "sleepy",
  };
  const target = alias[text] || text;
  applyExpression(target);
  return { ok: true, clipName: target, available: listModelActions().actions };
}

async function loadFbxModel(modelPath) {
  const host = document.getElementById("live2dHost");
  if (!host) {
    throw new Error("GLB host is missing.");
  }
  if (!modelPath) {
    throw new Error("GLB model path is missing.");
  }

  clearLive2DError();
  destroyCurrentModel();

  if (live2dState.app?.view?.parentElement) {
    live2dState.app.view.remove();
  }

  ensureFbxRuntime(host);
  destroyFbxModelOnly();
  fbxState.resize?.();
  fbxState.autoSpin = 0.0025;

  const gltf = await new Promise((resolve, reject) => {
    fbxState.loader.load(modelPath, resolve, undefined, reject);
  });
  validateGltfPayload(gltf, modelPath);

  const object = gltf.scene;
  const THREE = window.THREE;

  object.traverse((node) => {
    if (!node.isMesh) {
      return;
    }
    node.frustumCulled = false;
    node.castShadow = true;
    node.receiveShadow = true;

    if (Array.isArray(node.material)) {
      node.material.forEach(applyGlbMaterialSettings);
    } else {
      applyGlbMaterialSettings(node.material);
    }
  });

  fitFbxModel(object);
  fbxState.scene.add(object);
  fbxState.model = object;
  fbxState.baseX = object.position.x;
  fbxState.baseY = object.position.y;
  fbxState.baseZ = object.position.z;
  fbxState.baseRotY = object.rotation.y;
  fbxState.status = "idle";
  fbxState.expression = "softSmile";
  fbxState.lookYaw = 0;
  fbxState.lookPitch = 0;
  fbxState.lookTargetYaw = 0;
  fbxState.lookTargetPitch = 0;
  fbxState.roamCenterX = object.position.x;
  fbxState.roamCenterZ = object.position.z;
  fbxState.roamX = 0;
  fbxState.roamZ = 0;
  fbxState.roamYaw = 0;
  chooseNextFbxRoamTarget();
  if (ENABLE_PROCEDURAL_GLTF_RIG) {
    fbxState.rig = buildFbxRig(object);
    applyInitialFbxPose();
  } else {
    fbxState.rig = null;
  }
  frameFbxCamera(object);

  if (Array.isArray(gltf.animations) && gltf.animations.length > 0) {
    const mixer = new window.THREE.AnimationMixer(object);
    fbxState.mixer = mixer;
    fbxState.clips = gltf.animations.slice();
    const defaultClip = pickDefaultAnimationClip(gltf.animations);
    if (defaultClip) {
      const result = playFbxClipByName(defaultClip.name || "");
      if (result.ok) {
        console.info("[GLB] playing clip:", result.clipName);
      }
    }
  } else {
    fbxState.mixer = null;
    fbxState.clips = [];
    fbxState.activeAction = null;
    fbxState.activeClipName = "";
  }

  console.info(
    "[GLB] clips:",
    gltf.animations?.length || 0,
    "bones:",
    fbxState.rig?.bonesCount || 0,
    "proceduralRig:",
    Boolean(fbxState.rig),
    "leftArm:",
    fbxState.rig?.left?.upper?.name || "none",
    "rightArm:",
    fbxState.rig?.right?.upper?.name || "none"
  );

  fbxState.renderer.render(fbxState.scene, fbxState.camera);
  startFbxLoop();

  live2dState.model = null;
  live2dState.motionGroups = [];
  live2dState.ready = true;
  live2dState.effectLayer = document.getElementById("live2dEffect");
  
  // Force a re-layout after DOM has been painted
  requestAnimationFrame(() => {
    fbxState.resize?.();
  });
  
  triggerEffect("warm");
  return modelPath;
}

function ensurePixiApp(host) {
  if (live2dState.app) {
    if (!host.contains(live2dState.app.view)) {
      clearHostCanvases(host);
      host.appendChild(live2dState.app.view);
    }
    return live2dState.app;
  }

  const app = new PIXI.Application({
    transparent: true,
    resizeTo: host,
    antialias: true,
    autoDensity: true,
  });
  host.appendChild(app.view);
  live2dState.app = app;
  return app;
}

function destroyCurrentModel() {
  live2dState.resizeModel = null;

  if (!live2dState.model || !live2dState.app) {
    live2dState.model = null;
    live2dState.motionGroups = [];
    live2dState.ready = false;
    return;
  }

  try {
    live2dState.app.stage.removeChild(live2dState.model);
    live2dState.model.destroy?.();
  } catch (error) {
    console.warn("Failed to remove previous Live2D model:", error);
  }

  live2dState.model = null;
  live2dState.motionGroups = [];
  live2dState.ready = false;
}

async function loadLive2DModel(modelJsonPath = DEFAULT_MODEL_JSON) {
  const host = document.getElementById("live2dHost");
  if (!host) {
    throw new Error("Live2D host is missing.");
  }

  const Live2DModel = window.PIXI?.live2d?.Live2DModel;
  if (!window.PIXI || !Live2DModel) {
    throw new Error("Live2D runtime is not ready.");
  }

  clearLive2DError();
  destroyFbxRenderer();
  const app = ensurePixiApp(host);
  destroyCurrentModel();

  const model = await Live2DModel.from(modelJsonPath);
  model.anchor.set(0.5, 1);
  model.scale.set(1);

  // Use model local bounds as a stable baseline so repeated resize/zoom
  // does not accumulate scale drift.
  const localBounds = model.getLocalBounds?.();
  const baseWidth = Math.max(1, Math.abs(localBounds?.width || model.width || 1));
  const baseHeight = Math.max(1, Math.abs(localBounds?.height || model.height || 1));
  const fitPadding = 0.9;

  live2dState.resizeModel = () => {
    if (!live2dState.model || live2dState.model !== model || !model.position) {
      return;
    }

    const width = Math.max(app.screen.width, 1);
    const height = Math.max(app.screen.height, 1);
    const scale = Math.min(width / baseWidth, height / baseHeight) * fitPadding;

    model.scale.set(scale);
    model.x = width / 2;
    model.y = height;
  };

  live2dState.resizeModel();
  app.stage.addChild(model);
  
  // Force a re-layout after DOM has been painted
  requestAnimationFrame(() => {
    live2dState.resizeModel?.();
  });

  live2dState.model = model;
  live2dState.currentModel = {
    modelType: "live2d",
    modelJsonPath,
  };
  live2dState.motionGroups = getMotionGroups(model);
  live2dState.ready = true;
  live2dState.effectLayer = document.getElementById("live2dEffect");

  applyExpression("softSmile");
  playRandomMotion();
  return modelJsonPath;
}

async function loadModel(modelConfig = DEFAULT_MODEL_CONFIG) {
  const normalized = normalizeModelConfig(modelConfig);

  if (normalized.modelType === "fbx") {
    await ensureThreeScripts();
    await loadFbxModel(normalized.modelPath);
    live2dState.currentModel = normalized;
    return normalized.modelPath;
  }

  await ensureLive2DScripts();
  await loadLive2DModel(normalized.modelJsonPath || DEFAULT_MODEL_JSON);
  live2dState.currentModel = normalized;
  return normalized.modelJsonPath || DEFAULT_MODEL_JSON;
}

async function initLive2D() {
  const host = document.getElementById("live2dHost");
  if (!host) {
    return;
  }

  const Live2DModel = window.PIXI?.live2d?.Live2DModel;
  if (!window.PIXI || !Live2DModel) {
    showLive2DError("Live2D runtime is not ready. Check the browser console for details.");
    return;
  }

  bindLive2DInteractions(host);
  createIdleMicroMotion();

  if (!window.__live2dResizeBound) {
    window.addEventListener("resize", scheduleViewportRelayout);
    window.visualViewport?.addEventListener("resize", scheduleViewportRelayout);
    window.__live2dResizeBound = true;
  }

  try {
    await loadModel(live2dState.currentModel || DEFAULT_MODEL_CONFIG);
    triggerEffect("warm");
  } catch (error) {
    console.warn("Live2D model initialization failed:", error);
    showLive2DError(`Live2D model load failed: ${error?.message || "Unknown error"}`);
  }
}

function appendLive2DScripts() {
  ensureLive2DScripts()
    .then(() => initLive2D())
    .catch((error) => {
      console.warn("Live2D script load failed:", error);
      showLive2DError(`Live2D resource load failed: ${error.message}`);
    });
}

window.live2dController = {
  isReady: () => live2dState.ready,
  playRandomMotion,
  setStatus: setModelStatus,
  setTalking,
  reactToReply,
  setExpression: applyExpression,
  triggerAction: triggerModelAction,
  listActions: listModelActions,
  loadModel: async (modelConfig) => {
    return loadModel(modelConfig);
  },
  getCurrentModel: () => live2dState.currentModel,
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", appendLive2DScripts);
} else {
  appendLive2DScripts();
}
