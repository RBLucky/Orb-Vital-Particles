// --- Basic Three.js Setup ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById("orb-canvas"),
  antialias: true,
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
camera.position.z = 5;

// --- Mouse Interaction ---
const mouse = new THREE.Vector2(0, 0);
window.addEventListener("mousemove", (event) => {
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener("mouseleave", () => {
  mouse.set(0, 0);
});

// --- GLSL Noise Function ---
const glslNoise = `
// 3D Simplex Noise
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
const vec2 C = vec2(1.0/6.0, 1.0/3.0);
const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
vec3 i = floor(v + dot(v, C.yyy));
vec3 x0 = v - i + dot(i, C.xxx);
vec3 g = step(x0.yzx, x0.xyz);
vec3 l = 1.0 - g;
vec3 i1 = min(g.xyz, l.zxy);
vec3 i2 = max(g.xyz, l.zxy);
vec3 x1 = x0 - i1 + C.xxx;
vec3 x2 = x0 - i2 + C.yyy;
vec3 x3 = x0 - D.yyy;
i = mod289(i);
vec4 p = permute(permute(permute(
  i.z + vec4(0.0, i1.z, i2.z, 1.0))
  + i.y + vec4(0.0, i1.y, i2.y, 1.0))
  + i.x + vec4(0.0, i1.x, i2.x, 1.0));
float n_ = 0.142857142857;
vec3 ns = n_ * D.wyz - D.xzx;
vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
vec4 x_ = floor(j * ns.z);
vec4 y_ = floor(j - 7.0 * x_);
vec4 x = x_ * ns.x + ns.yyyy;
vec4 y = y_ * ns.x + ns.yyyy;
vec4 h = 1.0 - abs(x) - abs(y);
vec4 b0 = vec4(x.xy, y.xy);
vec4 b1 = vec4(x.zw, y.zw);
vec4 s0 = floor(b0) * 2.0 + 1.0;
vec4 s1 = floor(b1) * 2.0 + 1.0;
vec4 sh = -step(h, vec4(0.0));
vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
vec3 p0 = vec3(a0.xy, h.x);
vec3 p1 = vec3(a0.zw, h.y);
vec3 p2 = vec3(a1.xy, h.z);
vec3 p3 = vec3(a1.zw, h.w);
vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
m = m * m;
return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

// --- Shaders for Celestial Dust Particles ---
const vertexShader = `
uniform float uTime;
uniform float uDeformationFrequency;
uniform float uDeformationAmount;
uniform float uDeformationSpeed; // New uniform
varying vec3 vPosition;
varying vec3 vNormal;
${glslNoise}
void main() {
  vNormal = normal;
  float noise = snoise(position * uDeformationFrequency + uTime * uDeformationSpeed) * uDeformationAmount;
  vec3 newPosition = position + normal * noise;
  vPosition = newPosition;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(newPosition, 1.0);
}
`;
const fragmentShader = `
uniform float uTime;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uLightPosition; 

// New uniforms for texture and glow
uniform float uNoiseSpeed;
uniform float uNoiseFreq1;
uniform float uNoiseFreq2;
uniform float uGlowPower;
uniform vec3 uGlowColor;

varying vec3 vPosition;
varying vec3 vNormal;
${glslNoise}
float fresnel(float power, vec3 normal, vec3 viewDir) {
  return pow(1.0 - dot(normal, viewDir), power);
}
void main() {
  float n1 = snoise(vPosition * uNoiseFreq1 + uTime * uNoiseSpeed);
  float n2 = snoise(vPosition * uNoiseFreq2 + uTime * uNoiseSpeed);
  float mixFactor = (n1 + 1.0) * 0.5;
  vec3 baseColor = mix(uColor1, uColor2, mixFactor);
  vec3 texturedColor = mix(baseColor, vec3(0.0), (n2 + 1.0) * 0.5 * 0.3);

  vec3 lightDir = normalize(uLightPosition - vPosition);
  float lightFactor = max(0.0, dot(vNormal, lightDir));
  vec3 finalColor = texturedColor * (0.3 + lightFactor * 0.7); 

  vec3 viewDirection = normalize(cameraPosition - vPosition);
  float glow = fresnel(uGlowPower, vNormal, viewDirection);
  
  finalColor += glow * uGlowColor; // Use color instead of intensity

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

// --- Instanced Particle Generation ---
const numberOfParticles = 100000;
const particleRadius = 0.0025;
const arrangementRadius = 2.0;
const color1 = new THREE.Color(0.6, 0.2, 0.8);
const color2 = new THREE.Color(0.4, 0.1, 0.7);

const particlesData = [];
const dummy = new THREE.Object3D();

const geometry = new THREE.IcosahedronGeometry(particleRadius, 0);
const material = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uColor1: { value: color1 },
    uColor2: { value: color2 },
    uLightPosition: { value: new THREE.Vector3(2, 2, 3) },
    uDeformationFrequency: { value: 10.0 },
    uDeformationAmount: { value: 0.15 },
    uDeformationSpeed: { value: 0.5 },
    uNoiseSpeed: { value: 0.3 },
    uNoiseFreq1: { value: 2.0 },
    uNoiseFreq2: { value: 8.0 },
    uGlowPower: { value: 3.0 },
    uGlowColor: { value: new THREE.Color(0.2, 0.2, 0.2) }, // Use color for intensity
  },
  vertexShader,
  fragmentShader,
});

