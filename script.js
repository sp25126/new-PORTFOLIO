(() => {
  'use strict';

  const root = document.documentElement;
  const card = document.getElementById('profile-card');
  const themeButton = document.getElementById('theme-button');
  const themeLabel = document.getElementById('theme-label');
  const themeGlyph = themeButton.querySelector('.theme-glyph');
  const pinModeButton = document.getElementById('pin-mode-button');
  const pinModeLabel = document.getElementById('pin-mode-label');
  const pinLayer = document.getElementById('pin-layer');
  const pinPopover = document.getElementById('pin-popover');
  const pinForm = document.getElementById('pin-form');
  const pinNote = document.getElementById('pin-note');
  const cancelPin = document.getElementById('cancel-pin');
  const pinStatusCard = document.getElementById('pin-status-card');
  const clearPinsButton = document.getElementById('clear-pins');
  const announcer = document.getElementById('status-announcer');
  const copyEmailButton = document.getElementById('copy-email');

  const STORAGE_KEYS = {
    theme: 'saumya-profile-theme',
    pins: 'saumya-stage-review-pins'
  };

  const samplePin = {
    id: 'sample-stage-note',
    x: 78,
    y: 18,
    note: 'STAGE Live Review: Click Pin Mode to drop your own annotation anywhere on this card.',
    sample: true
  };

  let pins = [];
  let isPinMode = false;
  let draftPosition = null;
  let openPinId = null;
  let webgl = null;

  const announce = (message) => {
    announcer.textContent = '';
    window.setTimeout(() => { announcer.textContent = message; }, 20);
  };

  const safeGet = (key) => {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  };

  const safeSet = (key, value) => {
    try { window.localStorage.setItem(key, value); return true; } catch (error) { return false; }
  };

  const prefersLight = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;

  const hexToRgb = (value) => {
    const hex = value.trim().replace('#', '');
    if (hex.length !== 6) return [1, 1, 1];
    const number = Number.parseInt(hex, 16);
    return [((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255];
  };

  const initWebGL = () => {
    const canvas = document.getElementById('webgl-canvas');
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) {
      card.classList.add('webgl-fallback');
      return null;
    }

    const vertexSource = `
      attribute vec2 a_position;
      void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
    `;
    const fragmentSource = `
      precision highp float;
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform vec3 u_accent;
      uniform float u_theme;

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        vec2 p = uv - 0.5;
        p.x *= u_resolution.x / u_resolution.y;
        float time = u_time * 0.15;
        vec2 focus = vec2(0.30, -0.08);
        float radius = length(p - focus);
        float ring = exp(-abs(radius - (0.24 + sin(time) * 0.018)) * 110.0) * 0.1;
        float glow = exp(-radius * 12.0) * 0.03;
        vec3 colour = u_accent * (glow + ring);
        float alpha = (glow + ring) * mix(0.55, 0.9, u_theme);

        for (int i = 0; i < 18; i++) {
          float fi = float(i);
          float angle = fi * 2.399 + time * (0.16 + fract(fi * 0.173) * 0.12);
          float orbit = 0.12 + fract(fi * 0.71) * 0.33;
          vec2 point = focus + vec2(cos(angle), sin(angle)) * orbit;
          float particle = exp(-length(p - point) * 92.0);
          colour += u_accent * particle * 0.08;
          alpha += particle * 0.12;
        }

        float scan = sin((uv.y + time * 0.2) * 90.0) * 0.004;
        colour += u_accent * scan;
        gl_FragColor = vec4(colour, clamp(alpha, 0.0, 0.42));
      }
    `;

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        throw new Error('WebGL shader compilation failed');
      }
      return shader;
    };

    try {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('WebGL program link failed');
      gl.useProgram(program);

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      const uniforms = {
        resolution: gl.getUniformLocation(program, 'u_resolution'),
        time: gl.getUniformLocation(program, 'u_time'),
        accent: gl.getUniformLocation(program, 'u_accent'),
        theme: gl.getUniformLocation(program, 'u_theme')
      };

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.floor(rect.width * scale));
        const height = Math.max(1, Math.floor(rect.height * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      const render = (time) => {
        resize();
        const style = getComputedStyle(root);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.time, time || 0);
        gl.uniform3fv(uniforms.accent, hexToRgb(style.getPropertyValue('--accent')));
        gl.uniform1f(uniforms.theme, root.dataset.theme === 'dark' ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };

      let animationFrame = 0;
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const loop = (time) => {
        if (!document.hidden) render(time);
        animationFrame = window.requestAnimationFrame(loop);
      };

      render(0);
      if (!reduceMotion) animationFrame = window.requestAnimationFrame(loop);
      window.addEventListener('resize', resize, { passive: true });
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        window.cancelAnimationFrame(animationFrame);
        card.classList.add('webgl-fallback');
      }, false);

      return { render, resize };
    } catch (error) {
      card.classList.add('webgl-fallback');
      return null;
    }
  };

  const updateThemeControls = (theme) => {
    const isLight = theme === 'light';
    themeLabel.textContent = isLight ? 'Ascension' : 'Doomsday';
    themeGlyph.textContent = isLight ? '✦' : '◩';
    themeButton.setAttribute('aria-pressed', String(!isLight));
    themeButton.setAttribute('aria-label', isLight ? 'Switch to dark Doomsday mode' : 'Switch to light Ascension mode');
    document.querySelector('meta[name="theme-color"]').setAttribute('content', isLight ? '#f7f5f0' : '#08080b');
  };

  const setTheme = (theme) => {
    root.dataset.theme = theme;
    updateThemeControls(theme);
    if (webgl) webgl.render(0);
  };

  const getTheme = () => {
    const stored = safeGet(STORAGE_KEYS.theme);
    return stored === 'dark' || stored === 'light' ? stored : (prefersLight() ? 'light' : 'dark');
  };

  const burstRing = (x, y) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    svg.setAttribute('class', 'burst-ring');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.style.left = `${x}px`;
    svg.style.top = `${y}px`;
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '35');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '1.5');
    svg.appendChild(circle);
    document.body.appendChild(svg);
    window.setTimeout(() => svg.remove(), 520);
  };

  const switchTheme = (event) => {
    const nextTheme = root.dataset.theme === 'light' ? 'dark' : 'light';
    const rect = themeButton.getBoundingClientRect();
    const x = event && Number.isFinite(event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const y = event && Number.isFinite(event.clientY) ? event.clientY : rect.top + rect.height / 2;
    root.style.setProperty('--burst-x', `${x}px`);
    root.style.setProperty('--burst-y', `${y}px`);
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const apply = () => {
      setTheme(nextTheme);
      safeSet(STORAGE_KEYS.theme, nextTheme);
      announce(`Theme changed to ${nextTheme === 'light' ? 'Ascension' : 'Doomsday'}.`);
    };

    if (!reduceMotion) burstRing(x, y);
    if (!reduceMotion && typeof document.startViewTransition === 'function') {
      document.startViewTransition(apply);
    } else {
      apply();
    }
  };

  const normalisePin = (pin) => ({
    id: String(pin.id || `pin-${Date.now()}`),
    x: Math.min(100, Math.max(0, Number(pin.x) || 0)),
    y: Math.min(100, Math.max(0, Number(pin.y) || 0)),
    note: String(pin.note || 'Review note'),
    sample: Boolean(pin.sample)
  });

  const loadPins = () => {
    const stored = safeGet(STORAGE_KEYS.pins);
    let userPins = [];
    if (stored) {
      try { userPins = JSON.parse(stored).filter((pin) => !pin.sample).map(normalisePin); } catch (error) { userPins = []; }
    }
    pins = [samplePin, ...userPins];
  };

  const saveUserPins = () => {
    const userPins = pins.filter((pin) => !pin.sample);
    safeSet(STORAGE_KEYS.pins, JSON.stringify(userPins));
    clearPinsButton.hidden = userPins.length === 0;
  };

  const closePinOverlays = () => {
    pinPopover.hidden = true;
    pinStatusCard.hidden = true;
    openPinId = null;
    draftPosition = null;
  };

  const positionOverlay = (element, x, y) => {
    element.hidden = false;
    element.style.left = '0px';
    element.style.top = '0px';
    const cardRect = card.getBoundingClientRect();
    const maxLeft = Math.max(12, cardRect.width - element.offsetWidth - 12);
    const maxTop = Math.max(12, cardRect.height - element.offsetHeight - 12);
    const left = Math.min(maxLeft, Math.max(12, x * cardRect.width - element.offsetWidth / 2));
    const top = Math.min(maxTop, Math.max(12, y * cardRect.height + 14));
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  };

  const renderPins = () => {
    pinLayer.replaceChildren();
    pins.forEach((pin, index) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'pin-marker';
      marker.classList.toggle('active', pin.id === openPinId);
      marker.style.left = `${pin.x}%`;
      marker.style.top = `${pin.y}%`;
      marker.textContent = String(index + 1);
      marker.setAttribute('aria-label', `Open review pin ${index + 1}: ${pin.note}`);
      marker.setAttribute('aria-expanded', String(pin.id === openPinId));
      marker.addEventListener('click', (event) => {
        event.stopPropagation();
        openPin(pin);
      });
      pinLayer.appendChild(marker);
    });
  };

  const openPin = (pin) => {
    closePinOverlays();
    openPinId = pin.id;
    pinStatusCard.innerHTML = '';
    const note = document.createElement('p');
    note.textContent = pin.note;
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'delete-pin';
    deleteButton.textContent = pin.sample ? 'Keep sample note' : 'Delete pin';
    deleteButton.disabled = pin.sample;
    deleteButton.addEventListener('click', () => deletePin(pin.id));
    pinStatusCard.append(note, deleteButton);
    positionOverlay(pinStatusCard, pin.x / 100, pin.y / 100);
    renderPins();
  };

  const deletePin = (id) => {
    const target = pins.find((pin) => pin.id === id);
    if (!target || target.sample) return;
    pins = pins.filter((pin) => pin.id !== id);
    closePinOverlays();
    saveUserPins();
    renderPins();
    announce('Review pin deleted.');
  };

  const openPinComposer = (event) => {
    if (!isPinMode || event.target.closest('button, a, input, .pin-popover, .pin-note-popover')) return;
    const rect = card.getBoundingClientRect();
    closePinOverlays();
    draftPosition = {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    };
    positionOverlay(pinPopover, draftPosition.x, draftPosition.y);
    pinNote.value = '';
    window.requestAnimationFrame(() => pinNote.focus());
  };

  const togglePinMode = () => {
    isPinMode = !isPinMode;
    pinModeButton.setAttribute('aria-pressed', String(isPinMode));
    pinModeLabel.textContent = isPinMode ? 'ON' : 'OFF';
    card.classList.toggle('pin-active', isPinMode);
    if (!isPinMode) closePinOverlays();
    announce(`Pin Mode ${isPinMode ? 'on. Click anywhere on the card to add a review note.' : 'off.'}`);
  };

  const submitPin = (event) => {
    event.preventDefault();
    if (!draftPosition) return;
    const note = pinNote.value.trim() || 'Review this area.';
    pins.push({ id: `pin-${Date.now()}`, x: draftPosition.x * 100, y: draftPosition.y * 100, note, sample: false });
    saveUserPins();
    closePinOverlays();
    renderPins();
    announce('Review pin added and saved.');
  };

  const copyEmail = async () => {
    const email = copyEmailButton.dataset.email;
    try {
      await navigator.clipboard.writeText(email);
      copyEmailButton.textContent = 'Copied';
      announce('Email copied to clipboard.');
    } catch (error) {
      copyEmailButton.textContent = email;
      announce(`Email: ${email}`);
    }
    window.setTimeout(() => { copyEmailButton.textContent = 'Copy email'; }, 1800);
  };

  const handleKeyboard = (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;
    if (event.key.toLowerCase() === 't' && !typing) {
      event.preventDefault();
      switchTheme();
    }
    if (event.key === 'Escape') closePinOverlays();
  };

  themeButton.addEventListener('click', switchTheme);
  pinModeButton.addEventListener('click', togglePinMode);
  card.addEventListener('click', openPinComposer);
  pinForm.addEventListener('submit', submitPin);
  cancelPin.addEventListener('click', closePinOverlays);
  clearPinsButton.addEventListener('click', () => {
    pins = pins.filter((pin) => pin.sample);
    saveUserPins();
    closePinOverlays();
    renderPins();
    announce('Your review pins were cleared.');
  });
  copyEmailButton.addEventListener('click', copyEmail);
  document.addEventListener('keydown', handleKeyboard);
  window.addEventListener('resize', () => {
    if (!pinPopover.hidden && draftPosition) positionOverlay(pinPopover, draftPosition.x, draftPosition.y);
    if (!pinStatusCard.hidden && openPinId) {
      const pin = pins.find((entry) => entry.id === openPinId);
      if (pin) positionOverlay(pinStatusCard, pin.x / 100, pin.y / 100);
    }
  });

  webgl = initWebGL();
  setTheme(getTheme());
  loadPins();
  saveUserPins();
  renderPins();
})();
