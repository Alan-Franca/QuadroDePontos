/* =========================================================================
   Hockey Scoreboard · Minnesota Moose (red) vs Toronto Maple Leafs (blue)
   three.js  -> 3D goal effects (canvas above the board)
   anime.js  -> UI animation + driving three.js objects
   ========================================================================= */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const TEAMS = {
    moose: { key: 'moose', abbr: 'MIN', name: 'MINNESOTA MOOSE', css: '#d7263d',
             colors: [0xd7263d, 0xff5a6a, 0xffffff, 0xff9aa5, 0x7a0c1d] },
    leafs: { key: 'leafs', abbr: 'TOR', name: 'TORONTO MAPLE LEAFS', css: '#1e5bff',
             colors: [0x1e5bff, 0x7fb2ff, 0xffffff, 0xbcd6ff, 0x0c2f9a] },
  };

  /* ------------------------------------------------------------------ state */
  const PERIOD_MS = 20 * 60 * 1000;
  const STORE_KEY = 'hockey-panel-state-v1';
  const freshState = () => ({
    score: { moose: 0, leafs: 0 },
    shots: { moose: 0, leafs: 0 },
    period: 1,
    clockMs: PERIOD_MS,
    log: [],
    fxIndex: { moose: 0, leafs: 0 },
  });
  let state;
  try { state = Object.assign(freshState(), JSON.parse(localStorage.getItem(STORE_KEY)) || {}); }
  catch (e) { state = freshState(); }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} };

  let running = false;
  let muted = false;

  /* ============================== THREE.JS ============================== */
  const canvas = $('fx');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 0, 10);
  const camBase = camera.position.clone();
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
  dirLight.position.set(3, 5, 8);
  scene.add(dirLight);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // visible world size at depth z
  function viewSize(z = 0) {
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camBase.z - z);
    return { w: h * camera.aspect, h };
  }

  // logos as textures (data URLs -> work from file:// too)
  const texLoader = new THREE.TextureLoader();
  const textures = {
    moose: texLoader.load(window.LOGOS.moose),
    leafs: texLoader.load(window.LOGOS.leafs),
  };

  // soft round sprite for particles
  const dotTexture = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,.8)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  // per-frame updaters: fn(dt) -> return false to remove
  const updaters = [];
  const onFrame = (fn) => updaters.push(fn);

  function disposeObj(obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    obj.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose());
    });
  }

  /* --------------------------------------------------------- fx helpers */
  function burst({ count = 400, origin = new THREE.Vector3(), colors = [0xffffff], speed = 7,
                   life = 2.4, size = 0.16, gravity = -5, drag = 0.9, upBias = 0, flatZ = false }) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(rand(-1, 1));
      const s = speed * rand(0.25, 1);
      vel[i * 3] = Math.sin(ph) * Math.cos(th) * s;
      vel[i * 3 + 1] = Math.sin(ph) * Math.sin(th) * s + upBias;
      vel[i * 3 + 2] = flatZ ? rand(-1, 1) : Math.cos(ph) * s;
      pos[i * 3] = origin.x; pos[i * 3 + 1] = origin.y; pos[i * 3 + 2] = origin.z;
      c.set(colors[i % colors.length]);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size, map: dotTexture, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    let t = 0;
    onFrame((dt) => {
      t += dt;
      const k = Math.max(0, 1 - drag * dt);
      for (let i = 0; i < count; i++) {
        vel[i * 3 + 1] += gravity * dt;
        vel[i * 3] *= k; vel[i * 3 + 1] *= k; vel[i * 3 + 2] *= k;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = Math.max(0, 1 - t / life);
      if (t >= life) { disposeObj(pts); return false; }
    });
    return pts;
  }

  // fluttering paper confetti (InstancedMesh)
  function confetti(colors, count = 260, life = 5) {
    const { w, h } = viewSize(0);
    const geo = new THREE.PlaneGeometry(0.14, 0.24);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const c = new THREE.Color();
    const parts = [];
    for (let i = 0; i < count; i++) {
      parts.push({
        p: new THREE.Vector3(rand(-w / 2, w / 2), h / 2 + rand(0.2, h * 0.9), rand(-3, 3)),
        vy: rand(-1.4, -3), sway: rand(0.5, 1.6), ph: rand(0, 6.28),
        r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)), rs: rand(2, 7),
      });
      mesh.setColorAt(i, c.set(colors[i % colors.length]));
    }
    scene.add(mesh);
    const d = new THREE.Object3D();
    let t = 0;
    onFrame((dt) => {
      t += dt;
      parts.forEach((q, i) => {
        q.p.y += q.vy * dt;
        q.p.x += Math.sin(t * 2 + q.ph) * q.sway * dt;
        q.r.x += q.rs * dt; q.r.y += q.rs * 0.7 * dt;
        d.position.copy(q.p); d.rotation.copy(q.r); d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mat.opacity = t > life - 1 ? Math.max(0, life - t) : 1;
      if (t >= life) { disposeObj(mesh); return false; }
    });
  }

  function shockwave(color, origin = new THREE.Vector3(), delay = 0, maxScale = 9) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 96),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
                                    blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.position.copy(origin);
    ring.scale.setScalar(0.01);
    scene.add(ring);
    anime({ targets: ring.scale, x: maxScale, y: maxScale, z: maxScale, delay, duration: 1300, easing: 'easeOutExpo' });
    anime({ targets: ring.material, opacity: 0, delay: delay + 200, duration: 1100, easing: 'easeInQuad',
            complete: () => disposeObj(ring) });
  }

  function cameraShake(strength = 0.35, duration = 0.6) {
    let t = 0;
    onFrame((dt) => {
      t += dt;
      const k = Math.max(0, 1 - t / duration) * strength;
      camera.position.x = camBase.x + rand(-k, k);
      camera.position.y = camBase.y + rand(-k, k);
      if (t >= duration) { camera.position.copy(camBase); return false; }
    });
  }

  function flash(color, peak = 0.75, duration = 700) {
    const el = $('flash');
    anime.remove(el);
    el.style.background = color;
    anime({ targets: el, opacity: [peak, 0], duration, easing: 'easeOutQuad' });
  }

  // maple leaf outline (unit-ish size)
  const mapleShape = (() => {
    const R = [[0, 1.2], [0.15, 0.8], [0.38, 0.92], [0.3, 0.42], [0.72, 0.7], [0.66, 0.5], [1.0, 0.55],
               [0.84, 0.22], [0.96, 0.12], [0.46, -0.2], [0.52, -0.4], [0.06, -0.32], [0.04, -0.8]];
    const s = new THREE.Shape();
    s.moveTo(R[0][0], R[0][1]);
    for (let i = 1; i < R.length; i++) s.lineTo(R[i][0], R[i][1]);
    for (let i = R.length - 1; i >= 1; i--) s.lineTo(-R[i][0], R[i][1]);
    s.closePath();
    return s;
  })();

  // which cells of a logo actually contain pixels (to skip empty shards)
  const coverage = { moose: null, leafs: null };
  function computeCoverage(key, N) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = N * 8;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const cov = [];
      for (let i = 0; i < N; i++) {
        cov[i] = [];
        for (let j = 0; j < N; j++) {
          let filled = 0;
          for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
            const px = i * 8 + x, py = (N - 1 - j) * 8 + y; // j counts from bottom
            if (data[(py * c.width + px) * 4 + 3] > 40) filled++;
          }
          cov[i][j] = filled / 64;
        }
      }
      coverage[key] = cov;
    };
    img.src = window.LOGOS[key];
  }
  const SHARD_N = 16;
  computeCoverage('moose', SHARD_N);
  computeCoverage('leafs', SHARD_N);

  function logoPlane(key, size) {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: textures[key], transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  }

  function glowDisc(color, size) {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: dotTexture, color, transparent: true, opacity: 0.9,
                                    blending: THREE.AdditiveBlending, depthWrite: false }));
  }

  /* ======================== MOOSE (red) GOAL FX ======================== */

  // 1) Goal-light siren: red lamp with sweeping light beams
  function fxSiren() {
    const T = TEAMS.moose;
    const { h } = viewSize(0);
    const g = new THREE.Group();
    g.position.set(0, h / 2 - 0.9, 1);
    scene.add(g);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.35, 32),
      new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.4 }));
    base.position.y = 0.35;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff2035 }));
    lamp.rotation.x = Math.PI; // dome facing down
    lamp.position.y = 0.18;
    const halo = glowDisc(0xff2035, 4.5);
    g.add(base, lamp, halo);

    const spinner = new THREE.Group();
    spinner.rotation.x = 0.35;
    g.add(spinner);
    const beamMats = [];
    for (let k = 0; k < 2; k++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = k * Math.PI;
      const tilt = new THREE.Group();
      tilt.rotation.z = 0.95;
      const mat = new THREE.MeshBasicMaterial({ color: 0xff1a2e, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      beamMats.push(mat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 14, 40, 1, true), mat);
      cone.position.y = -7;
      tilt.add(cone); pivot.add(tilt); spinner.add(pivot);
    }

    g.scale.setScalar(0.001);
    anime({ targets: g.scale, x: 1, y: 1, z: 1, duration: 650, easing: 'easeOutBack' });

    let t = 0, nextBurst = 0.1, alive = true;
    onFrame((dt) => {
      if (!alive) return false;
      t += dt;
      spinner.rotation.y += dt * 7;
      halo.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * 10));
      if (t > nextBurst && t < 3.6) {
        nextBurst += 0.45;
        const wp = new THREE.Vector3(); g.getWorldPosition(wp);
        burst({ count: 140, origin: wp, colors: T.colors, speed: 9, gravity: -9, life: 1.8, size: 0.14 });
        flash('#ff1a2e', 0.28, 380);
      }
    });

    setTimeout(() => {
      anime({ targets: beamMats, opacity: 0, duration: 600, easing: 'easeInQuad' });
      anime({ targets: g.scale, x: 0.001, y: 0.001, z: 0.001, duration: 600, delay: 250, easing: 'easeInBack',
              complete: () => { alive = false; disposeObj(g); } });
    }, 3900);
    cameraShake(0.25, 0.8);
  }

  // 2) Logo shatter: the Moose logo flies in spinning and explodes into tiles
  function fxLogoShatter(key) {
    const T = TEAMS[key];
    const N = SHARD_N, size = 5.4, cell = size / N;
    const group = new THREE.Group();
    scene.add(group);
    const holder = new THREE.Group(); holder.position.y = 1.3; scene.add(holder); holder.add(group);

    const glow = glowDisc(T.colors[0], 10);
    glow.position.z = -0.2;
    glow.material.opacity = 0;
    group.add(glow);

    const mat = new THREE.MeshBasicMaterial({ map: textures[key], transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const shards = [];
    const cov = coverage[key];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (cov && cov[i][j] < 0.04) continue;
      const geo = new THREE.PlaneGeometry(cell, cell);
      const uv = geo.attributes.uv;
      for (let v = 0; v < uv.count; v++) uv.setXY(v, (i + uv.getX(v)) / N, (j + uv.getY(v)) / N);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(-size / 2 + (i + 0.5) * cell, -size / 2 + (j + 0.5) * cell, 0);
      m.userData.v = new THREE.Vector3();
      m.userData.w = new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8));
      group.add(m);
      shards.push(m);
    }

    group.position.z = -40;
    group.rotation.set(0.6, Math.PI * 4, 0);
    anime({ targets: group.position, z: 0, duration: 1100, easing: 'easeOutExpo' });
    anime({ targets: group.rotation, x: 0, y: 0, duration: 1300, easing: 'easeOutExpo' });
    anime({ targets: glow.material, opacity: [0, 0.9], delay: 700, duration: 500, easing: 'easeOutQuad' });
    anime({ targets: group.scale, x: [1, 1.12], y: [1, 1.12], duration: 280, delay: 1300,
            direction: 'alternate', loop: 2, easing: 'easeInOutSine' });

    let exploded = false, t = 0;
    setTimeout(() => {
      exploded = true;
      shards.forEach((m) => {
        const d = m.position.clone().setZ(0);
        const len = d.length() || 0.01;
        m.userData.v.set(d.x / len * rand(4, 11), d.y / len * rand(4, 11) + rand(0, 3), rand(2, 12));
      });
      anime({ targets: glow.material, opacity: 0, duration: 400, easing: 'easeOutQuad' });
      burst({ count: 600, colors: T.colors, speed: 12, gravity: -6, life: 2.6, size: 0.18 });
      shockwave(T.colors[0]); shockwave(0xffffff, undefined, 150, 7);
      flash(T.css, 0.6, 600);
      cameraShake(0.45, 0.7);
    }, 2350);

    onFrame((dt) => {
      if (!exploded) return;
      t += dt;
      shards.forEach((m) => {
        m.userData.v.y -= 9 * dt;
        m.position.addScaledVector(m.userData.v, dt);
        m.rotation.x += m.userData.w.x * dt;
        m.rotation.y += m.userData.w.y * dt;
        m.rotation.z += m.userData.w.z * dt;
      });
      mat.opacity = Math.max(0, 1 - t / 1.9);
      if (t > 2) { disposeObj(holder); return false; }
    });
  }

  // 3) Puck rocket: 3D puck flies into a net, net shakes, confetti
  function fxPuckShot(key, dir) {
    const T = TEAMS[key];
    const { w } = viewSize(0);
    const root = new THREE.Group();
    scene.add(root);

    // goal net
    const net = new THREE.Group();
    net.position.set(dir * Math.min(w / 2 - 2.4, 4.5), -0.6, 0);
    net.rotation.y = -dir * 0.75;
    const postMat = new THREE.MeshStandardMaterial({ color: key === 'moose' ? 0xff2035 : 0x2a64ff, metalness: 0.3, roughness: 0.4 });
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.8, 16);
    const pL = new THREE.Mesh(postGeo, postMat); pL.position.set(-1.35, 0, 0);
    const pR = new THREE.Mesh(postGeo, postMat); pR.position.set(1.35, 0, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.84, 16), postMat);
    bar.rotation.z = Math.PI / 2; bar.position.y = 0.9;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.8, 1.3, 10, 7, 5),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.45 }));
    mesh.position.z = -0.65;
    net.add(pL, pR, bar, mesh);
    root.add(net);
    net.scale.setScalar(0.001);
    anime({ targets: net.scale, x: 1, y: 1, z: 1, duration: 500, easing: 'easeOutBack' });

    // puck
    const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 48),
      new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.4, roughness: 0.35 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 48),
      new THREE.MeshBasicMaterial({ color: T.colors[0] }));
    ring.rotation.x = Math.PI / 2;
    puck.add(ring);
    root.add(puck);

    const target = net.position.clone().add(new THREE.Vector3(0, -0.2, -0.5));
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-dir * (w / 2 + 1), -3.2, 4),
      new THREE.Vector3(0, 1.6, 2),
      target);
    puck.position.copy(curve.getPoint(0));

    const prog = { p: 0 };
    let flying = true;
    onFrame((dt) => {
      if (!flying) return false;
      puck.rotation.x += dt * 14; puck.rotation.z += dt * 9;
      // spark trail
      if (Math.random() < 0.9) burst({ count: 10, origin: puck.position.clone(), colors: T.colors, speed: 1.2, gravity: 0, life: 0.6, size: 0.2 });
    });
    anime({
      targets: prog, p: 1, delay: 350, duration: 950, easing: 'easeInQuad',
      update: () => puck.position.copy(curve.getPoint(prog.p)),
      complete: () => {
        flying = false;
        anime({ targets: puck.scale, x: 0.001, y: 0.001, z: 0.001, duration: 300, easing: 'easeInQuad' });
        anime({ targets: net.rotation, z: [0.25 * dir, 0], duration: 1100, easing: 'easeOutElastic(1, .3)' });
        anime({ targets: mesh.scale, z: [1.6, 1], duration: 1100, easing: 'easeOutElastic(1, .3)' });
        burst({ count: 500, origin: target, colors: T.colors, speed: 10, gravity: -7, life: 2.4, size: 0.17 });
        shockwave(T.colors[0], target.clone(), 0, 6);
        flash(T.css, 0.55, 600);
        cameraShake(0.5, 0.6);
        confetti(T.colors);
      },
    });
    setTimeout(() => {
      anime({ targets: net.scale, x: 0.001, y: 0.001, z: 0.001, duration: 500, easing: 'easeInBack',
              complete: () => disposeObj(root) });
    }, 4200);
  }

  /* ======================= LEAFS (blue) GOAL FX ======================== */

  // 1) Maple storm: hundreds of 3D maple leaves swirl down the screen
  function fxMapleStorm() {
    const T = TEAMS.leafs;
    const { w, h } = viewSize(0);
    const COUNT = 240;
    const geo = new THREE.ExtrudeGeometry(mapleShape, { depth: 0.05, bevelEnabled: false });
    geo.center();
    geo.scale(0.28, 0.28, 0.28);
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, metalness: 0.2, roughness: 0.5 });
    const leaves = new THREE.InstancedMesh(geo, mat, COUNT);
    const c = new THREE.Color();
    const parts = [];
    for (let i = 0; i < COUNT; i++) {
      parts.push({
        p: new THREE.Vector3(rand(-w * 0.6, w * 0.6), h / 2 + rand(0.5, h * 1.4), rand(-5, 3)),
        vy: rand(-2.2, -4.2), sway: rand(0.8, 2.2), ph: rand(0, 6.28),
        r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)), rs: rand(1.5, 5), s: rand(0.6, 1.6),
      });
      leaves.setColorAt(i, c.set(pick([0x1e5bff, 0x1e5bff, 0x7fb2ff, 0xffffff, 0x0c2f9a])));
    }
    scene.add(leaves);

    // giant hero leaf flipping in at center
    const heroGeo = new THREE.ExtrudeGeometry(mapleShape, { depth: 0.25, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    heroGeo.center();
    const hero = new THREE.Mesh(heroGeo, new THREE.MeshStandardMaterial({ color: 0x1e5bff, metalness: 0.5, roughness: 0.25, emissive: 0x0a2a88, transparent: true }));
    hero.scale.setScalar(0.001);
    const heroGlow = glowDisc(0x4f86ff, 9);
    heroGlow.position.z = -0.5; heroGlow.material.opacity = 0;
    const heroGroup = new THREE.Group();
    heroGroup.add(heroGlow, hero);
    scene.add(heroGroup);
    anime({ targets: hero.scale, x: 2.1, y: 2.1, z: 2.1, duration: 1400, easing: 'easeOutElastic(1, .5)' });
    anime({ targets: hero.rotation, y: [Math.PI * 3, 0], duration: 1600, easing: 'easeOutExpo' });
    anime({ targets: heroGlow.material, opacity: [0, 0.85], duration: 900, easing: 'easeOutQuad' });
    setTimeout(() => {
      burst({ count: 450, colors: T.colors, speed: 11, gravity: -4, life: 2.4, size: 0.16 });
      shockwave(0x7fb2ff);
      flash('#1e5bff', 0.45, 600);
      cameraShake(0.3, 0.5);
    }, 450);
    setTimeout(() => {
      anime({ targets: hero.rotation, y: Math.PI * 2, duration: 900, easing: 'easeInBack' });
      anime({ targets: [hero.material, heroGlow.material], opacity: 0, duration: 900, easing: 'easeInQuad',
              complete: () => disposeObj(heroGroup) });
    }, 3300);

    const d = new THREE.Object3D();
    let t = 0;
    const LIFE = 5.2;
    onFrame((dt) => {
      t += dt;
      parts.forEach((q, i) => {
        q.p.y += q.vy * dt;
        q.p.x += Math.sin(t * 1.6 + q.ph) * q.sway * dt + Math.sin(q.p.y * 0.4) * dt * 1.2;
        q.r.x += q.rs * dt; q.r.z += q.rs * 0.6 * dt;
        d.position.copy(q.p); d.rotation.copy(q.r); d.scale.setScalar(q.s); d.updateMatrix();
        leaves.setMatrixAt(i, d.matrix);
      });
      leaves.instanceMatrix.needsUpdate = true;
      mat.opacity = t > LIFE - 1 ? Math.max(0, LIFE - t) : 1;
      if (t >= LIFE) { disposeObj(leaves); return false; }
    });
  }

  // 2) Logo vortex: particle tornado spirals into the spinning Leafs logo, then blows out
  function fxLogoVortex(key) {
    const T = TEAMS[key];
    const COUNT = 1600;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3);
    const P = [];
    const c = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      P.push({ a: rand(0, Math.PI * 2), r: rand(2.5, 9), y: rand(-5, 5), sp: rand(1.5, 3.5) });
      c.set(T.colors[i % 3]);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pmat = new THREE.PointsMaterial({ size: 0.13, map: dotTexture, vertexColors: true, transparent: true,
                                            blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, pmat);
    scene.add(pts);

    const logo = logoPlane(key, 4.6);
    const glow = glowDisc(T.colors[0], 9);
    glow.position.z = -0.3; glow.material.opacity = 0;
    const g = new THREE.Group();
    g.add(glow, logo);
    g.position.y = 1.3;
    scene.add(g);
    g.scale.setScalar(0.001);
    anime({ targets: g.scale, x: 1, y: 1, z: 1, duration: 1800, easing: 'easeInOutQuart' });
    anime({ targets: logo.rotation, y: [0, Math.PI * 6], duration: 2200, easing: 'easeInOutCubic' });
    anime({ targets: glow.material, opacity: 0.9, delay: 1200, duration: 800, easing: 'easeOutQuad' });

    let t = 0;
    const CONVERGE = 2.2;
    onFrame((dt) => {
      t += dt;
      const p = Math.min(1, t / CONVERGE);
      const e = p * p;
      for (let i = 0; i < COUNT; i++) {
        const q = P[i];
        const r = q.r * (1 - 0.9 * e);
        const a = q.a + t * q.sp * (1 + 3 * e);
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = q.y * (1 - e) + Math.sin(a * 2) * 0.2;
        pos[i * 3 + 2] = Math.sin(a) * r * 0.6;
      }
      geo.attributes.position.needsUpdate = true;
      if (t >= CONVERGE) { disposeObj(pts); return false; }
    });

    setTimeout(() => {
      burst({ count: 900, colors: T.colors, speed: 14, gravity: -3, life: 2.6, size: 0.17, flatZ: true });
      [0, 160, 320].forEach((dl, i) => shockwave(i === 1 ? 0xffffff : T.colors[0], new THREE.Vector3(), dl, 8 + i * 2));
      anime({ targets: g.scale, x: 1.35, y: 1.35, z: 1.35, duration: 500, easing: 'easeOutBack' });
      flash(T.css, 0.6, 650);
      cameraShake(0.45, 0.7);
    }, CONVERGE * 1000);

    setTimeout(() => {
      anime({ targets: [logo.material, glow.material], opacity: 0, duration: 700, easing: 'easeInQuad' });
      anime({ targets: g.position, z: 6, duration: 800, easing: 'easeInQuad', complete: () => disposeObj(g) });
    }, 4100);
  }

  // 3) Ice shatter: the screen freezes, cracks, then breaks into falling shards
  function fxIceShatter(key) {
    const T = TEAMS[key];
    const Z = 3;
    const { w, h } = viewSize(Z);
    const COLS = 14, ROWS = Math.max(6, Math.round(COLS * h / w));
    const grid = [];
    for (let i = 0; i <= COLS; i++) {
      grid[i] = [];
      for (let j = 0; j <= ROWS; j++) {
        const edge = i === 0 || j === 0 || i === COLS || j === ROWS;
        const jx = edge ? 0 : rand(-0.35, 0.35) * (w / COLS);
        const jy = edge ? 0 : rand(-0.35, 0.35) * (h / ROWS);
        grid[i][j] = new THREE.Vector2(-w / 2 + (i / COLS) * w + jx, -h / 2 + (j / ROWS) * h + jy);
      }
    }
    const group = new THREE.Group();
    group.position.z = Z;
    scene.add(group);
    const mats = [0.22, 0.34, 0.46].map((o) => new THREE.MeshBasicMaterial({ color: 0xa9d6ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    const baseOp = [0.22, 0.34, 0.46];
    const shards = [];
    const linePts = [];
    const addTri = (a, b, cc) => {
      const cx = (a.x + b.x + cc.x) / 3, cy = (a.y + b.y + cc.y) / 3;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        a.x - cx, a.y - cy, 0, b.x - cx, b.y - cy, 0, cc.x - cx, cc.y - cy, 0]), 3));
      const m = new THREE.Mesh(geo, pick(mats));
      m.position.set(cx, cy, 0);
      m.userData.v = new THREE.Vector3();
      m.userData.w = new THREE.Vector3(rand(-6, 6), rand(-6, 6), rand(-6, 6));
      group.add(m); shards.push(m);
      linePts.push(a.x, a.y, 0.01, b.x, b.y, 0.01, b.x, b.y, 0.01, cc.x, cc.y, 0.01, cc.x, cc.y, 0.01, a.x, a.y, 0.01);
    };
    for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
      const A = grid[i][j], B = grid[i + 1][j], C = grid[i + 1][j + 1], D = grid[i][j + 1];
      if (Math.random() < 0.5) { addTri(A, B, C); addTri(A, C, D); } else { addTri(A, B, D); addTri(B, C, D); }
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(linePts), 3));
    const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
    group.add(lines);

    // freeze in, crack
    mats.forEach((m, i) => anime({ targets: m, opacity: baseOp[i], duration: 500, easing: 'easeOutQuad' }));
    anime({ targets: lines.material, opacity: [0, 0.95], delay: 650, duration: 350, easing: 'steps(4)' });
    setTimeout(() => cameraShake(0.12, 0.3), 650);

    // logo revealed behind the ice
    const logo = logoPlane(key, 4.4);
    const lg = new THREE.Group(); lg.add(logo); lg.position.y = 1.3;
    lg.scale.setScalar(0.001);
    scene.add(lg);

    let t = 0, broken = false;
    setTimeout(() => {
      broken = true;
      lines.visible = false;
      shards.forEach((m) => {
        const d = new THREE.Vector3(m.position.x, m.position.y, 0);
        const len = d.length() || 0.01;
        const s = rand(3, 9) * (1.2 - Math.min(1, len / (w / 2)) * 0.6);
        m.userData.v.set(d.x / len * s, d.y / len * s + rand(0, 3), rand(3, 10));
      });
      burst({ count: 700, origin: new THREE.Vector3(0, 0, Z - 0.5), colors: [0xffffff, 0xbcd6ff, 0x7fb2ff, T.colors[0]], speed: 10, gravity: -8, life: 2.2, size: 0.14 });
      shockwave(0xbcd6ff);
      flash('#cfe6ff', 0.8, 700);
      cameraShake(0.55, 0.7);
      anime({ targets: lg.scale, x: 1, y: 1, z: 1, duration: 1100, easing: 'easeOutElastic(1, .45)' });
      anime({ targets: logo.rotation, z: [-0.6, 0], duration: 1100, easing: 'easeOutElastic(1, .45)' });
    }, 1350);

    onFrame((dt) => {
      if (!broken) return;
      t += dt;
      shards.forEach((m) => {
        m.userData.v.y -= 11 * dt;
        m.position.addScaledVector(m.userData.v, dt);
        m.rotation.x += m.userData.w.x * dt;
        m.rotation.y += m.userData.w.y * dt;
        m.rotation.z += m.userData.w.z * dt;
      });
      mats.forEach((m, i) => { m.opacity = baseOp[i] * Math.max(0, 1 - t / 1.6); });
      if (t > 1.7) { disposeObj(group); return false; }
    });

    setTimeout(() => {
      anime({ targets: logo.material, opacity: 0, duration: 600, easing: 'easeInQuad' });
      anime({ targets: lg.scale, x: 0.001, y: 0.001, z: 0.001, duration: 600, easing: 'easeInBack', complete: () => disposeObj(lg) });
    }, 4100);
  }

  // Each team cycles through its own set, so consecutive goals never repeat
  const FX = {
    moose: [
      { name: 'Goal Light Siren', run: () => fxSiren() },
      { name: 'Moose Shatter',    run: () => fxLogoShatter('moose') },
      { name: 'Puck Rocket',      run: () => fxPuckShot('moose', 1) },
    ],
    leafs: [
      { name: 'Maple Storm',  run: () => fxMapleStorm() },
      { name: 'Leaf Vortex',  run: () => fxLogoVortex('leafs') },
      { name: 'Ice Shatter',  run: () => fxIceShatter('leafs') },
    ],
  };

  /* ================================ ANIME UI ================================ */
  const overlay = $('goalOverlay');
  const goalWord = $('goalWord');
  const goalTeam = $('goalTeam');
  const goalScorer = $('goalScorer');
  let overlayTimer = null;

  // text intros: different per variant (anime params for the letters)
  const TEXT_STYLES = [
    // drop from the sky
    () => ({ translateY: [-window.innerHeight, 0], rotate: () => [anime.random(-60, 60), 0],
             opacity: [0, 1], duration: 1100, delay: anime.stagger(80), easing: 'easeOutElastic(1, .6)' }),
    // flip in on Y axis from the center
    () => ({ rotateY: [-100, 0], scale: [2.5, 1], opacity: [0, 1],
             duration: 900, delay: anime.stagger(90, { from: 'center' }), easing: 'easeOutExpo' }),
    // slam in from huge
    () => ({ scale: [6, 1], opacity: [0, 1], duration: 650, delay: anime.stagger(70), easing: 'easeOutBack' }),
  ];
  let textTl = null;

  function showGoalText(teamKey, variant, scorer) {
    const T = TEAMS[teamKey];
    clearTimeout(overlayTimer);
    if (textTl) textTl.pause();
    anime.remove([overlay, goalTeam, goalScorer]);
    overlay.className = teamKey;
    goalWord.innerHTML = 'GOAL!'.split('').map((ch) => `<span>${ch}</span>`).join('');
    goalTeam.textContent = T.name;
    goalScorer.textContent = scorer ? `#${state.score[teamKey]} · ${scorer.toUpperCase()}` : '';
    const letters = goalWord.querySelectorAll('span');

    anime({ targets: overlay, opacity: [0, 1], duration: 150, easing: 'linear' });
    // one timeline per goal so each step continues from the previous one
    textTl = anime.timeline({ targets: letters })
      .add(TEXT_STYLES[variant % TEXT_STYLES.length]())
      .add({ scale: [{ value: 1.1 }, { value: 1 }, { value: 1.1 }, { value: 1 }], duration: 1200,
             delay: anime.stagger(50), easing: 'easeInOutSine' })
      .add({ translateY: -80, opacity: 0, delay: anime.stagger(40), duration: 450, easing: 'easeInQuad' }, 3600);
    anime({ targets: goalTeam, translateX: [teamKey === 'moose' ? -600 : 600, 0], opacity: [0, 1],
            delay: 450, duration: 800, easing: 'easeOutExpo' });
    anime({ targets: goalScorer, translateY: [30, 0], opacity: [0, 1], delay: 800, duration: 600, easing: 'easeOutQuad' });

    overlayTimer = setTimeout(() => {
      anime({ targets: overlay, opacity: 0, duration: 450, easing: 'linear' });
    }, 3900);
  }

  function bumpScore(teamKey) {
    const el = $('score-' + teamKey);
    el.textContent = state.score[teamKey];
    anime.remove(el);
    anime({ targets: el, scale: [1.8, 1], rotate: [teamKey === 'moose' ? -12 : 12, 0], duration: 1400, easing: 'easeOutElastic(1, .45)' });
    const panel = $('panel-' + teamKey);
    anime({ targets: panel.querySelector('.team-glow'), opacity: [0.9, 0], duration: 1600, easing: 'easeOutQuad' });
    anime({ targets: panel, translateY: [-10, 0], duration: 900, easing: 'easeOutElastic(1, .4)' });
    anime({ targets: '#logo-' + teamKey, rotateY: [0, 360], scale: [1.25, 1], duration: 1400, easing: 'easeOutExpo' });
  }

  function banner(text) {
    const el = $('banner');
    el.textContent = text;
    anime.remove(el);
    anime.timeline({ targets: el })
      .add({ opacity: [0, 1], scaleX: [0, 1], translateX: ['-50%', '-50%'], translateY: ['-50%', '-50%'], duration: 600, easing: 'easeOutExpo' })
      .add({ opacity: 0, scaleX: 0, delay: 2200, duration: 500, easing: 'easeInExpo' });
  }

  /* ================================ SOUND ================================ */
  let audioCtx = null;
  function horn(len = 2.2) {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const t = audioCtx.currentTime;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.06);
      gain.gain.setValueAtTime(0.22, t + len - 0.4);
      gain.gain.linearRampToValueAtTime(0, t + len);
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 1100;
      [138.6, 174.6, 207.7, 277.2].forEach((f) => {
        const o = audioCtx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f;
        o.connect(filter); o.start(t); o.stop(t + len + 0.05);
      });
      filter.connect(gain); gain.connect(audioCtx.destination);
    } catch (e) { /* audio not available */ }
  }

  /* ================================ GAME LOGIC ================================ */
  const ordinal = (p) => (p === 1 ? '1ST' : p === 2 ? '2ND' : p === 3 ? '3RD' : 'OT');
  function fmtClock(ms) {
    ms = Math.max(0, ms);
    if (ms < 60000) {
      const s = Math.floor(ms / 1000), d = Math.floor((ms % 1000) / 100);
      return `${s}.${d}`;
    }
    const total = Math.ceil(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  const elapsedStr = () => {
    const e = Math.floor((PERIOD_MS - state.clockMs) / 1000);
    return `${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}`;
  };

  function renderAll() {
    $('score-moose').textContent = state.score.moose;
    $('score-leafs').textContent = state.score.leafs;
    $('shots-moose').textContent = state.shots.moose;
    $('shots-leafs').textContent = state.shots.leafs;
    $('periodNum').textContent = state.period > 3 ? 'OT' : state.period;
    $('periodLabel').textContent = state.period > 3 ? 'OVERTIME' : `${ordinal(state.period)} PERIOD`;
    renderClock();
    renderLog();
  }
  function renderClock() {
    const el = $('clock');
    el.textContent = fmtClock(state.clockMs);
    el.classList.toggle('low', state.clockMs < 60000);
    const st = $('clockStatus');
    st.textContent = running ? 'LIVE' : state.clockMs <= 0 ? 'END OF PERIOD' : 'PAUSED';
    st.classList.toggle('running', running);
    const b = $('btnClock');
    b.innerHTML = running ? '❚❚ PAUSE <kbd>Space</kbd>' : '▶ START <kbd>Space</kbd>';
    b.classList.toggle('running', running);
  }
  function renderLog(animateFirst = false) {
    const ul = $('goalLog');
    if (!state.log.length) { ul.innerHTML = '<li class="empty">No goals yet</li>'; return; }
    ul.innerHTML = state.log.slice().reverse().map((g) =>
      `<li class="${g.team}">${g.period > 3 ? 'OT' : 'P' + g.period} ${g.time} · ${TEAMS[g.team].abbr}${g.scorer ? ' · ' + escapeHtml(g.scorer) : ''} <b>(${g.min}-${g.tor})</b></li>`).join('');
    if (animateFirst) anime({ targets: ul.firstElementChild, translateX: [-80, 0], opacity: [0, 1], duration: 700, easing: 'easeOutExpo' });
  }
  function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function goal(teamKey) {
    const scorerInput = $('scorer-' + teamKey);
    const scorer = scorerInput.value.trim();
    scorerInput.value = '';
    state.score[teamKey] += 1;
    state.shots[teamKey] += 1; // a goal is a shot on goal
    state.log.push({ team: teamKey, period: state.period, time: elapsedStr(), scorer,
                     min: state.score.moose, tor: state.score.leafs });
    const variant = state.fxIndex[teamKey] % FX[teamKey].length;
    state.fxIndex[teamKey] += 1;
    save();

    if (running) toggleClock(); // stoppage after a goal
    renderAll();
    renderLog(true);
    bumpScore(teamKey);
    showGoalText(teamKey, variant, scorer);
    FX[teamKey][variant].run();
    horn();
  }

  function undoGoal() {
    const last = state.log.pop();
    if (!last) return;
    state.score[last.team] = Math.max(0, state.score[last.team] - 1);
    state.shots[last.team] = Math.max(0, state.shots[last.team] - 1);
    save(); renderAll();
    anime({ targets: '#score-' + last.team, scale: [0.6, 1], duration: 600, easing: 'easeOutBack' });
  }

  function shot(teamKey, d) {
    state.shots[teamKey] = Math.max(0, state.shots[teamKey] + d);
    save();
    const el = $('shots-' + teamKey);
    el.textContent = state.shots[teamKey];
    anime.remove(el);
    anime({ targets: el, scale: [1.6, 1], duration: 500, easing: 'easeOutBack' });
  }

  function toggleClock() {
    if (!running && state.clockMs <= 0) return;
    running = !running;
    renderClock();
  }

  function nextPeriod() {
    running = false;
    state.period = Math.min(state.period + 1, 4);
    state.clockMs = state.period > 3 ? 5 * 60 * 1000 : PERIOD_MS;
    save(); renderAll();
    banner(state.period > 3 ? 'OVERTIME' : `${ordinal(state.period)} PERIOD`);
    anime({ targets: '#periodNum', rotateX: [90, 0], duration: 800, easing: 'easeOutExpo' });
  }

  let resetArmed = null;
  function reset() {
    const b = $('btnReset');
    if (!resetArmed) {
      b.textContent = 'CONFIRM?'; b.classList.add('armed');
      resetArmed = setTimeout(() => { resetArmed = null; b.textContent = 'RESET'; b.classList.remove('armed'); }, 3000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = null;
    b.textContent = 'RESET'; b.classList.remove('armed');
    running = false;
    state = freshState(); save(); renderAll();
    banner('FACE-OFF');
  }

  function adjustClock(deltaMs) {
    const max = state.period > 3 ? 5 * 60 * 1000 : PERIOD_MS;
    state.clockMs = Math.min(max, Math.max(0, state.clockMs + deltaMs));
    save(); renderClock();
  }

  /* ------------------------------------------------------------- wiring */
  document.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => goal(b.dataset.goal)));
  document.querySelectorAll('[data-shot]').forEach((b) => b.addEventListener('click', () => shot(b.dataset.shot, +b.dataset.d)));
  $('btnClock').addEventListener('click', toggleClock);
  $('btnPeriod').addEventListener('click', nextPeriod);
  $('btnUndo').addEventListener('click', undoGoal);
  $('btnReset').addEventListener('click', reset);
  $('btnMinus').addEventListener('click', () => adjustClock(-10000));
  $('btnPlus').addEventListener('click', () => adjustClock(10000));
  $('btnSound').addEventListener('click', () => {
    muted = !muted;
    $('btnSound').textContent = muted ? '🔇 MUTED' : '🔊 SOUND';
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') e.target.blur(); return; }
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); toggleClock(); }
    else if (k === 'q') goal('moose');
    else if (k === 'p') goal('leafs');
    else if (k === 'a') shot('moose', 1);
    else if (k === 'l') shot('leafs', 1);
    else if (k === 'n') nextPeriod();
    else if (k === 'z') undoGoal();
  });

  /* --------------------------------------------------- ambient particles */
  (function ambient() {
    const COUNT = 220;
    const { w, h } = viewSize(-6);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3), spd = [];
    const red = new THREE.Color(0xff5a6a), blue = new THREE.Color(0x7fb2ff), white = new THREE.Color(0xffffff);
    for (let i = 0; i < COUNT; i++) {
      const x = rand(-w / 2, w / 2);
      pos[i * 3] = x; pos[i * 3 + 1] = rand(-h / 2, h / 2); pos[i * 3 + 2] = -6;
      const cc = Math.random() < 0.3 ? white : x < 0 ? red : blue;
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
      spd.push(rand(0.15, 0.5));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.12, map: dotTexture, vertexColors: true, transparent: true, opacity: 0.35,
                                           blending: THREE.AdditiveBlending, depthWrite: false });
    scene.add(new THREE.Points(geo, mat));
    let t = 0;
    onFrame((dt) => {
      t += dt;
      for (let i = 0; i < COUNT; i++) {
        pos[i * 3 + 1] += spd[i] * dt;
        pos[i * 3] += Math.sin(t * 0.5 + i) * 0.002;
        if (pos[i * 3 + 1] > h / 2) pos[i * 3 + 1] = -h / 2;
      }
      geo.attributes.position.needsUpdate = true;
    });
  })();

  /* ------------------------------------------------------------- main loop */
  let last = performance.now();
  let lastShownClock = '';
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    if (running) {
      state.clockMs -= dt * 1000;
      if (state.clockMs <= 0) {
        state.clockMs = 0; running = false; save(); renderClock();
        banner(state.period > 3 ? 'END OF OVERTIME' : `END OF ${ordinal(state.period)} PERIOD`);
        horn(1.4);
      }
      const txt = fmtClock(state.clockMs);
      if (txt !== lastShownClock) { lastShownClock = txt; $('clock').textContent = txt; $('clock').classList.toggle('low', state.clockMs < 60000); }
      if (Math.floor(now / 1000) % 2 === 0) save();
    }

    for (let i = updaters.length - 1; i >= 0; i--) {
      if (updaters[i](dt) === false) updaters.splice(i, 1);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  renderAll();
  // opening animation
  anime.timeline({ easing: 'easeOutExpo' })
    .add({ targets: '.topbar', translateY: [-60, 0], opacity: [0, 1], duration: 700 })
    .add({ targets: '#panel-moose', translateX: [-300, 0], opacity: [0, 1], duration: 1000 }, 100)
    .add({ targets: '#panel-leafs', translateX: [300, 0], opacity: [0, 1], duration: 1000 }, 100)
    .add({ targets: '.center', scale: [0.6, 1], opacity: [0, 1], duration: 900 }, 300)
    .add({ targets: ['.log-row', '.controls'], translateY: [60, 0], opacity: [0, 1], duration: 800, delay: anime.stagger(120) }, 500);
  requestAnimationFrame(loop);
})();