const instancedMesh = new THREE.InstancedMesh(
  geometry,
  material,
  numberOfParticles
);

// NEW: Use a group for overall rotation
const orbGroup = new THREE.Group();
orbGroup.add(instancedMesh);
scene.add(orbGroup);

for (let i = 0; i < numberOfParticles; i++) {
  const theta = Math.random() * 2 * Math.PI;
  const phi = Math.acos(Math.random() * 2 - 1);
  const r = arrangementRadius * Math.cbrt(Math.random());
  const x = r * Math.sin(phi) * Math.cos(theta);
  const y = r * Math.sin(phi) * Math.sin(theta);
  const z = r * Math.cos(phi);

  particlesData.push({
    restingPosition: new THREE.Vector3(x, y, z),
    currentPosition: new THREE.Vector3(x, y, z),
    repulsion: 1.5 + (Math.random() - 0.5) * 0.5,
    damping: 0.05 + (Math.random() - 0.5) * 0.01,
  });

  dummy.position.set(x, y, z);
  dummy.updateMatrix();
  instancedMesh.setMatrixAt(i, dummy.matrix);
}

// --- GUI Customizer ---
const gui = new lil.GUI();
const params = {
  // Scene
  backgroundColor: "#000000",
  // Shape & Animation
  deformationFrequency: 10.0,
  deformationAmount: 0.15,
  deformationSpeed: 0.5,
  rotationSpeedY: 0.001,
  // Surface & Color
  color1: color1.getHex(),
  color2: color2.getHex(),
  noiseSpeed: 0.3,
  noiseFreq1: 2.0,
  noiseFreq2: 8.0,
  glowPower: 3.0,
  glowColor: material.uniforms.uGlowColor.value.getHex(),
  lightX: 2,
  lightY: 2,
  lightZ: 3,
  // Interaction
  interactionRadius: 1.0,
  repulsionStrength: 1.0,
  damping: 0.05,
};

// --- GUI Folders ---
const sceneFolder = gui.addFolder("Scene");
sceneFolder.addColor(params, "backgroundColor").onChange((value) => {
  renderer.setClearColor(value);
});

const shapeFolder = gui.addFolder("Shape & Animation");
shapeFolder
  .add(params, "deformationFrequency", 1, 20)
  .onChange((v) => (material.uniforms.uDeformationFrequency.value = v));
