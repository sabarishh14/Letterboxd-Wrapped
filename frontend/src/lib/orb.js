// The Dunesday orb: a little world, one side green armour lit by veins of green light (Doomsday), the
// other a desert of dunes (Dune), split where the votes are. One fragment shader on a square works the
// sphere out pixel by pixel: no geometry, no library.
//
// startOrb(canvas, read) draws until the function it returns is called. Each frame it asks read() for
// {share, lean, pulse, side}:
//   share  Doomsday's part of the votes, 0 to 1: where the line between the two sides is
//   lean   -1 or 1 turns the Doomsday or the Dune side to face you; 0 lets the world turn
//   pulse  a number that changes with each vote: a ring goes out, in the colour of side (-1 or 1)
// Without WebGL it returns null, and nothing's drawn.

const VERT = `
attribute vec2 a;
varying vec2 v;
void main() { v = a * 1.25; gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform float uTime, uSpin, uEdge, uPulse, uPulseSide, uPx;

const vec3 MOSS = vec3(0.025, 0.11, 0.06);
const vec3 GREEN = vec3(0.09, 0.40, 0.21);
const vec3 GLOW = vec3(0.32, 1.0, 0.56);
const vec3 SHADE = vec3(0.55, 0.36, 0.18);
const vec3 SAND = vec3(0.95, 0.80, 0.55);
const vec3 HAZE = vec3(1.0, 0.80, 0.50);

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.02; a *= 0.5; } return s; }

// From the viewer's frame to the world's own: its axis tilted towards us, then turned about it.
vec3 world(vec3 n) {
  float ct = cos(0.38), st = sin(0.38);
  n = vec3(n.x, ct * n.y - st * n.z, st * n.y + ct * n.z);
  float c = cos(uSpin), s = sin(uSpin);
  return vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
}
// Below 0, Doomsday's side. Along x, so the area each side covers is its share of the votes.
float edge(vec3 q) { return q.x - uEdge + 0.1 * (fbm(q * 2.6 + vec3(0.0, uTime * 0.05, 0.0)) - 0.5); }

vec3 doom(vec3 q, vec3 n, vec3 l) {
  vec3 base = mix(MOSS, GREEN, 0.3 + 0.55 * fbm(q * 7.0));
  vec2 g = vec2(atan(q.z, q.x) * 2.6, asin(clamp(q.y, -1.0, 1.0)) * 3.4);
  g.x += floor(g.y) * 0.5;                                     // plates laid like bricks
  vec2 f = abs(fract(g) - 0.5);
  base *= 1.0 - 0.5 * smoothstep(0.45, 0.49, max(f.x, f.y));
  float ridge = 1.0 - abs(2.0 * fbm(q * 3.0 + vec3(uTime * 0.06, 0.0, -uTime * 0.04)) - 1.0);
  float vein = pow(ridge, 16.0);
  vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
  vec3 col = base * (0.28 + 0.95 * max(dot(n, l), 0.0)) + pow(max(dot(n, h), 0.0), 36.0) * vec3(0.7, 1.0, 0.8) * 0.8;
  return col + GLOW * vein * (0.75 + 0.35 * sin(uTime * 2.2 + q.y * 7.0));
}

vec3 dune(vec3 q, vec3 n, vec3 l) {
  float ph = fract((q.y * 0.8 + q.z * 0.6) * 8.0 + fbm(q * 2.1) * 4.5);
  float up = step(ph, 0.8);                                    // a long gentle face, then a short steep one
  float h = mix((1.0 - ph) / 0.2, ph / 0.8, up);
  float light = mix(0.5, 1.0, up) * (0.4 + 0.6 * h);
  vec3 base = mix(SHADE, SAND, clamp(0.25 + 0.55 * light + 0.35 * (fbm(q * 1.5 + 3.0) - 0.4), 0.0, 1.0));
  return base * (0.34 + 0.85 * max(dot(n, l), 0.0));
}

void main() {
  float r = length(v);
  vec3 l = normalize(vec3(-0.55, 0.65, 0.75));
  // The air around it, in the colour of the side at that edge, and a ring going out after a vote.
  vec3 rimQ = world(vec3(v / max(r, 0.001), 0.0));
  vec3 airCol = mix(GLOW, HAZE, step(0.0, edge(rimQ)));
  float air = exp(-max(r - 1.0, 0.0) * 15.0) * 0.5;
  float ring = step(0.001, uPulse) * exp(-pow((r - 1.0 - uPulse * 0.22) * 38.0, 2.0)) * (1.0 - uPulse);
  vec3 outside = airCol * air + mix(GLOW, HAZE, uPulseSide) * ring;
  float outA = clamp(max(air, ring), 0.0, 1.0);
  if (r >= 1.0) { gl_FragColor = vec4(outside, outA); return; }

  vec3 n = vec3(v, sqrt(1.0 - r * r));
  vec3 q = world(n);
  float e = edge(q);
  vec3 col = e < 0.0 ? doom(q, n, l) : dune(q, n, l);
  vec3 own = mix(GLOW, HAZE, step(0.0, e));
  float seam = exp(-abs(e) * 55.0);
  float sparks = step(0.93, noise(q * 38.0 + uTime * 1.5)) * exp(-abs(e) * 16.0);
  col += vec3(1.0, 0.96, 0.78) * seam * 0.9 + own * sparks * 0.8;
  col += own * pow(1.0 - n.z, 2.5) * 0.45;                    // lit from behind at the rim
  float a = smoothstep(1.0, 1.0 - 1.5 * uPx, r);
  gl_FragColor = vec4(col * a + outside * (1.0 - a), a + outA * (1.0 - a));
}`;

