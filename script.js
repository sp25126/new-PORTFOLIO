(() => {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const card = document.getElementById('profile-card');
  const themeButton = document.getElementById('theme-button');
  const themeLabel = document.getElementById('theme-label');
  const themeGlyph = themeButton.querySelector('.theme-glyph');
  const portalLoader = document.getElementById('portal-loader');
  const portalLabel = document.getElementById('portal-label');
  const enterProfile = document.getElementById('enter-profile');
  const announcer = document.getElementById('status-announcer');
  const copyEmailButton = document.getElementById('copy-email');
  const STORAGE_KEY = 'saumya-profile-theme';
  let ambient = null;
  let portal = null;
  let transitioning = false;

  const announce = (message) => {
    announcer.textContent = '';
    window.setTimeout(() => { announcer.textContent = message; }, 20);
  };

  const safeGet = (key) => {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  };

  const safeSet = (key, value) => {
    try { window.localStorage.setItem(key, value); } catch (error) { /* Storage is optional. */ }
  };

  const prefersLight = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  const getTheme = () => {
    const stored = safeGet(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : (prefersLight() ? 'light' : 'dark');
  };

  const hexToRgb = (value) => {
    const hex = value.trim().replace('#', '');
    if (hex.length !== 6) return [1, 1, 1];
    const number = Number.parseInt(hex, 16);
    return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255];
  };

  const updateThemeControls = (theme) => {
    const isLight = theme === 'light';
    themeLabel.textContent = isLight ? 'Ascension' : 'Doomsday';
    themeGlyph.textContent = isLight ? '\u2726' : '\u25e9';
    themeButton.setAttribute('aria-pressed', String(!isLight));
    themeButton.setAttribute('aria-label', isLight ? 'Switch to dark Doomsday mode' : 'Switch to light Ascension mode');
    document.querySelector('meta[name="theme-color"]').setAttribute('content', isLight ? '#f7f5f0' : '#08080b');
  };

  const setTheme = (theme) => {
    root.dataset.theme = theme;
    updateThemeControls(theme);
    if (ambient) ambient.render(0);
  };

  const createProgram = (gl, vertexSource, fragmentSource) => {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Shader compilation failed');
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Program link failed');
    return program;
  };

  const createCanvasRenderer = (canvas, fragmentSource, setup) => {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const vertexSource = 'attribute vec2 a_position; void main(){ gl_Position = vec4(a_position, 0.0, 1.0); }';
    try {
      const program = createProgram(gl, vertexSource, fragmentSource);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      gl.useProgram(program);
      const position = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      const uniforms = {};
      ['u_resolution', 'u_time', 'u_accent', 'u_theme', 'u_origin', 'u_progress', 'u_mode'].forEach((name) => { uniforms[name] = gl.getUniformLocation(program, name); });

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.max(1, Math.floor(rect.width * scale));
        const height = Math.max(1, Math.floor(rect.height * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      const render = (time = 0, values = {}) => {
        resize();
        const style = getComputedStyle(root);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uniforms.u_resolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.u_time, time);
        gl.uniform3fv(uniforms.u_accent, hexToRgb(style.getPropertyValue('--accent')));
        gl.uniform1f(uniforms.u_theme, root.dataset.theme === 'dark' ? 1 : 0);
        if (uniforms.u_origin) gl.uniform2f(uniforms.u_origin, values.originX ?? 0.5, values.originY ?? 0.5);
        if (uniforms.u_progress) gl.uniform1f(uniforms.u_progress, values.progress ?? 1);
        if (uniforms.u_mode) gl.uniform1f(uniforms.u_mode, values.mode ?? 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };

      const api = { gl, canvas, resize, render, uniforms, setup: setup || (() => {}) };
      api.setup(api);
      return api;
    } catch (error) {
      return null;
    }
  };

  const ambientFragment = `
    precision highp float;
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform vec3 u_accent;
    uniform float u_theme;
    void main() {
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      vec2 p = uv - 0.5;
      p.x *= u_resolution.x / u_resolution.y;
      float time = u_time * 0.00016;
      vec2 world = vec2(0.30, -0.04);
      float phase = fract(time * 0.35);
      float orbit = length(p - world);
      float shell = exp(-abs(orbit - 0.22) * 105.0) * 0.14;
      float cracks = 0.0;
      for (int i = 0; i < 7; i++) {
        float angle = float(i) * 0.92 + 0.25;
        vec2 ray = vec2(cos(angle), sin(angle));
        float line = abs(dot(p - world, vec2(-ray.y, ray.x)));
        float along = dot(p - world, ray);
        cracks += exp(-line * 180.0) * smoothstep(0.22, 0.02, abs(along)) * 0.026;
      }
      float alpha = shell + cracks;
      vec3 colour = u_accent * alpha;
      for (int i = 0; i < 22; i++) {
        float fi = float(i);
        float seed = fract(sin(fi * 91.73) * 43758.5);
        float fall = fract(phase + seed);
        float side = mix(-0.62, 0.62, step(0.48, seed));
        vec2 start = world + vec2(side * 0.25, -0.05 + seed * 0.12);
        vec2 target = start + vec2(side > 0.0 ? 0.68 : -0.46, fall * fall * 0.72 - 0.12);
        vec2 point = u_theme > 0.5 ? target : mix(target, world + vec2(seed * 0.2 - 0.1, seed * 0.18 - 0.09), smoothstep(0.05, 0.92, fall));
        float particle = exp(-length(p - point) * 170.0) * 0.28;
        colour += u_accent * particle;
        alpha += particle;
      }
      gl_FragColor = vec4(colour, clamp(alpha, 0.0, 0.34));
    }
  `;

  const portalFragment = `
    precision highp float;
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform vec3 u_accent;
    uniform float u_theme;
    uniform vec2 u_origin;
    uniform float u_progress;
    uniform float u_mode;
    vec2 curve(float t) {
      vec2 start = u_origin - 0.5;
      start.x *= u_resolution.x / u_resolution.y;
      vec2 end = vec2(0.0, 0.0);
      vec2 middle = mix(start, end, 0.46) + vec2(0.12 * sin(t * 3.14), 0.18);
      return mix(mix(start, middle, t), mix(middle, end, t), t);
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      vec2 p = uv - 0.5;
      p.x *= u_resolution.x / u_resolution.y;
      float pulse = 0.5 + 0.5 * sin(u_time * 0.0018);
      float orb = abs(length(p) - (0.18 + pulse * 0.008));
      float orbLine = exp(-orb * 115.0) * 0.3;
      float cracks = 0.0;
      for (int i = 0; i < 9; i++) {
        float angle = float(i) * 0.73 + 0.4;
        vec2 ray = vec2(cos(angle), sin(angle));
        float line = abs(dot(p, vec2(-ray.y, ray.x)));
        float along = dot(p, ray);
        cracks += exp(-line * 190.0) * smoothstep(0.18, 0.02, abs(along)) * 0.04;
      }
      float filament = 0.0;
      for (int i = 0; i < 28; i++) {
        float t = float(i) / 27.0;
        vec2 point = curve(t);
        filament += exp(-length(p - point) * 150.0) * smoothstep(u_progress + 0.04, u_progress - 0.04, t) * 0.16;
      }
      vec3 colour = u_accent * (orbLine + cracks + filament);
      float alpha = orbLine + cracks + filament;
      gl_FragColor = vec4(colour, clamp(alpha, 0.0, 0.58));
    }
  `;

  const initAmbient = () => {
    const renderer = createCanvasRenderer(document.getElementById('webgl-canvas'), ambientFragment);
    if (!renderer) return null;
    let frame = 0;
    const tick = (time) => {
      if (!document.hidden) renderer.render(time);
      frame = window.requestAnimationFrame(tick);
    };
    if (!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) frame = window.requestAnimationFrame(tick);
    window.addEventListener('resize', renderer.resize, { passive: true });
    return { render: renderer.render, stop: () => window.cancelAnimationFrame(frame) };
  };

  const initPortal = () => {
    const renderer = createCanvasRenderer(document.getElementById('portal-canvas'), portalFragment);
    if (!renderer) return null;
    return {
      playIntro(done) {
        const start = performance.now();
        const draw = (time) => {
          const progress = Math.min(1, (time - start) / 1300);
          renderer.render(time, { originX: 0.5, originY: 0.5, progress, mode: 0 });
          if (progress < 1) window.requestAnimationFrame(draw); else done();
        };
        window.requestAnimationFrame(draw);
      },
      playTransition(x, y, done) {
        const start = performance.now();
        portalLoader.classList.add('is-transitioning');
        const draw = (time) => {
          const progress = Math.min(1, (time - start) / 900);
          renderer.render(time, { originX: x / window.innerWidth, originY: y / window.innerHeight, progress, mode: 1 });
          if (progress < 1) window.requestAnimationFrame(draw); else done();
        };
        window.requestAnimationFrame(draw);
      }
    };
  };

  const finishIntro = () => {
    portalLoader.classList.add('is-hidden');
    body.classList.remove('is-loading');
    body.classList.add('has-entered');
    portalLabel.textContent = 'Profile ready';
  };

  const switchTheme = (event) => {
    if (transitioning) return;
    const nextTheme = root.dataset.theme === 'light' ? 'dark' : 'light';
    const rect = themeButton.getBoundingClientRect();
    const x = event && Number.isFinite(event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const y = event && Number.isFinite(event.clientY) ? event.clientY : rect.top + rect.height / 2;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const apply = () => { setTheme(nextTheme); safeSet(STORAGE_KEY, nextTheme); announce(`Theme changed to ${nextTheme === 'light' ? 'Ascension' : 'Doomsday'}.`); };

    transitioning = true;
    themeButton.disabled = true;
    if (portal && !reduceMotion) {
      portalLoader.classList.remove('is-hidden');
      portal.playTransition(x, y, () => {
        apply();
        window.setTimeout(() => { portalLoader.classList.add('is-hidden'); portalLoader.classList.remove('is-transitioning'); transitioning = false; themeButton.disabled = false; }, 220);
      });
    } else {
      apply();
      transitioning = false;
      themeButton.disabled = false;
    }
  };

  const copyEmail = async () => {
    const email = copyEmailButton.dataset.email;
    try { await navigator.clipboard.writeText(email); copyEmailButton.textContent = 'Copied'; announce('Email copied to clipboard.'); }
    catch (error) { copyEmailButton.textContent = email; announce(`Email: ${email}`); }
    window.setTimeout(() => { copyEmailButton.textContent = 'Copy email'; }, 1800);
  };

  const skipTransition = () => {
    if (transitioning) return;
    portalLoader.classList.add('is-hidden');
    body.classList.remove('is-loading');
    body.classList.add('has-entered');
  };

  themeButton.addEventListener('click', switchTheme);
  enterProfile.addEventListener('click', skipTransition);
  copyEmailButton.addEventListener('click', copyEmail);
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target.isContentEditable;
    if (event.key.toLowerCase() === 't' && !typing) { event.preventDefault(); switchTheme(); }
    if (event.key === 'Escape') skipTransition();
  });

  setTheme(getTheme());
  ambient = initAmbient();
  portal = initPortal();
  if (portal && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    portal.playIntro(finishIntro);
  } else {
    window.setTimeout(finishIntro, 180);
  }
})();