shapeFolder
  .add(params, "deformationAmount", 0, 1)
  .onChange((v) => (material.uniforms.uDeformationAmount.value = v));
shapeFolder
  .add(params, "deformationSpeed", 0, 2)
  .onChange((v) => (material.uniforms.uDeformationSpeed.value = v));
shapeFolder.add(params, "rotationSpeedY", 0, 0.01);

const surfaceFolder = gui.addFolder("Surface & Color");
surfaceFolder
  .addColor(params, "color1")
  .onChange((v) => material.uniforms.uColor1.value.set(v));
surfaceFolder
  .addColor(params, "color2")
  .onChange((v) => material.uniforms.uColor2.value.set(v));
surfaceFolder
  .add(params, "noiseSpeed", 0, 1)
  .onChange((v) => (material.uniforms.uNoiseSpeed.value = v));
surfaceFolder
  .add(params, "noiseFreq1", 0, 10)
  .onChange((v) => (material.uniforms.uNoiseFreq1.value = v));
surfaceFolder
  .add(params, "noiseFreq2", 0, 20)
  .onChange((v) => (material.uniforms.uNoiseFreq2.value = v));
surfaceFolder
  .add(params, "glowPower", 0, 10)
  .onChange((v) => (material.uniforms.uGlowPower.value = v));
surfaceFolder
  .addColor(params, "glowColor")
  .onChange((v) => material.uniforms.uGlowColor.value.set(v));

const lightFolder = surfaceFolder.addFolder("Light Position");
lightFolder
  .add(params, "lightX", -10, 10)
  .onChange((v) => (material.uniforms.uLightPosition.value.x = v));
lightFolder
  .add(params, "lightY", -10, 10)
  .onChange((v) => (material.uniforms.uLightPosition.value.y = v));
lightFolder
  .add(params, "lightZ", -10, 10)
  .onChange((v) => (material.uniforms.uLightPosition.value.z = v));

const interactionFolder = gui.addFolder("Mouse Interaction");
interactionFolder.add(params, "interactionRadius", 0, 5);
interactionFolder.add(params, "repulsionStrength", 0, 5);
interactionFolder.add(params, "damping", 0.01, 0.1);

// --- Animation Loop ---
const clock = new THREE.Clock();
const virtualMouse3D = new THREE.Vector3();
const repulsionDirection = new THREE.Vector3();
const repulsionOffset = new THREE.Vector3();
const targetPosition = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);

  const elapsedTime = clock.getElapsedTime();
  material.uniforms.uTime.value = elapsedTime;

  // Animate Group Rotation
  orbGroup.rotation.y += params.rotationSpeedY;

  virtualMouse3D.set(mouse.x * 2.5, mouse.y * 2.5, 1.0);

  particlesData.forEach((particle, i) => {
    const { restingPosition, currentPosition, repulsion } = particle;

    const distance = currentPosition.distanceTo(virtualMouse3D);

    targetPosition.copy(restingPosition);

    if (distance < params.interactionRadius) {
      repulsionDirection
        .subVectors(currentPosition, virtualMouse3D)
        .normalize();
      const repulsionForce =
        (1 - distance / params.interactionRadius) *
        repulsion *
        params.repulsionStrength;
      repulsionOffset.copy(repulsionDirection).multiplyScalar(repulsionForce);
      targetPosition.add(repulsionOffset);
    }

    currentPosition.lerp(targetPosition, params.damping);

    dummy.position.copy(currentPosition);
    dummy.rotation.set(
      elapsedTime * 0.2 + restingPosition.x,
      elapsedTime * 0.2 + restingPosition.y,
      0
    );
    dummy.updateMatrix();
    instancedMesh.setMatrixAt(i, dummy.matrix);
  });

  instancedMesh.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
}

// --- Handle Window Resizing ---
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", onWindowResize);

// --- Start the animation ---
animate();