function build(gl) {
  const shader = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

const TURN = Math.PI * 2;

export function startOrb(canvas, read) {
  const gl = canvas?.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  const program = gl && build(gl);
  if (!program) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['uTime', 'uSpin', 'uEdge', 'uPulse', 'uPulseSide', 'uPx'].map(n => [n, gl.getUniformLocation(program, n)]));

  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let spin = -0.9, edgeAt = 0, pulse = 0, pulseSide = 0, lastPulse = null, time = 0;
  let last = performance.now(), raf = 0, seen = true, gone = false;

  // Turned by hand: dragged sideways with a finger or the mouse (up and down still scrolls the page),
  // and let go, it keeps turning a moment.
  let held = false, heldX = 0, heldAt = 0, flung = 0;
  const grab = (e) => {
    held = true; heldX = e.clientX; heldAt = performance.now(); flung = 0;
    canvas.setPointerCapture?.(e.pointerId);
    canvas.classList.add('held');
  };
  const drag = (e) => {
    if (!held) return;
    const now = performance.now(), turn = -(e.clientX - heldX) * Math.PI / (0.8 * canvas.clientWidth);
    spin += turn;
    flung = Math.max(-12, Math.min(12, 0.6 * flung + 0.4 * turn / (Math.max(8, now - heldAt) / 1000)));
    heldX = e.clientX; heldAt = now;
  };
  const drop = () => {
    if (!held) return;
    held = false;
    canvas.classList.remove('held');
    if (still || performance.now() - heldAt > 120) flung = 0;    // held still before letting go
  };
  canvas.addEventListener('pointerdown', grab);
  canvas.addEventListener('pointermove', drag);
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(end, drop);

  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { share = 0.5, lean = 0, pulse: p = 0, side = 0 } = read() || {};
    if (lastPulse === null) lastPulse = p;
    if (p !== lastPulse) { lastPulse = p; pulse = 0.001; pulseSide = side > 0 ? 1 : 0; }
    if (pulse > 0 && (pulse += dt / 0.9) >= 1) pulse = 0;
    edgeAt += (2 * share - 1 - edgeAt) * Math.min(1, dt * 2.5);
    if (held) {
      // where the hand has it
    } else if (Math.abs(flung) > 0.05) {
      spin += flung * dt;
      flung *= Math.exp(-dt * 2.2);
    } else if (lean) {
      const off = ((((lean < 0 ? -1 : 1) * Math.PI / 2 - spin) % TURN) + TURN * 1.5) % TURN - Math.PI;
      spin += off * Math.min(1, dt * 3.5);
    } else if (!still) spin += dt * 0.3;
    if (!still) time += dt;

    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    if (canvas.width !== w || canvas.height !== w) canvas.width = canvas.height = w;    // a new one is 300 by 150
    gl.viewport(0, 0, w, w);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uSpin, spin);
    gl.uniform1f(u.uEdge, edgeAt);
    gl.uniform1f(u.uPulse, pulse);
    gl.uniform1f(u.uPulseSide, pulseSide);
    gl.uniform1f(u.uPx, 2.5 / w);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (seen && !document.hidden && !gone) raf = requestAnimationFrame(frame);
  };
  const go = () => { if (!raf && seen && !document.hidden && !gone) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  // Only while it can be seen: not off screen, not in a tab in the background.
  const watch = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; go(); }) : null;
  watch?.observe(canvas);
  document.addEventListener('visibilitychange', go);
  canvas.addEventListener('webglcontextlost', () => { gone = true; });
  go();
  return () => {
    gone = true;
    cancelAnimationFrame(raf);
    watch?.disconnect();
    document.removeEventListener('visibilitychange', go);
    gl.getExtension('WEBGL_lose_context')?.loseContext();   // a page has only so many: give it back now
  };
}
