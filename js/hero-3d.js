/* ==========================================================================
   El Punto Repostero PZO · Escena 3D ligera para el Hero (window.PRHero3D)
   --------------------------------------------------------------------------
   - Escultura minimalista inspirada en el cupcake del logo: base crema,
     glaseado fucsia brillante, corona/gema verde lima (#9ED621) y chispas +
     perlas de crema/cacao flotando en órbita lenta.
   - Optimizada para gráficos integrados (Intel UHD 620) y teléfonos:
     * powerPreference: 'low-power', pixelRatio máx 2 (1.5 en móvil)
     * Bajo conteo de polígonos y geometrías/materiales reutilizados
     * Pausa automática con IntersectionObserver, visibilitychange y
       prefers-reduced-motion
     * Manejo de webglcontextlost / webglcontextrestored + dispose() limpio
   - Fallback elegante en CSS/SVG si Three.js o WebGL no están disponibles o
     si la escena está desactivada desde el panel.
   ========================================================================== */
(function () {
  'use strict';

  var activeInstance = null;

  function renderFallback(container) {
    container.classList.add('is-fallback');
    container.innerHTML =
      '<div class="hero3d-fallback" aria-hidden="true">' +
        '<div class="hero3d-fb-halo"></div>' +
        '<svg class="hero3d-fb-svg" viewBox="0 0 280 280" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<defs>' +
            '<radialGradient id="fbFrost" cx="38%" cy="28%" r="68%">' +
              '<stop offset="0%" stop-color="#FF65AA"/>' +
              '<stop offset="55%" stop-color="#E01E76"/>' +
              '<stop offset="100%" stop-color="#A30F52"/>' +
            '</radialGradient>' +
            '<linearGradient id="fbCup" x1="0%" y1="0%" x2="100%" y2="100%">' +
              '<stop offset="0%" stop-color="#FFF6D6"/>' +
              '<stop offset="100%" stop-color="#F2D7A0"/>' +
            '</linearGradient>' +
            '<radialGradient id="fbShadow" cx="50%" cy="50%" r="50%">' +
              '<stop offset="0%" stop-color="rgba(224,30,118,0.20)"/>' +
              '<stop offset="100%" stop-color="rgba(224,30,118,0)"/>' +
            '</radialGradient>' +
          '</defs>' +
          '<ellipse cx="140" cy="234" rx="70" ry="13" fill="url(#fbShadow)"/>' +
          '<path d="M90 148h100l-15 72c-1.4 6.5-7 11-13.6 11h-42.8c-6.6 0-12.2-4.5-13.6-11L90 148z" fill="url(#fbCup)" stroke="#E3BC78" stroke-width="2"/>' +
          '<path d="M108 152l8 74M130 152l3 75M150 152l-3 75M172 152l-8 74" stroke="#E3BC78" stroke-width="1.6" stroke-opacity="0.65" stroke-linecap="round"/>' +
          '<path d="M78 148c0-18 14-30 30-31 6-24 27-41 52-41 21 0 38 11 45 28 14 4 23 16 23 30 0 18-14 30-32 30H108c-17 0-30-7-30-16z" fill="url(#fbFrost)"/>' +
          '<path d="M110 100c10-12 28-16 44-10" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" stroke-opacity="0.32"/>' +
          '<path d="M140 50c-7-10-23-5-19 8 3 9 19 19 19 19s16-10 19-19c4-13-12-18-19-8z" fill="#9ED621"/>' +
          '<g class="hero3d-fb-sprinkles">' +
            '<rect x="98" y="120" width="16" height="6" rx="3" transform="rotate(-28 98 120)" fill="#9ED621"/>' +
            '<rect x="164" y="114" width="16" height="6" rx="3" transform="rotate(24 164 114)" fill="#FFF5DA"/>' +
            '<rect x="130" y="132" width="14" height="5.5" rx="2.75" transform="rotate(14 130 132)" fill="#9ED621"/>' +
            '<circle cx="62" cy="96" r="7" fill="#FCE4EF" stroke="#E01E76" stroke-width="2"/>' +
            '<circle cx="222" cy="92" r="5.5" fill="#9ED621"/>' +
            '<circle cx="212" cy="186" r="7.5" fill="#5C3A2E" fill-opacity="0.78"/>' +
            '<circle cx="66" cy="176" r="5" fill="#E01E76" fill-opacity="0.45"/>' +
          '</g>' +
        '</svg>' +
      '</div>';
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isMobileViewport() {
    return window.innerWidth < 768;
  }

  function canUseWebGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) {
      return false;
    }
  }

  function mount(container, options) {
    destroy();
    if (!container) return null;
    options = options || {};

    var enabled = options.enabled !== false;
    var intensity = options.intensity || 'normal'; // 'soft' | 'normal' | 'no-mobile'
    var reduced = prefersReducedMotion();

    if (!enabled || (intensity === 'no-mobile' && isMobileViewport()) || !window.THREE || !canUseWebGL()) {
      renderFallback(container);
      return null;
    }

    var THREE = window.THREE;
    container.classList.remove('is-fallback');
    container.innerHTML = '<canvas class="hero3d-canvas" aria-hidden="true"></canvas>';
    var canvas = container.querySelector('canvas');

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power'
      });
    } catch (e) {
      renderFallback(container);
      return null;
    }

    var dprCap = isMobileViewport() ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    if (renderer.outputEncoding !== undefined && THREE.sRGBEncoding !== undefined) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 0.55, 6.3);
    camera.lookAt(0, 0.08, 0);

    // Iluminación de estudio limpia y ligera
    var hemi = new THREE.HemisphereLight(0xfff7fa, 0xf2d6e4, 1.05);
    scene.add(hemi);

    var keyLight = new THREE.DirectionalLight(0xfffaf2, 1.0);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    var rimLight = new THREE.DirectionalLight(0xe01e76, 0.45);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);

    var root = new THREE.Group();
    scene.add(root);

    var geometries = [];
    var materials = [];
    function trackGeo(g) { geometries.push(g); return g; }
    function trackMat(m) { materials.push(m); return m; }

    // 1. Base de cupcake (capacillo crema)
    var cup = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.94, 0.68, 1.04, 20, 1)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xfff1c9, roughness: 0.62, metalness: 0.04 }))
    );
    cup.position.y = -0.68;
    root.add(cup);

    var cupRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.94, 0.065, 10, 28)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xf7d89c, roughness: 0.55, metalness: 0.05 }))
    );
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.y = -0.16;
    root.add(cupRim);

    // 2. Glaseado fucsia brillante en 3 niveles
    var frostMat = trackMat(THREE.MeshPhysicalMaterial
      ? new THREE.MeshPhysicalMaterial({ color: 0xe01e76, roughness: 0.24, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.22 })
      : new THREE.MeshStandardMaterial({ color: 0xe01e76, roughness: 0.25, metalness: 0.06 }));

    var tier1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.75, 0.34, 14, 28)), frostMat);
    tier1.rotation.x = Math.PI / 2;
    tier1.position.y = 0.06;
    root.add(tier1);

    var tier2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.49, 0.28, 14, 24)), frostMat);
    tier2.rotation.x = Math.PI / 2;
    tier2.position.y = 0.44;
    root.add(tier2);

    var crown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 20, 16)), frostMat);
    crown.scale.set(1, 0.92, 1);
    crown.position.y = 0.72;
    root.add(crown);

    // 3. Corona/gema verde lima (guiño al corazón del logo)
    var limeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ed621, roughness: 0.28, metalness: 0.08 }));
    var topGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.24, 1)), limeMat);
    topGem.position.set(0, 1.32, 0);
    topGem.scale.set(1.05, 1.15, 0.8);
    root.add(topGem);

    // 4. Chispas incrustadas sobre el glaseado
    var sprinkleGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 8));
    var creamPearlMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff8ea, roughness: 0.3, metalness: 0.05 }));
    var cacaoMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x563428, roughness: 0.38, metalness: 0.08 }));
    var softPinkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffa6cf, roughness: 0.32, metalness: 0.05 }));

    var sprinklePositions = [
      [0.62, 0.28, 0.68, 0.5, 0.3, 0.8, limeMat],
      [-0.66, 0.24, 0.62, -0.4, 0.5, -0.7, creamPearlMat],
      [0.34, 0.68, 0.54, 0.7, 0.2, -0.5, limeMat],
      [-0.38, 0.64, 0.52, -0.6, -0.3, 0.6, softPinkMat],
      [0.08, 0.30, 0.95, 0.3, 0.8, 0.4, creamPearlMat],
      [-0.25, 0.88, 0.36, 0.9, 0.1, -0.4, limeMat],
      [0.54, 0.46, -0.58, 0.4, -0.6, 0.5, creamPearlMat],
      [-0.58, 0.42, -0.54, -0.5, 0.4, -0.5, limeMat]
    ];
    sprinklePositions.forEach(function (s) {
      var m = new THREE.Mesh(sprinkleGeo, s[6]);
      m.position.set(s[0], s[1], s[2]);
      m.rotation.set(s[3], s[4], s[5]);
      root.add(m);
    });

    // 5. Perlas y chispas en órbita lenta
    var orbitGroup = new THREE.Group();
    scene.add(orbitGroup);

    var sphereGeo = trackGeo(new THREE.SphereGeometry(0.11, 12, 10));
    var orbitItems = [];
    var orbitSpecs = [
      { r: 1.78, y: 0.55, a: 0.4, spd: 0.42, type: 'sprinkle', mat: limeMat, scale: 1.3 },
      { r: 1.95, y: -0.35, a: 1.8, spd: 0.36, type: 'pearl', mat: creamPearlMat, scale: 1.0 },
      { r: 1.65, y: 0.95, a: 3.1, spd: 0.48, type: 'pearl', mat: softPinkMat, scale: 0.9 },
      { r: 2.02, y: 0.12, a: 4.4, spd: 0.32, type: 'pearl', mat: cacaoMat, scale: 1.15 },
      { r: 1.72, y: -0.65, a: 5.5, spd: 0.40, type: 'sprinkle', mat: limeMat, scale: 1.2 },
      { r: 1.85, y: 0.72, a: 2.4, spd: 0.34, type: 'pearl', mat: cacaoMat, scale: 0.82 }
    ];
    orbitSpecs.forEach(function (o) {
      var mesh = new THREE.Mesh(o.type === 'sprinkle' ? sprinkleGeo : sphereGeo, o.mat);
      mesh.scale.setScalar(o.scale);
      mesh.position.set(Math.cos(o.a) * o.r, o.y, Math.sin(o.a) * o.r);
      mesh.rotation.set(o.a, o.a * 0.7, 0.5);
      orbitGroup.add(mesh);
      orbitItems.push({ mesh: mesh, spec: o });
    });

    function resize() {
      var w = container.clientWidth || 320;
      var h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    resize();

    // Parallax inercial suave con el puntero
    var targetX = 0, targetY = 0, curX = 0, curY = 0;
    var motionMul = intensity === 'soft' ? 0.5 : 1;
    function onPointerMove(e) {
      if (reduced) return;
      var nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      var ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      targetX = nx * 0.24 * motionMul;
      targetY = ny * 0.16 * motionMul;
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', resize, { passive: true });

    var rafId = null;
    var visible = true;
    var tabHidden = document.hidden;
    var contextLost = false;
    var t0 = performance.now();

    function renderFrame(now) {
      var dt = (now - t0) * 0.001;
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;

      root.rotation.y = dt * 0.34 * motionMul + curX;
      root.rotation.x = 0.16 + curY * 0.7;
      root.position.y = Math.sin(dt * 1.35) * 0.08 * motionMul;
      topGem.rotation.y = -dt * 0.85 * motionMul;

      for (var i = 0; i < orbitItems.length; i++) {
        var it = orbitItems[i], s = it.spec;
        var ang = s.a + dt * s.spd * motionMul;
        it.mesh.position.x = Math.cos(ang) * s.r;
        it.mesh.position.z = Math.sin(ang) * s.r;
        it.mesh.position.y = s.y + Math.sin(dt * 1.6 + s.a) * 0.1 * motionMul;
        it.mesh.rotation.x += 0.006 * motionMul;
        it.mesh.rotation.z += 0.004 * motionMul;
      }

      renderer.render(scene, camera);
    }

    function loop(now) {
      if (!visible || tabHidden || contextLost) {
        rafId = null;
        return;
      }
      renderFrame(now);
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      if (reduced) {
        renderFrame(t0);
        return;
      }
      if (!rafId && visible && !tabHidden && !contextLost) {
        rafId = requestAnimationFrame(loop);
      }
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function onVisChange() {
      tabHidden = document.hidden;
      if (tabHidden) stop(); else start();
    }
    document.addEventListener('visibilitychange', onVisChange);

    var io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) {
        visible = entries[0] ? entries[0].isIntersecting : true;
        if (visible) start(); else stop();
      }, { threshold: 0.05 });
      io.observe(container);
    }

    function onCtxLost(e) {
      e.preventDefault();
      contextLost = true;
      stop();
    }
    function onCtxRestored() {
      contextLost = false;
      start();
    }
    canvas.addEventListener('webglcontextlost', onCtxLost, false);
    canvas.addEventListener('webglcontextrestored', onCtxRestored, false);

    start();

    activeInstance = {
      destroy: function () {
        stop();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('resize', resize);
        document.removeEventListener('visibilitychange', onVisChange);
        canvas.removeEventListener('webglcontextlost', onCtxLost);
        canvas.removeEventListener('webglcontextrestored', onCtxRestored);
        if (io) io.disconnect();
        geometries.forEach(function (g) { g.dispose(); });
        materials.forEach(function (m) { m.dispose(); });
        renderer.dispose();
        activeInstance = null;
      }
    };
    return activeInstance;
  }

  function destroy() {
    if (activeInstance) activeInstance.destroy();
  }

  window.PRHero3D = { mount: mount, destroy: destroy, renderFallback: renderFallback };
})();
