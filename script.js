(() => {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const cardStage = document.getElementById('card-stage');
  const card = document.getElementById('profile-card');
  const themeButton = document.getElementById('theme-button');
  const themeLabel = document.getElementById('theme-label');
  const motionButton = document.getElementById('motion-button');
  const motionLabel = document.getElementById('motion-label');
  const motionGlyph = motionButton.querySelector('.motion-glyph');
  const themeGlyph = themeButton.querySelector('.theme-glyph');
  const soundButton = document.getElementById('sound-button');
  const soundLabel = document.getElementById('sound-label');
  const portalLoader = document.getElementById('portal-loader');
  const enterSoundBtn = document.getElementById('enter-sound');
  const enterMutedBtn = document.getElementById('enter-muted');
  const announcer = document.getElementById('status-announcer');
  const copyEmailButton = document.getElementById('copy-email');
  const copyStatus = document.getElementById('copy-status');
  const planetProgressEl = document.getElementById('planet-progress');
  const STORAGE_KEY = 'saumya-profile-theme';

  const mqMobile = window.matchMedia && window.matchMedia('(max-width: 640px)');
  const mqReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const isMobile = () => Boolean(mqMobile && mqMobile.matches);
  const isReducedMotion = () => Boolean(mqReduced && mqReduced.matches);

  const detectWebGL = () => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl', { alpha: true }) || c.getContext('experimental-webgl'));
    } catch (e) {
      return false;
    }
  };

  const hasWebGL = detectWebGL();
  if (!hasWebGL) root.classList.add('no-webgl');

  const isLowEndDevice = () => {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    return cores <= 2 || mem <= 2;
  };
  const canRunCinematic = () => hasWebGL && !isReducedMotion();

  const safeGet = (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  const safeSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) {} };
  const prefersDark = () => Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const getInitialTheme = () => (prefersDark() ? 'dark' : 'light');

  const announce = (msg) => {
    if (!announcer) return;
    announcer.textContent = '';
    window.setTimeout(() => { announcer.textContent = msg; }, 20);
  };

  const updateMotionUi = () => {
    if (!motionButton || !motionLabel || !motionGlyph) return;
    motionButton.classList.toggle('is-paused', motionPaused);
    motionButton.setAttribute('aria-pressed', String(motionPaused));
    motionButton.setAttribute('aria-label', motionPaused ? 'Resume motion' : 'Pause motion');
    motionLabel.textContent = motionPaused ? 'Resume motion' : 'Pause motion';
    motionGlyph.textContent = motionPaused ? '▶' : 'Ⅱ';
  };

  const setMotionPaused = (paused) => {
    motionPaused = paused;
    safeSet('saumya-motion-paused', String(paused));
    updateMotionUi();
    if (paused) stopLoop();
    else if (!document.hidden && canRunCinematic()) startLoop();
    announce(paused ? 'World motion paused.' : 'World motion resumed.');
  };

  let currentTheme = getInitialTheme();
  let targetMorph = currentTheme === 'light' ? 1.0 : 0.0; // 0 = Doomsday (right), 1 = Ascension (left)
  let currentMorph = targetMorph;
  let destroyProgress = 0.0;  // Doomsday: 0 = intact right planet, 1 = wholly gone in mid-card land debris
  let assembleProgress = 1.0; // Ascension: 0 = land debris floating in middle, 1 = golden-white planet rebuilt on left
  const DESTROY_DURATION_SEC = 14.0;
  const ASSEMBLE_DURATION_SEC = 8.0;
  let portalOpen = false;
  let portalMode = 0.0; // 0 = two-planet incursion preloader, 1 = full-viewport debris wave toggle
  let portalToLight = 0.0;
  let isOpeningPortal = false;
  let transitioning = false;
  let motionPaused = safeGet('saumya-motion-paused') === 'true';
  let timers = [];

  const clearTimers = () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
  };
  const later = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timers.push(id);
    return id;
  };

  /* ---------- Dual-Source Web Audio Engine (Built-in Synth + Optional profile track) ---------- */
  const createAudioEngine = () => {
    let ctx = null;
    let master = null;
    let synthBus = null;
    let padFilter = null;
    let mp3Gain = null;
    let mp3El = null;
    let mp3Probed = false;
    const trackUrl = encodeURI('SIENNA_SPIRO_-_The_End_of_the_World_(mp3.pm).m4a');
    let active = false;
    let muted = true;

    const updateSoundUi = () => {
      if (!soundButton || !soundLabel) return;
      const on = active && !muted;
      soundButton.classList.toggle('is-on', on);
      soundButton.setAttribute('aria-pressed', String(on));
      soundButton.setAttribute('aria-label', on ? 'Mute sound' : 'Turn sound on');
      soundLabel.textContent = on ? 'Sound on' : 'Sound off';
    };

    const ensureCtx = () => {
      if (ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.01;
      comp.release.value = 0.2;

      master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(comp);
      comp.connect(ctx.destination);

      synthBus = ctx.createGain();
      synthBus.gain.value = 0.85;
      synthBus.connect(master);

      // Sub-bass drone (E1 41.2 Hz beating gently)
      const subFilter = ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.value = 95;
      subFilter.Q.value = 1.2;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.24;
      subFilter.connect(subGain);
      subGain.connect(synthBus);

      [41.2, 41.55].forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.connect(subFilter);
        osc.start();
      });

      // Filtered atmospheric harmonic pad
      padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = currentTheme === 'dark' ? 240 : 520;
      padFilter.Q.value = 0.8;
      const padGain = ctx.createGain();
      padGain.gain.value = 0.08;
      padFilter.connect(padGain);
      padGain.connect(synthBus);

      [82.41, 123.47, 155.56].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i === 1 ? 'sine' : 'sawtooth';
        osc.frequency.value = freq;
        osc.connect(padFilter);
        osc.start();
      });

      mp3Gain = ctx.createGain();
      mp3Gain.gain.value = 0.0;
      mp3Gain.connect(master);
      return true;
    };

    const probeOptionalMp3 = async () => {
      if (mp3Probed && mp3El) {
        try { await mp3El.play(); return true; } catch (e) { return false; }
      }
      mp3Probed = true;
      try {
        mp3El = new Audio(trackUrl);
        mp3El.loop = true;
        mp3El.preload = 'auto';
        mp3El.volume = 0.7;
        await mp3El.play();
        if (ctx && synthBus) synthBus.gain.setTargetAtTime(0.0, ctx.currentTime, 0.45);
        return true;
      } catch (e) {
        mp3El = null;
        return false;
      }
    };

    const enable = async () => {
      const trackStarted = probeOptionalMp3();
      const hasContext = ensureCtx();
      if (!hasContext && !(await trackStarted)) return;
      if (ctx && ctx.state === 'suspended') {
        try { await ctx.resume(); } catch (e) {}
      }
      active = true;
      muted = false;
      if (ctx && master) master.gain.setTargetAtTime(0.36, ctx.currentTime, 0.35);
      updateSoundUi();
      await trackStarted;
    };

    const setMuted = (nextMuted) => {
      muted = nextMuted;
      if (ctx && master) {
        master.gain.setTargetAtTime(muted ? 0.0 : 0.36, ctx.currentTime, 0.14);
      }
      if (mp3El) {
        if (muted) mp3El.pause();
        else mp3El.play().catch(() => {});
      }
      updateSoundUi();
    };

    const toggle = async () => {
      if (!active) { await enable(); return; }
      setMuted(!muted);
    };

    const setThemeTone = (theme) => {
      if (!ctx || !padFilter) return;
      padFilter.frequency.setTargetAtTime(theme === 'dark' ? 240 : 540, ctx.currentTime, 0.35);
    };

    // Russo-style vacuum silence cut -> rupture/threshold hit
    const playImpact = (mode) => {
      if (!ctx || !active || muted) return;
      const now = ctx.currentTime;
      const silenceMs = mode === 'intro' ? 0.080 : 0.035;

      // Vacuum silence cut
      master.gain.setTargetAtTime(0.01, now, 0.01);
      master.gain.setTargetAtTime(0.36, now + silenceMs, 0.04);

      // Sub-bass punch
      const hitAt = now + silenceMs;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(mode === 'intro' ? 58 : 66, hitAt);
      osc.frequency.exponentialRampToValueAtTime(mode === 'intro' ? 28 : 34, hitAt + 0.24);
      g.gain.setValueAtTime(0.45, hitAt);
      g.gain.exponentialRampToValueAtTime(0.001, hitAt + 0.36);
      osc.connect(g);
      g.connect(master);
      osc.start(hitAt);
      osc.stop(hitAt + 0.38);

      // Ceramic crack / whoosh noise transient
      const len = Math.floor(ctx.sampleRate * 0.28);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(mode === 'ascend' ? 1400 : 880, hitAt);
      bp.frequency.exponentialRampToValueAtTime(mode === 'ascend' ? 2600 : 320, hitAt + 0.25);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, hitAt);
      ng.gain.exponentialRampToValueAtTime(0.001, hitAt + 0.26);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(master);
      noise.start(hitAt);
    };

    document.addEventListener('visibilitychange', () => {
      if (!ctx || !active || muted) return;
      master.gain.setTargetAtTime(document.hidden ? 0.0 : 0.36, ctx.currentTime, 0.15);
      if (mp3El) {
        if (document.hidden) mp3El.pause();
        else mp3El.play().catch(() => {});
      }
    });

    updateSoundUi();
    return { enable, toggle, setThemeTone, playImpact };
  };

  const audio = createAudioEngine();

  /* ---------- WebGL Quad Utility (GLSL ES 1.00 safe, ResizeObserver cached, context-loss safe) ---------- */
  const createQuadRenderer = (canvas, fragSrc, uniformNames) => {
    if (!canvas || !hasWebGL) return null;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power'
    });
    if (!gl) return null;

    const vertSrc = 'attribute vec2 a_position; void main(){ gl_Position = vec4(a_position, 0.0, 1.0); }';
    let program = null;
    let buffer = null;
    let uniforms = {};
    let lost = false;
    let width = 1;
    let height = 1;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
        gl.deleteShader(sh);
        throw new Error('Shader compile failed');
      }
      return sh;
    };

    const build = () => {
      const vs = compile(gl.VERTEX_SHADER, vertSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.detachShader(program, vs);
      gl.detachShader(program, fs);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program) || 'Program link failed');
        throw new Error('Program link failed');
      }
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      gl.useProgram(program);
      const loc = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      uniforms = {};
      uniformNames.forEach((n) => { uniforms[n] = gl.getUniformLocation(program, n); });
    };

    const resize = () => {
      if (lost) return;
      const rect = canvas.getBoundingClientRect();
      // Cap DPR at 1.0 for smooth 60fps on integrated GPUs with soft atmospheric shaders
      const dpr = isMobile() ? 0.75 : 1.0;
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    try { build(); } catch (e) { return null; }

    resize();
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
    } else {
      window.addEventListener('resize', resize, { passive: true });
    }

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      try { build(); resize(); } catch (e) { lost = true; }
    });

    const draw = (setUniforms) => {
      if (lost) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (uniforms.u_resolution) gl.uniform2f(uniforms.u_resolution, width, height);
      setUniforms(gl, uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    return { draw, resize };
  };

  /* ---------- GLSL Shared Helpers ---------- */
  const GLSL_PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

  /* ---------- Shader 1: Ambient Void (24fps grain + haze + diagonal bokeh ash) ---------- */
  const ambientFrag = GLSL_PREC + `
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_morph;

    float hash11(float p) { return fract(sin(p * 127.1) * 43758.5453123); }
    float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

    void main() {
      float aspect = u_resolution.x / max(u_resolution.y, 1.0);
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
      float dark = 1.0 - u_morph; // 1 = Doomsday, 0 = Ascension

      // Quiet atmospheric limb haze grazing opposite peripheral edges
      vec2 hazePos = mix(vec2(-0.55, 0.12), vec2(0.55, -0.05), dark);
      float haze = exp(-length(p - hazePos) * 1.65) * mix(0.14, 0.24, dark);
      vec3 hazeCol = mix(vec3(0.79, 0.59, 0.17), vec3(0.70, 0.18, 0.10), dark);

      // 3-depth-plane bokeh ash / dust along unified gravitational diagonal
      float dustA = 0.0;
      for (int i = 0; i < 16; i++) {
        float fi = float(i);
        float depth = hash11(fi * 7.3 + 0.5);
        float sx = hash11(fi * 19.1 + 2.2);
        float sy = hash11(fi * 31.7 + 4.9);
        float speed = mix(0.012, 0.038, depth);
        float dir = mix(1.0, -1.0, dark);
        float dx = fract(sx + u_time * speed * dir * 0.6) - 0.5;
        float dy = fract(sy + u_time * speed * dir * 0.35) - 0.5;
        vec2 dp = vec2(dx * aspect * 1.15, dy * 1.15);
        float softness = mix(22.0, 90.0, depth); // near = soft bokeh, far = crisp speck
        float lum = mix(0.07, 0.18, depth);
        dustA += exp(-length(p - dp) * softness) * lum;
      }
      vec3 dustCol = mix(vec3(0.78, 0.60, 0.22), vec3(0.95, 0.45, 0.24), dark);

      // 24fps luminance-weighted celluloid grain (premultiplied-safe)
      float frame24 = floor(u_time * 24.0);
      float grain = (hash21(gl_FragCoord.xy + vec2(frame24 * 17.0, frame24 * 31.0)) - 0.5);
      float grainAmp = mix(0.014, 0.024, dark);
      float grainMask = clamp(0.25 + haze * 1.6, 0.0, 1.0);

      float alpha = clamp(haze + dustA + abs(grain) * grainAmp, 0.0, 0.46);
      vec3 rgb = hazeCol * haze + dustCol * dustA + vec3(grain * grainAmp * grainMask) * alpha;
      gl_FragColor = vec4(clamp(rgb, 0.0, alpha), alpha);
    }
  `;

  /* ---------- Shader 2: Inside-Card Blurred Planet (right erosion -> mid-card drifting land -> left golden-white assembly) ---------- */
  const planetFrag = GLSL_PREC + `
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_morph;    // 0 = Doomsday (dark), 1 = Ascension (light)
    uniform float u_destroy;  // Doomsday: 0 = intact right planet, 1 = completely eroded into mid-card debris
    uniform float u_assemble; // Ascension: 0 = debris floating in middle, 1 = complete golden-white planet on left

    float hash11(float p) { return fract(sin(p * 127.1) * 43758.5453123); }

    mat2 rot(float a) {
      float c = cos(a);
      float s = sin(a);
      return mat2(c, -s, s, c);
    }

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    // Fast angular rock-shard SDF (zero atan() — ~4x faster on integrated/mobile GPUs)
    float sdLand(vec2 p, vec2 b, float seed) {
      float skew = (seed - 0.5) * 0.65;
      p.x -= p.y * skew;
      vec2 q = abs(p) - b;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    }

    void main() {
      float aspect = u_resolution.x / max(u_resolution.y, 1.0);
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      float m = clamp(u_morph, 0.0, 1.0);
      float dark = 1.0 - m;
      float dest = clamp(u_destroy, 0.0, 1.0);
      float assem = clamp(u_assemble, 0.0, 1.0);

      // Planet positions in aspect-corrected space relative to card center (0.5, 0.5)
      vec2 cardP = (uv - 0.5) * vec2(aspect, 1.0);
      vec2 rightCenter = vec2(0.32 * aspect, 0.01);
      vec2 leftCenter  = vec2(-0.31 * aspect, 0.02);
      vec2 planetCenter = mix(rightCenter, leftCenter, m);
      vec2 p = cardP - planetCenter;

      float R = 0.235;
      float d = length(p);

      // In Doomsday planet shrinks as land breaks off; in Ascension golden-white planet grows from debris
      float doomScale = max(0.02, 1.0 - dest * 0.78);
      float ascScale  = mix(0.22, 1.0, assem * (2.0 - assem));
      float Rcurr = R * mix(ascScale, doomScale, dark);
      float r2Curr = dot(p, p);

      vec3 col = vec3(0.0);
      float alpha = 0.0;

      // Render planet body
      if (r2Curr < Rcurr * Rcurr && (dark < 0.5 ? assem > 0.06 : dest < 0.985)) {
        float z = sqrt(max(Rcurr * Rcurr - r2Curr, 0.0));
        vec3 n = normalize(vec3(p, max(z, 0.0001)));

        vec3 q = n;
        q.xz = rot(u_time * 0.13 * mix(0.65, 1.0, dark) + m * 0.7) * q.xz;

        // Continental crust erosion (Doomsday) & slow coalescence (Ascension)
        float erodeNoise = 0.16 * sin(q.y * 8.5 + q.z * 3.0) + 0.09 * sin(q.z * 13.0 - q.x * 7.0);
        float erodeCoord = (n.x * 0.5 + 0.5) + erodeNoise;
        float doomCut = dest * 1.18;
        float ascCut  = (1.0 - assem) * 1.12;
        float bodyMask = dark > 0.5
          ? smoothstep(doomCut - 0.06, doomCut + 0.04, erodeCoord)
          : smoothstep(ascCut - 0.08, ascCut + 0.08, (1.0 - n.x * 0.5 - 0.5) + erodeNoise * 0.65);

        float seamEdge = dark > 0.5
          ? exp(-abs(erodeCoord - doomCut) * 26.0) * smoothstep(0.01, 0.12, dest)
          : exp(-abs(((1.0 - n.x * 0.5 - 0.5) + erodeNoise * 0.65) - ascCut) * 22.0) * smoothstep(0.02, 0.25, 1.0 - assem);

        // Diagonal tectonic cracks / golden kintsugi seams
        float warp1 = 0.06 * sin(q.y * 10.0 + q.z * 4.5);
        float warp2 = 0.05 * sin(q.x * 12.0 - q.z * 5.0);
        float f1 = abs(q.x * 0.78 + q.y * 0.62 + warp1);
        float f2 = abs(q.x * 0.42 - q.y * 0.90 + warp2);

        float crackW = mix(0.028 + (1.0 - assem) * 0.045, 0.072 + dest * 0.10, dark);
        float mainCrack = 1.0 - smoothstep(crackW * 0.28, crackW, f1);
        float branchCrack = (1.0 - smoothstep(crackW * 0.22, crackW * 0.78, f2)) * mix(0.70, 1.0, dark);
        float crack = clamp(mainCrack + branchCrack + seamEdge * 1.25, 0.0, 1.0);

        vec3 keyDir = normalize(mix(vec3(-0.55, 0.52, 0.65), vec3(0.68, 0.42, 0.58), dark));
        float ndotl = max(dot(n, keyDir), 0.0);
        float fresBase = max(1.0 - max(n.z, 0.0), 0.0001);
        float fres = fresBase * fresBase * fresBase;

        float marble = 0.5 + 0.5 * sin(q.x * 6.5 + sin(q.y * 6.0) * 1.5);
        // Doomsday: charred basalt obsidian
        vec3 darkSurf = mix(vec3(0.045, 0.035, 0.040), vec3(0.15, 0.08, 0.06), marble * 0.55 + ndotl * 0.45);
        // Ascension: hot mixed-color cooling transition (obsidian-crimson-amber-gold -> calm golden-white pearl)
        float coolT = smoothstep(0.18, 0.96, assem);
        vec3 ascHotSurf  = mix(vec3(0.18, 0.10, 0.09), vec3(0.76, 0.36, 0.18), marble * 0.65 + ndotl * 0.35);
        vec3 ascCoolSurf = mix(vec3(0.68, 0.56, 0.30), vec3(0.99, 0.95, 0.85), ndotl * 0.72 + marble * 0.28);
        vec3 lightSurf = mix(ascHotSurf, ascCoolSurf, coolT);
        vec3 baseCol = mix(lightSurf, darkSurf, dark);

        // Temperature-graded magma (Doomsday) vs cooling mixed crimson-amber-gold -> brushed gold (Ascension)
        float heat = clamp(crack * 1.1 + seamEdge * 0.85, 0.0, 1.0);
        vec3 magma = mix(vec3(0.76, 0.19, 0.09), vec3(1.0, 0.58, 0.20), smoothstep(0.12, 0.62, heat));
        magma = mix(magma, vec3(1.0, 0.90, 0.64), smoothstep(0.62, 0.96, heat));

        vec3 ascHotSeam  = mix(vec3(0.86, 0.22, 0.18), vec3(1.0, 0.64, 0.22), smoothstep(0.15, 0.75, heat));
        vec3 ascCoolSeam = mix(vec3(0.62, 0.44, 0.10), vec3(0.96, 0.84, 0.48), fres * 0.45 + heat * 0.45);
        vec3 goldVeins = mix(ascHotSeam, ascCoolSeam, coolT);
        vec3 emission = mix(goldVeins * crack * mix(1.95, 0.95, coolT), magma * crack * 2.55, dark);
        vec3 rim = mix(mix(vec3(0.96, 0.38, 0.18), vec3(0.88, 0.68, 0.24), coolT) * fres * 0.95, vec3(1.0, 0.46, 0.18) * fres * 1.35, dark);

        float edgeAA = smoothstep(Rcurr, Rcurr - 0.014, d);
        col = aces(baseCol + emission + rim);
        alpha = edgeAA * bodyMask * mix(0.88, 0.96, dark);
      } else {
        float haloFade = dark > 0.5 ? (1.0 - smoothstep(0.78, 1.0, dest)) : smoothstep(0.05, 0.55, assem);
        float halo = exp(-max(d - Rcurr, 0.0) * 14.0) * mix(0.32, 0.48, dark) * haloFade;
        vec3 haloCol = mix(vec3(0.86, 0.68, 0.24), vec3(0.96, 0.34, 0.14), dark);
        col += haloCol * halo;
        alpha += halo * 0.72;
        // Soft 2-ring celestial corona on the assembling golden-white planet
        if (dark < 0.5) {
          float ring1 = exp(-abs(d - (Rcurr + 0.045)) * 78.0) * 0.22 * assem;
          float ring2 = exp(-abs(d - (Rcurr + 0.095)) * 96.0) * 0.12 * assem;
          col += vec3(0.94, 0.76, 0.30) * (ring1 + ring2);
          alpha += (ring1 + ring2) * 0.65;
        }
      }

      // Soft gravitational tether stream connecting right planet <-> middle debris <-> left golden-white planet
      float streamY = cardP.y - sin(cardP.x * 5.0 + u_time * 0.55) * 0.032;
      float streamMask = exp(-abs(streamY) * 18.0) * smoothstep(0.46 * aspect, 0.06, abs(cardP.x));
      float streamAmp = dark > 0.5
        ? smoothstep(0.04, 0.25, dest) * (1.0 - smoothstep(0.86, 1.0, dest)) * 0.14
        : smoothstep(0.0, 0.18, 1.0 - assem) * 0.16;
      col += mix(vec3(0.96, 0.80, 0.36), vec3(0.96, 0.42, 0.16), dark) * streamMask * streamAmp;
      alpha += streamMask * streamAmp * 0.55;

      // 18 irregular continental land debris chunks drifting in the MIDDLE of the card in space
      for (int i = 0; i < 18; i++) {
        float fi = float(i);
        float seed = hash11(fi * 17.3 + 1.1);
        float ang = fi * 0.349 + (seed - 0.5) * 0.30;

        // Floating mid-card space zone (clearly centered between left & right planets)
        float bobY = sin(u_time * (0.55 + seed * 0.65) + fi * 2.3) * 0.036;
        float bobX = cos(u_time * (0.35 + seed * 0.45) + fi * 1.7) * 0.018;
        vec2 midZone = vec2((seed - 0.5) * 0.42 * aspect + bobX, (hash11(fi * 9.7 + 3.1) - 0.5) * 0.52 + bobY);

        // Origin on right planet (Doomsday) & destination on left golden-white planet (Ascension)
        vec2 rightHome = rightCenter + vec2(cos(ang), sin(ang)) * R * (0.36 + seed * 0.50);
        vec2 leftHome  = leftCenter  + vec2(cos(ang), sin(ang)) * R * (0.30 + seed * 0.52);

        // Doomsday: land peels sequentially from right planet and floats into the middle
        float birth = seed * 0.58;
        float doomT = clamp((dest - birth) / max(1.0 - birth, 0.24), 0.0, 1.0);
        float doomEase = 1.0 - (1.0 - doomT) * (1.0 - doomT);
        vec2 doomPos = mix(rightHome, midZone, doomEase);

        // Ascension: same floating mid-card land debris is drawn slowly into the golden-white planet on the left
        float absorbStart = seed * 0.48;
        float ascT = clamp((assem - absorbStart) / max(1.0 - absorbStart, 0.26), 0.0, 1.0);
        float ascEase = ascT * ascT * (3.0 - 2.0 * ascT);
        vec2 ascPos = mix(midZone, leftHome, ascEase);

        vec2 chunkCenter = mix(ascPos, doomPos, dark);

        // Zero-gravity slow tumble
        float spin = ang + u_time * (0.14 + seed * 0.18) * (mod(fi, 2.0) * 2.0 - 1.0);
        vec2 sp = rot(spin) * (cardP - chunkCenter);

        // Shrink gently right as chunks merge into the rebuilt golden-white planet
        float scaleIn = mix(1.0 - ascEase * 0.45, 0.90 + doomEase * 0.25, dark);
        vec2 sz = mix(vec2(0.017, 0.010), vec2(0.048, 0.027), seed * seed) * scaleIn;

        float sd = sdLand(sp, sz, seed);
        float sMask = smoothstep(0.005, -0.004, sd);
        float rimGlow = exp(-abs(sd) * 82.0);
        // 3D top-lit vs shadowed underside shading on each land chunk
        float shade = clamp(0.5 + (sp.y / max(sz.y, 0.005)) * 0.35 + (sp.x / max(sz.x, 0.005)) * 0.18, 0.15, 1.0);
        float innerCrack = exp(-abs(sp.x * 0.7 - sp.y * 0.5) * 140.0) * sMask;

        // Doomsday land: dark shaded basalt + glowing crack + molten edge
        vec3 doomRock = mix(vec3(0.06, 0.045, 0.045), vec3(0.26, 0.14, 0.095), shade) * sMask
                      + vec3(1.0, 0.58, 0.20) * (rimGlow * 1.15 + innerCrack * 0.85);
        // Ascension land: clearly visible mixed colors (charred obsidian/crimson/amber/gold) cooling into gold-white
        float chunkCool = smoothstep(0.15, 0.94, ascT);
        vec3 ascHotBase  = mix(vec3(0.14, 0.06, 0.08), mix(vec3(0.78, 0.20, 0.18), vec3(0.96, 0.58, 0.18), seed), shade);
        vec3 ascCoolBase = mix(vec3(0.58, 0.42, 0.14), vec3(0.94, 0.84, 0.56), shade);
        vec3 ascHotRim   = mix(vec3(1.0, 0.36, 0.20), vec3(1.0, 0.74, 0.24), seed);
        vec3 ascCoolRim  = vec3(0.84, 0.64, 0.20);
        vec3 ascRock = mix(ascHotBase, ascCoolBase, chunkCool) * sMask
                     + mix(ascHotRim, ascCoolRim, chunkCool) * (rimGlow * 1.05 + innerCrack * 0.65);
        vec3 chunkCol = mix(ascRock, doomRock, dark);

        float doomVis = smoothstep(0.0, 0.12, doomT);
        float ascVis  = (1.0 - smoothstep(0.86, 1.0, ascT));
        float appear  = mix(ascVis, doomVis, dark) * 0.98;

        col += chunkCol * appear;
        alpha += (sMask * 1.15 + rimGlow * 0.55) * appear * 0.95;
      }

      alpha = clamp(alpha, 0.0, 0.94);
      gl_FragColor = vec4(clamp(col * alpha, 0.0, alpha), alpha);
    }
  `;

  /* ---------- Shader 3: Two-Planet Incursion Preloader (NO ring halo) + Full-Viewport Debris Wave Toggle ---------- */
  const portalFrag = GLSL_PREC + `
    uniform vec2 u_resolution;
    uniform float u_time;
    uniform float u_theme;    // 0 = Ascension light bg, 1 = Doomsday dark bg
    uniform float u_progress; // 0..1 progress
    uniform float u_mode;     // 0 = incursion preloader, 1 = debris wave theme toggle
    uniform float u_to_light; // 1 = Doomsday->Ascension (R->L cooling), 0 = Ascension->Doomsday (L->R heating)

    float hash11(float p) { return fract(sin(p * 127.1) * 43758.5453123); }

    mat2 rot(float a) {
      float c = cos(a);
      float s = sin(a);
      return mat2(c, -s, s, c);
    }

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    float sdLand(vec2 p, vec2 b, float seed) {
      float angle = atan(p.y, p.x);
      float jag = 0.72 + 0.28 * sin(angle * 3.0 + seed * 6.28318) + 0.18 * sin(angle * 5.0 - seed * 9.4) + 0.08 * cos(angle * 7.0 + seed * 4.1);
      vec2 q = abs(p / max(jag, 0.42)) - b;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    }

    float fbmTrig(vec3 q) {
      float v = 0.0;
      v += 0.50 * sin(q.x * 5.2 + sin(q.y * 4.4) * 1.1 + q.z * 3.1);
      v += 0.28 * cos(q.y * 9.3 - sin(q.z * 7.8) * 1.2 + q.x * 4.7);
      v += 0.16 * sin(q.z * 16.5 + q.x * 11.2 - q.y * 8.4);
      v += 0.08 * cos(q.x * 26.0 + q.y * 19.0);
      return 0.5 + 0.5 * clamp(v * 0.68, -1.0, 1.0);
    }

    // Rich translucent glass planet (restored older version!)
    vec4 glassPlanet(vec2 p, float R, float side, float collideHeat) {
      float isDoom = step(0.0, side);
      float r2 = dot(p, p);
      if (r2 >= R * R) return vec4(0.0);

      float z = sqrt(max(R * R - r2, 0.0));
      vec3 n = normalize(vec3(p, max(z, 0.0001)));

      vec3 q = n;
      q.xz = rot(u_time * mix(0.14, -0.18, isDoom) + side * 0.9) * q.xz;

      float land = fbmTrig(q * 1.15);
      float clouds = fbmTrig(vec3(q.x * 1.6 + u_time * 0.06, q.y * 2.1, q.z * 1.4));
      float continentMask = smoothstep(0.46, 0.60, land);
      float cloudMask = smoothstep(0.56, 0.80, clouds) * 0.52;

      float f1 = abs(q.x * 0.72 + q.y * 0.69 + 0.09 * sin(q.y * 11.0 + q.z * 5.0));
      float f2 = abs(q.x * 0.36 - q.y * 0.93 + 0.07 * sin(q.x * 14.0 - q.z * 6.0));
      float facePull = smoothstep(-0.25, 0.85, n.x * (-side));
      float crackW = mix(0.018, 0.036, isDoom) * (0.65 + facePull * 1.35);
      float crack = clamp(1.0 - smoothstep(crackW * 0.28, crackW, min(f1, f2)), 0.0, 1.0);

      vec3 keyDir = normalize(vec3(-side * 0.72, 0.42, 0.62));
      float ndotl = max(dot(n, keyDir), 0.0);
      float fBase = max(1.0 - max(n.z, 0.0), 0.0001);
      float fres = fBase * fBase * fBase;
      float fresSharp = fres * fres;

      vec3 lSpec1 = normalize(vec3(-0.48, 0.58, 0.66));
      vec3 lSpec2 = normalize(vec3(-side * 0.65, 0.15, 0.74));
      float h1 = max(dot(n, normalize(lSpec1 + vec3(0.0, 0.0, 1.0))), 0.0);
      float h2 = max(dot(n, normalize(lSpec2 + vec3(0.0, 0.0, 1.0))), 0.0);
      float spec1 = h1 * h1 * h1 * h1 * h1 * h1 * h1 * h1;
      float spec2 = h2 * h2 * h2 * h2 * h2 * h2;

      vec3 angelOcean = mix(vec3(0.56, 0.46, 0.26), vec3(0.96, 0.90, 0.72), ndotl * 0.75 + 0.25);
      vec3 angelLand  = mix(vec3(0.84, 0.68, 0.34), vec3(1.0, 0.97, 0.88), ndotl * 0.68 + 0.32);
      vec3 angelSurf  = mix(angelOcean, angelLand, continentMask);
      angelSurf = mix(angelSurf, vec3(1.0, 0.98, 0.92), cloudMask * 0.65);

      vec3 doomOcean = mix(vec3(0.04, 0.02, 0.03), vec3(0.18, 0.04, 0.04), ndotl * 0.65 + 0.15);
      vec3 doomLand  = mix(vec3(0.10, 0.055, 0.05), vec3(0.32, 0.12, 0.08), ndotl * 0.72 + 0.2);
      vec3 doomSurf  = mix(doomOcean, doomLand, continentMask);
      doomSurf = mix(doomSurf, vec3(0.62, 0.20, 0.12), cloudMask * 0.42);

      vec3 surf = mix(angelSurf, doomSurf, isDoom);
      vec3 angelVein = mix(vec3(0.96, 0.78, 0.28), vec3(1.0, 0.94, 0.72), facePull);
      vec3 doomVein  = mix(vec3(0.86, 0.18, 0.12), vec3(1.0, 0.64, 0.22), facePull * 0.8 + crack * 0.2);
      vec3 veins = mix(angelVein, doomVein, isDoom) * crack * (0.75 + facePull * 1.45);

      vec3 rimCol = mix(vec3(1.0, 0.86, 0.44), vec3(1.0, 0.34, 0.16), isDoom);
      vec3 impactGlow = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.46, 0.20), isDoom) * facePull * collideHeat * 0.72;
      vec3 atmosphere = rimCol * (0.28 + 1.35 * fres + 0.95 * fresSharp);
      vec3 specCol = mix(vec3(1.0, 0.99, 0.94), vec3(1.0, 0.80, 0.62), isDoom);

      vec3 lit = surf * (0.45 + 0.70 * ndotl) + veins + impactGlow + atmosphere + specCol * (spec1 * 1.25 + spec2 * 0.45);
      float edgeAA = smoothstep(R, R - 0.008, sqrt(max(r2, 0.0)));
      float alpha = clamp(mix(0.68, 0.88, isDoom) + fres * 0.32 + spec1 * 0.4, 0.0, 0.98) * edgeAA;
      return vec4(aces(lit), alpha);
    }

    void main() {
      float aspect = u_resolution.x / max(u_resolution.y, 1.0);
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
      float prog = clamp(u_progress, 0.0, 1.0);

      // ========== MODE 1: Fast Crisp Floating Glowing Debris/Embers (NO burn blob, NO atan() lag!) ==========
      if (u_mode > 0.5) {
        float toLight = step(0.5, u_to_light); // 1 = Doomsday->Ascension (BR->TL), 0 = Ascension->Doomsday (TL->BR)
        float cardHalfW = min(0.45 * aspect, 0.40);
        float cardHalfH = 0.34;
        vec2 driftDir = normalize(toLight > 0.5 ? vec2(-0.78, 0.62) : vec2(0.78, -0.62));
        vec2 leftPlanetTarget = vec2(-0.31 * aspect, 0.02);

        vec3 dCol = vec3(0.0);
        float dAlpha = 0.0;

        // 18 fast, crisp glowing ember-shard fragments (zero atan/trig per SDF!)
        for (int i = 0; i < 18; i++) {
          float fi = float(i);
          float sx = hash11(fi * 17.3 + 0.7);
          float sy = hash11(fi * 29.1 + 3.3);
          float sSize = hash11(fi * 43.9 + 1.9);
          float sLag = hash11(fi * 11.7 + 5.1);

          vec2 spawnPos = vec2((sx - 0.5) * cardHalfW * 1.90, (sy - 0.5) * cardHalfH * 1.80);
          float spDiag = toLight > 0.5
            ? clamp(0.5 + (spawnPos.x / max(cardHalfW, 0.1)) * 0.30 - (spawnPos.y / max(cardHalfH, 0.1)) * 0.30, 0.0, 1.0)
            : clamp(0.5 - (spawnPos.x / max(cardHalfW, 0.1)) * 0.30 + (spawnPos.y / max(cardHalfH, 0.1)) * 0.30, 0.0, 1.0);
          float birth = clamp(spDiag * 0.32 + sLag * 0.34, 0.0, 0.56);
          float localT = clamp((prog - birth) / max(1.0 - birth, 0.25), 0.0, 1.0);

          float travel = (localT * localT) * (0.20 + sSize * 0.42);
          vec2 burnPos = spawnPos + driftDir * travel + vec2(sin(fi * 3.1 + localT * 3.6) * 0.032, cos(fi * 2.7 + localT * 3.2) * 0.032);
          float pullT = toLight > 0.5 ? smoothstep(0.58, 0.98, prog) : 0.0;
          vec2 chunkPos = mix(burnPos, leftPlanetTarget + vec2(sin(fi) * 0.04, cos(fi) * 0.04), pullT * pullT);

          // Fast rotated winged-ember/shard SDF (no atan!)
          vec2 sp = rot(fi * 0.85 + localT * (sx - 0.5) * 3.2) * (p - chunkPos);
          float sz = mix(0.011, 0.034, sSize * sSize);
          float ax = abs(sp.x);
          float ay = abs(sp.y);
          float wing = length(vec2(ax - sz * 0.45, ay * 1.45 - ax * 0.35)) - sz * 0.55;
          float coreMask = smoothstep(0.005, -0.004, wing);
          float glow = exp(-max(wing, 0.0) * 58.0);

          float heat = toLight > 0.5 ? (1.0 - smoothstep(0.45, 0.92, prog)) : smoothstep(0.08, 0.65, prog);
          vec3 coreCol = mix(vec3(1.0, 0.96, 0.78), vec3(1.0, 0.62, 0.18), heat);
          vec3 glowCol = mix(vec3(0.98, 0.88, 0.48), vec3(1.0, 0.48, 0.14), heat);

          float vis = smoothstep(0.0, 0.14, localT) * (1.0 - smoothstep(0.84, 1.0, prog));
          dCol += (coreCol * coreMask + glowCol * glow * 0.78) * vis;
          dAlpha = clamp(max(dAlpha, (coreMask + glow * 0.55) * vis), 0.0, 0.94);
        }

        gl_FragColor = vec4(clamp(dCol * dAlpha, 0.0, dAlpha), dAlpha);
        return;
      }

      // ========== MODE 0: Rich Older Two-Planet Incursion Preloader (NO halo circle ring) ==========
      float darkBg = step(0.5, u_theme);
      vec3 bgCol = mix(vec3(0.965, 0.953, 0.925), vec3(0.027, 0.027, 0.035), darkBg);
      float veilFade = 1.0 - smoothstep(0.45, 0.96, prog);
      float openEase = 1.0 - (1.0 - prog) * (1.0 - prog) * (1.0 - prog);

      float breathe = sin(u_time * 1.55) * 0.011;
      float sep = mix(0.168 + breathe, -0.05, clamp(prog * 1.85, 0.0, 1.0));
      float orbR = 0.185 * (1.0 + openEase * 0.20);
      float orbFade = 1.0 - smoothstep(0.48, 0.94, prog);

      vec2 centerMid = vec2(0.0, 0.025);
      vec2 leftPos  = centerMid + vec2(-sep, sin(u_time * 0.9) * 0.006);
      vec2 rightPos = centerMid + vec2( sep, -sin(u_time * 0.9) * 0.006);
      float collideHeat = 0.85 + 0.30 * sin(u_time * 2.4) + prog * 1.2;

      float ty = p.y - centerMid.y - sin(p.x * 3.6 - u_time * 1.05) * 0.008;
      float threadCore = exp(-abs(ty) * mix(165.0, 42.0, openEase)) * (1.0 + prog * 1.8);
      float threadBloom = exp(-abs(ty) * 20.0) * (0.44 + prog * 0.45);
      float gradX = smoothstep(-0.42 * aspect, 0.42 * aspect, p.x);
      vec3 angelCol = vec3(1.0, 0.89, 0.54);
      vec3 mixCol   = vec3(1.0, 0.62, 0.34);
      vec3 doomCol  = vec3(0.92, 0.20, 0.14);
      vec3 threadCol = gradX < 0.5
        ? mix(angelCol, mixCol, gradX * 2.0)
        : mix(mixCol, doomCol, (gradX - 0.5) * 2.0);

      vec3 col = bgCol * veilFade;
      float alpha = veilFade;

      float threadVis = 1.0 - smoothstep(0.68, 1.0, prog);
      col += threadCol * (threadCore * 0.95 + threadBloom * 0.50) * threadVis;
      alpha = max(alpha, clamp((threadCore + threadBloom) * threadVis * 0.92, 0.0, 1.0));

      vec4 orbA = glassPlanet(p - leftPos, orbR, -1.0, collideHeat);
      vec4 orbD = glassPlanet(p - rightPos, orbR,  1.0, collideHeat);

      float haloA = exp(-max(length(p - leftPos) - orbR, 0.0) * 9.5) * 0.34 * orbFade;
      float haloD = exp(-max(length(p - rightPos) - orbR, 0.0) * 9.5) * 0.38 * orbFade;
      col += angelCol * haloA + doomCol * haloD;

      col = mix(col, orbA.rgb, orbA.a * orbFade);
      col = mix(col, orbD.rgb, orbD.a * orbFade);
      alpha = max(alpha, max(orbA.a, orbD.a) * orbFade);

      // Tidal plasma tendrils bridging the gap between both planets
      float bridge = exp(-abs(p.x) * 24.0) * exp(-abs(p.y - centerMid.y) * 9.0);
      float tendril = exp(-abs(p.y - centerMid.y - sin(p.x * 26.0 + u_time * 3.2) * 0.032) * 65.0) * smoothstep(0.14, 0.0, abs(p.x));
      col += mix(mixCol, vec3(1.0, 0.95, 0.80), 0.45) * (bridge * 0.42 + tendril * 0.65) * threadVis;

      // 10 tiny orbiting incursion debris flecks around the collision seam
      for (int i = 0; i < 10; i++) {
        float fi = float(i);
        float s = hash11(fi * 13.7 + 2.1);
        float ang = fi * 0.628318 + u_time * (0.35 + s * 0.35);
        vec2 dp = centerMid + vec2(cos(ang) * (0.05 + s * 0.07), sin(ang) * (0.16 + s * 0.11));
        float speck = exp(-length(p - dp) * mix(95.0, 155.0, s)) * (0.55 + 0.45 * s) * threadVis;
        col += mix(angelCol, doomCol, step(0.5, s)) * speck;
      }

      float impactCore = exp(-length(p - centerMid) * 26.0) * (1.05 + openEase * 1.3);
      col += mix(mixCol, vec3(1.0, 0.98, 0.90), clamp(impactCore, 0.0, 1.0)) * impactCore * 0.92 * threadVis;
      float frontThread = exp(-abs(ty) * 180.0) * smoothstep(0.45 * aspect, 0.0, abs(p.x)) * threadVis;
      col += threadCol * frontThread * 0.72;

      alpha = clamp(alpha, 0.0, 1.0);
      gl_FragColor = vec4(clamp(aces(col), 0.0, alpha), alpha);
    }
  `;

  /* ---------- Theme Control ---------- */
  const applyThemeTokens = (theme) => {
    currentTheme = theme;
    root.dataset.theme = theme;
    const isLight = theme === 'light';
    themeLabel.textContent = isLight ? 'Ascension' : 'Doomsday';
    themeGlyph.textContent = isLight ? '\u2726' : '\u25e9';
    themeButton.setAttribute('aria-pressed', String(!isLight));
    themeButton.setAttribute('aria-label', isLight ? 'Switch to dark Doomsday mode' : 'Switch to light Ascension mode');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isLight ? '#f6f3ec' : '#070709');
    targetMorph = isLight ? 1.0 : 0.0;
    if (!isLight) {
      destroyProgress = 0.0; // start fresh Doomsday erosion cycle
    } else {
      assembleProgress = 0.0; // start fresh Ascension golden-white assembly from floating debris
    }
    audio.setThemeTone(theme);
  };

  /* ---------- Initialize Renderers (Desktop Cinematic Mode Only) ---------- */
  let ambient = null;
  let planet = null;
  let portal = null;
  let loopId = 0;
  let loopRunning = false;
  let t0 = performance.now();
  let lastFrame = t0;
  let lastAmbientDraw = 0;
  let lastPlanetDraw = 0;
  let portalProgress = 0;
  let portalRaf = 0;

  const initCinematic = () => {
    if (!canRunCinematic()) return false;
    ambient = createQuadRenderer(document.getElementById('webgl-canvas'), ambientFrag, ['u_resolution', 'u_time', 'u_morph']);
    planet = createQuadRenderer(document.getElementById('card-planet-canvas'), planetFrag, ['u_resolution', 'u_time', 'u_morph', 'u_destroy', 'u_assemble']);
    portal = createQuadRenderer(document.getElementById('portal-canvas'), portalFrag, ['u_resolution', 'u_time', 'u_theme', 'u_progress', 'u_mode', 'u_to_light']);
    if (!ambient && !planet) {
      root.classList.add('no-webgl');
      return false;
    }
    return true;
  };

  /* ---------- Live Scattered Debris Dissolve (NO straight diagonal clip-path wave!) ---------- */
  const applyDissolveStyle = (keepFrac, isDissolving) => {
    // Never slice the card with a diagonal polygon wave.
    card.style.clipPath = '';
    if (!isDissolving) {
      card.style.opacity = '';
      card.style.filter = '';
      card.style.transform = '';
      return;
    }
    const op = Math.max(0.18, Math.min(1.0, keepFrac));
    card.style.opacity = op.toFixed(3);
    card.style.filter = '';
    card.style.transform = '';
  };

  const renderSceneFrame = (now) => {
    const dt = Math.min(0.05, Math.max(0.0, (now - lastFrame) * 0.001));
    lastFrame = now;
    const elapsed = ((now - t0) * 0.001) % 3600.0;

    // Smooth exponential morph between Doomsday (0) <-> Ascension (1)
    const k = 1.0 - Math.exp(-dt * 3.8);
    currentMorph += (targetMorph - currentMorph) * k;
    const morphing = Math.abs(targetMorph - currentMorph) >= 0.001;
    if (!morphing) currentMorph = targetMorph;

    if (ambient && now - lastAmbientDraw >= 40) {
      lastAmbientDraw = now;
      ambient.draw((gl, u) => {
        gl.uniform1f(u.u_time, elapsed);
        gl.uniform1f(u.u_morph, currentMorph);
      });
    }

    // Advance Doomsday planet erosion -> crisp scattered debris drifts BR->TL across card -> auto-switch to Ascension
    if (!portalOpen && !transitioning) {
      if (currentTheme === 'dark') {
        destroyProgress = Math.min(1.0, destroyProgress + dt / DESTROY_DURATION_SEC);
        if (planetProgressEl) planetProgressEl.style.transform = `scaleX(${(1.0 - destroyProgress).toFixed(4)})`;

        // Soft dissolve with NO burn blob or diagonal slice line
        if (destroyProgress > 0.58) {
          const e = (destroyProgress - 0.58) / 0.42;
          applyDissolveStyle(1.0 - e * e * 0.82, true);
        } else {
          applyDissolveStyle(1.0, false);
        }

        // Show fast glowing debris/ember pieces drifting BR->TL right over the card
        if (portal && destroyProgress > 0.16) {
          portalLoader.classList.remove('is-hidden');
          portalLoader.classList.add('is-transitioning');
          portal.draw((gl, u) => {
            gl.uniform1f(u.u_time, elapsed);
            gl.uniform1f(u.u_theme, 1.0);
            gl.uniform1f(u.u_progress, Math.min(0.62, (destroyProgress - 0.16) / 0.84 * 0.62));
            gl.uniform1f(u.u_mode, 1.0);
            gl.uniform1f(u.u_to_light, 1.0);
          });
        }

        if (destroyProgress >= 1.0) {
          switchTheme(true);
        }
      } else {
        assembleProgress = Math.min(1.0, assembleProgress + dt / ASSEMBLE_DURATION_SEC);
        if (planetProgressEl) planetProgressEl.style.transform = `scaleX(${assembleProgress.toFixed(4)})`;
        applyDissolveStyle(1.0, false);
        if (!portalOpen) {
          portalLoader.classList.add('is-hidden');
          portalLoader.classList.remove('is-transitioning');
        }
      }
    }

    if (planet && now - lastPlanetDraw >= 33) {
      lastPlanetDraw = now;
      planet.draw((gl, u) => {
        gl.uniform1f(u.u_time, elapsed);
        gl.uniform1f(u.u_morph, currentMorph);
        gl.uniform1f(u.u_destroy, destroyProgress);
        gl.uniform1f(u.u_assemble, assembleProgress);
      });
    }

    if (portal && portalOpen) {
      portal.draw((gl, u) => {
        gl.uniform1f(u.u_time, elapsed);
        gl.uniform1f(u.u_theme, currentTheme === 'dark' ? 1.0 : 0.0);
        gl.uniform1f(u.u_progress, portalProgress);
        gl.uniform1f(u.u_mode, portalMode);
        gl.uniform1f(u.u_to_light, portalToLight);
      });
    }
  };

  const startLoop = () => {
    if (motionPaused || loopRunning || document.hidden || !canRunCinematic()) return;
    loopRunning = true;
    lastFrame = performance.now();
    const tick = (now) => {
      if (!loopRunning) return;
      renderSceneFrame(now);
      loopId = window.requestAnimationFrame(tick);
    };
    loopId = window.requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    loopRunning = false;
    if (loopId) { window.cancelAnimationFrame(loopId); loopId = 0; }
  };

  /* ---------- Preloader Orb Sequence ---------- */
  const finishIntroImmediate = () => {
    if (portalRaf) { window.cancelAnimationFrame(portalRaf); portalRaf = 0; }
    portalOpen = false;
    isOpeningPortal = false;
    portalLoader.classList.add('is-hidden');
    portalLoader.classList.remove('is-opening');
    body.classList.remove('is-loading');
    body.classList.add('has-entered');
    if (canRunCinematic()) startLoop();
  };

  const enterFromPortal = async (withSound) => {
    if (!portalOpen || isOpeningPortal) return;
    isOpeningPortal = true;
    if (withSound) await audio.enable();

    portalLoader.classList.add('is-opening');

    if (!portal || !canRunCinematic()) {
      finishIntroImmediate();
      return;
    }

    const start = performance.now();
    let cardShown = false;
    let impactFired = false;
    const dur = 1040;

    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      portalProgress = p;
      // Fire 80ms vacuum silence cut at start of Beat 3 so sub-bass lands frame-exact on collision (p = 0.38)
      if (!impactFired && p >= 0.30) {
        impactFired = true;
        audio.playImpact('intro');
      }
      // Reveal card right as the tilted seam aperture begins opening (p = 0.48)
      if (!cardShown && p >= 0.48) {
        cardShown = true;
        body.classList.remove('is-loading');
        body.classList.add('has-entered');
      }
      if (p < 1) {
        portalRaf = window.requestAnimationFrame(step);
      } else {
        portalRaf = 0;
        portalOpen = false;
        isOpeningPortal = false;
        portalLoader.classList.add('is-hidden');
        portalLoader.classList.remove('is-opening');
      }
    };
    portalRaf = window.requestAnimationFrame(step);
  };

  /* ---------- Manual / Auto Theme Switch (Debris Particle + Card Transition) ---------- */
  const switchTheme = (isAuto = false) => {
    if (transitioning) return;
    if (portalOpen && portalMode < 0.5) finishIntroImmediate();

    const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
    const toLight = nextTheme === 'light';
    const commit = () => {
      applyThemeTokens(nextTheme);
      if (!isAuto) safeSet(STORAGE_KEY, nextTheme);
      announce(`Theme changed to ${toLight ? 'Ascension' : 'Doomsday'}.`);
    };

    if (motionPaused || !canRunCinematic() || !portal) {
      commit();
      return;
    }

    transitioning = true;
    themeButton.disabled = true;
    portalMode = 1.0;
    portalToLight = toLight ? 1.0 : 0.0;
    portalProgress = 0.0;
    portalOpen = true;
    card.classList.add('is-disintegrating');
    portalLoader.classList.add('is-transitioning');
    portalLoader.classList.remove('is-hidden');
    audio.playImpact(toLight ? 'ascend' : 'doom');

    const start = performance.now();
    let flipped = false;
    const dur = 1120;

    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      portalProgress = p;

      if (p < 0.48) {
        const tA = p / 0.48;
        applyDissolveStyle(1.0 - tA * tA * 0.86, true);
      } else {
        if (!flipped) {
          flipped = true;
          commit();
        }
        const tC = (p - 0.48) / 0.52;
        const easeOut = 1.0 - (1.0 - tC) * (1.0 - tC);
        applyDissolveStyle(0.14 + 0.86 * easeOut, true);
      }

      if (p < 1) {
        portalRaf = window.requestAnimationFrame(step);
      } else {
        portalRaf = 0;
        portalOpen = false;
        portalMode = 0.0;
        applyDissolveStyle(1.0, false);
        card.classList.remove('is-disintegrating');
        portalLoader.classList.add('is-hidden');
        portalLoader.classList.remove('is-transitioning');
        transitioning = false;
        themeButton.disabled = false;
      }
    };
    portalRaf = window.requestAnimationFrame(step);
  };

  /* ---------- Copy Email (No Overflow) ---------- */
  const copyEmail = async () => {
    const email = copyEmailButton.dataset.email;
    try {
      await navigator.clipboard.writeText(email);
      copyEmailButton.textContent = 'Copied';
      if (copyStatus) copyStatus.textContent = '';
      announce('Email copied to clipboard.');
    } catch (e) {
      copyEmailButton.textContent = 'Copied?';
      if (copyStatus) copyStatus.textContent = email;
      announce(`Email: ${email}`);
    }
    window.setTimeout(() => {
      copyEmailButton.textContent = 'Copy email';
      if (copyStatus) copyStatus.textContent = '';
    }, 2400);
  };

  /* ---------- Events ---------- */
  enterSoundBtn.addEventListener('click', () => enterFromPortal(true));
  enterMutedBtn.addEventListener('click', () => enterFromPortal(false));
  themeButton.addEventListener('click', () => switchTheme(false));
  motionButton.addEventListener('click', () => setMotionPaused(!motionPaused));
  soundButton.addEventListener('click', () => audio.toggle());
  copyEmailButton.addEventListener('click', copyEmail);

  document.addEventListener('keydown', (e) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target.isContentEditable;
    if (typing) return;
    const key = e.key.toLowerCase();
    if (key === 't') { e.preventDefault(); switchTheme(false); }
    if (key === 'm') { e.preventDefault(); audio.toggle(); }
    if (key === 'p') { e.preventDefault(); setMotionPaused(!motionPaused); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else startLoop();
  });

  // Dynamically stop/resume WebGL loops when crossing the 640px mobile breakpoint
  if (mqMobile) {
    const onBreakpoint = () => {
      if (isMobile()) {
        if (canRunCinematic()) {
          if (!ambient && !planet) initCinematic();
          startLoop();
        } else {
          stopLoop();
          finishIntroImmediate();
        }
      } else if (canRunCinematic()) {
        if (!ambient && !planet) initCinematic();
        startLoop();
      }
    };
    if (mqMobile.addEventListener) mqMobile.addEventListener('change', onBreakpoint);
    else if (mqMobile.addListener) mqMobile.addListener(onBreakpoint);
  }

  // Follow live OS system theme changes automatically
  if (window.matchMedia) {
    const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = (e) => {
      if (transitioning) return;
      applyThemeTokens(e.matches ? 'dark' : 'light');
    };
    if (mqDark.addEventListener) mqDark.addEventListener('change', onSchemeChange);
    else if (mqDark.addListener) mqDark.addListener(onSchemeChange);
  }

  /* ---------- Boot ---------- */
  applyThemeTokens(currentTheme);
  updateMotionUi();

  if (!motionPaused && canRunCinematic() && initCinematic() && portal) {
    portalOpen = true;
    portalProgress = 0;
    startLoop();
    if (enterSoundBtn) enterSoundBtn.focus({ preventScroll: true });
  } else {
    finishIntroImmediate();
  }
})();
