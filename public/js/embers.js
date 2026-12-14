/* Pollo Brasil · Three.js ember field over the hero (charcoal sparks rising). Decorative; fails silently. */
const canvas = document.getElementById("embers");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (canvas && !reduced) {
  import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js").then((THREE) => {
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" }); }
    catch (e) { return; }
    const small = innerWidth < 760;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.z = 10;

    const N = small ? 140 : 320;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 22;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 8;
      seed[i] = Math.random() * 100; size[i] = 0.5 + Math.random() * 1.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    const uni = { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uPx: { value: renderer.getPixelRatio() } };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime; uniform vec2 uMouse; uniform float uPx;
        attribute float aSeed; attribute float aSize; varying float vLife; varying float vHue;
        void main(){
          vec3 p = position;
          float speed = .35 + fract(aSeed * .37) * .7;
          float t = uTime * speed + aSeed;
          p.y = mod(p.y + 7.0 + t, 14.0) - 7.0;
          p.x += sin(t * 1.3 + aSeed) * .5 + uMouse.x * (1.0 + p.z * .2);
          p.z += cos(t * .9 + aSeed) * .3;
          p.y += uMouse.y * .6;
          vLife = smoothstep(-7.0, -4.5, p.y) * (1.0 - smoothstep(3.0, 7.0, p.y));
          vHue = fract(aSeed * 1.7);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * uPx * (30.0 / -mv.z) * (0.6 + 0.4 * sin(t * 6.0 + aSeed));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vLife; varying float vHue;
        void main(){
          float d = length(gl_PointCoord - .5);
          float a = smoothstep(.5, 0.0, d);
          vec3 c = mix(vec3(1.0, .35, .06), vec3(1.0, .82, .12), vHue);
          gl_FragColor = vec4(c, a * a * vLife * .9);
        }`,
    });
    scene.add(new THREE.Points(geo, mat));

    function resize() {
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
    }
    resize(); addEventListener("resize", resize);
    addEventListener("pointermove", (e) => { uni.uMouse.value.set((e.clientX / innerWidth - .5) * 1.4, -(e.clientY / innerHeight - .5) * .8); }, { passive: true });

    let visible = true, raf = 0, last = performance.now();
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !raf) loop(); }).observe(canvas);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && visible && !raf) loop(); });
    function loop() {
      if (!visible || document.hidden) { raf = 0; return; }
      const now = performance.now(); uni.uTime.value += Math.min(0.05, (now - last) / 1000); last = now;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    }
    loop();
  }).catch(() => {});
}
