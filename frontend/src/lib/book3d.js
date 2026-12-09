// Draws the story's book with WebGL: boards, the block of pages, leaves that bend as they turn, and a
// poster that lifts off its page. It knows nothing about films or time: draw() is told where everything is.
//
// A page is 1 wide and 1.5 high. The spine is at x = 0, the book lies on z = 0 and the reader is at +z.
// A leaf's angle is 0 lying on the right, half a turn lying on the left.

const BOARD = 0.028, OVER = 1.02, TALL = 0.768;        // the covers: how thick, how far past the pages
const FAR = 5;                                          // from the reader to the book
const REST = [0.11, -0.09];                             // a page lying open bulges a little, up from the spine
// By the spine the block of pages curves down into the binding: the higher it is, the further out that
// starts (a thick block that stopped short of the spine stood there like a wall: at the end, a gap).
const gutter = (top) => 0.08 + 0.8 * top;
// How fast a page on it comes up from the spine: by where the block starts, it's above the block.
const dipOf = (top) => Math.max(12, Math.log(top / 0.0015) / gutter(top));
// The block itself: a little under the page on it, more for a thick one, and stopping short of where the
// page comes down (its edge showed through as a line).
const blockOf = (top) => Math.max(0.001, top - 0.005 - 0.12 * top);
const edgeOf = (top) => gutter(top) + 0.1;

const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const size = (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
const turnX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const turnY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const turnZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const times = (...all) => all.reduce((a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
});
const mix = (a, b, t) => a + (b - a) * t;
const between = (a, b, t) => a.map((n, i) => mix(n, b[i], t));
const clamp = (n) => Math.max(0, Math.min(1, n));
const soft = (t) => t * t * (3 - 2 * t);

const LIGHT = `
  const vec3 L = vec3(-0.30, 0.42, 0.857);
  float lit(vec3 n) { return 0.60 + 0.47 * max(dot(n, L), 0.0); }
  float gloss(vec3 n) { return pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0); }`;

// A leaf: an arc from the spine whose angle goes evenly from uBend.x to uBend.y, so it keeps its length.
const LEAF = [`#version 300 es
  in vec2 a; uniform mat4 uView, uModel; uniform vec3 uBend; uniform float uBase, uDip;
  out vec2 v; out vec3 n;
  void main() {
    float edge = uBend.y + uBend.z * (a.y - 0.5), bend = edge - uBend.x, angle = uBend.x + bend * a.x;
    vec2 p = abs(bend) < 0.001 ? a.x * vec2(cos(angle), sin(angle)) : vec2(sin(angle) - sin(uBend.x), cos(uBend.x) - cos(angle)) / bend;
    v = a; n = mat3(uModel) * vec3(-sin(angle), uBend.z * a.x * 0.5, cos(angle));
    gl_Position = uView * uModel * vec4(p.x, 0.75 - 1.5 * a.y, p.y + uBase * (1.0 - exp(-a.x * uDip)), 1.0);
  }`, `#version 300 es
  precision highp float;
  in vec2 v; in vec3 n; uniform sampler2D uPage; uniform float uBack, uDim, uLoose, uShine; uniform vec2 uShade; out vec4 o;
  ${LIGHT}
  void main() {
    vec3 N = normalize(n) * (uBack > 0.5 ? -1.0 : 1.0);
    vec3 c = texture(uPage, vec2(mix(v.x, 1.0 - v.x, uBack), v.y)).rgb;
    if (uLoose > 0.5) {
      // Off the page: round corners, and a band of light across it.
      vec2 q = abs(v - 0.5) * vec2(1.0, 1.5) - vec2(0.5, 0.75) + 0.035;
      float d = length(max(q, 0.0)) - 0.035, a = 1.0 - smoothstep(-fwidth(d), 0.0, d);
      float band = v.x + v.y * 0.45 - uShine;
      c = c * mix(1.0, lit(N), 0.5) + vec3(1.0, 0.97, 0.9) * (exp(-band * band * 55.0) * 0.42);
      o = vec4(c * a, a);
      return;
    }
    float shade = 1.0 - uShade.y * (1.0 - smoothstep(uShade.x - 0.15, uShade.x + 0.25, v.x));
    c *= lit(N) * shade * (1.0 - 0.6 * exp(-v.x * 15.0));
    o = vec4((c + gloss(N) * 0.16 * shade) * uDim, 1.0);
  }`];

// Boards, the block of pages, and the printed cover.
const SOLID = [`#version 300 es
  in vec3 a; in vec3 b; uniform mat4 uView, uModel, uPart; out vec3 n, p; out vec2 v;
  void main() {
    vec4 q = uPart * vec4(a, 1.0);
    p = q.xyz; v = vec2(a.x, 1.0 - a.y); n = mat3(uModel) * b;
    gl_Position = uView * uModel * q;
  }`, `#version 300 es
  precision highp float;
  in vec3 n, p; in vec2 v; uniform sampler2D uPage, uFoil; uniform vec3 uColour; uniform float uKind, uDim, uGlint; out vec4 o;
  ${LIGHT}
  float noise(float x) { return fract(sin(floor(x) * 12.9898) * 43758.5453); }
  void main() {
    vec3 N = normalize(n), c = uColour;
    if (uKind > 1.5) c *= 0.80 + 0.20 * noise(p.z * 420.0);                       // the edges of the pages
    else if (uKind > 0.5) {
      c = texture(uPage, v).rgb;
      float foil = texture(uFoil, v).r, x = v.x * 0.9 + v.y * 0.55 + N.x * 1.7 - uGlint;
      c = c * lit(N) + foil * vec3(1.0, 0.92, 0.72) * pow(0.5 + 0.5 * cos(x * 4.2), 14.0) * 0.85;
      o = vec4((c + gloss(N) * 0.10) * uDim, 1.0);
      return;
    }
    o = vec4(c * lit(N) * uDim, 1.0);
  }`];

// Soft light and shadow. 0: the whole view, darker and lit by the posters. 1: the book's shadow. 2: a glow.
const HAZE = [`#version 300 es
  in vec2 a; uniform mat4 uAll; out vec2 v;
  void main() { v = a * 2.0 - 1.0; gl_Position = uAll * vec4(v, 0.0, 1.0); }`, `#version 300 es
  precision highp float;
  in vec2 v; uniform float uKind, uPower, uTall; uniform vec3 uOne, uTwo; uniform vec2 uBox; out vec4 o;
  float ball(vec2 at) { vec2 d = (v - at) * vec2(1.0, uTall); return exp(-dot(d, d) * 1.5); }
  void main() {
    if (uKind < 0.5) {
      vec3 c = uOne * ball(vec2(-0.75, 0.0)) + uTwo * ball(vec2(0.75, 0.0));
      o = vec4(c * 0.8 * uPower, 0.74 * uPower);
    } else if (uKind < 1.5) {
      vec2 d = max(abs(v) - uBox, 0.0) / (1.0 - uBox);
      o = vec4(0.0, 0.0, 0.0, uPower * pow(max(0.0, 1.0 - length(d)), 2.0));
    } else {
      float r = length(v);
      o = vec4(uOne * uPower * pow(max(0.0, 1.0 - r), 1.8), 0.0);
    }
  }`];

/** A book on this canvas, or null without WebGL 2. */
export function createBook(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;

  const program = ([vertex, fragment]) => {
    const p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 'b');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || 'The book couldn\'t be drawn');
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
    return { p, at };
  };
  const shape = (numbers, parts) => {
    const array = gl.createVertexArray(), step = parts.reduce((a, b) => a + b, 0);
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.STATIC_DRAW);
    parts.reduce((from, n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, step * 4, from * 4); return from + n; }, 0);
    return { array, count: numbers.length / step };
  };

  const leafAt = program(LEAF), solidAt = program(SOLID), hazeAt = program(HAZE);
  const strips = [], WIDE = 30, HIGH = 3;
  for (let i = 0; i < WIDE; i++) for (let j = 0; j < HIGH; j++) {
    const [x, X, y, Y] = [i / WIDE, (i + 1) / WIDE, j / HIGH, (j + 1) / HIGH];
    strips.push(x, y, x, Y, X, y, X, y, x, Y, X, Y);
  }
  const sheet = shape(strips, [2]), square = shape([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1], [2]);
  // Six faces, the top one (towards the reader) first, so it can be drawn alone as the printed cover.
  const faces = [];
  for (const [n, o, x, y] of [[[0, 0, 1], [0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 0, 1], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 1, 1], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [0, 0, 0], [1, 0, 0], [0, 0, 1]]]) {
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) faces.push(...o.map((c, k) => c + x[k] * i + y[k] * j), ...n);
  }
  const cube = shape(faces, [3, 3]);

  const sharper = gl.getExtension('EXT_texture_filter_anisotropic');
  let width = 1, height = 1, unit = 1, view = null;

  return {
    gl,

    /** Its size on the page, and how sharp to draw it. */
    resize(w, h, sharpness) {
      width = w; height = h;
      canvas.width = Math.round(w * sharpness); canvas.height = Math.round(h * sharpness);
      unit = Math.min(w * 0.455, h * 0.36);               // one page, open, in pixels
      const near = 1.5, far = 9;
      view = times(new Float32Array([(2 * FAR * unit) / w, 0, 0, 0, 0, (2 * FAR * unit) / h, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]), move(0, 0, -FAR));
    },

    texture(source) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    },

    /**
     *   open      0 shut, 1 open
     *   pose      {x, y, z: where; lean, yaw, roll: how it's turned; scale}
     *   thick     the block of pages; turned: how much of it is on the left, 0 to 1
     *   left, right    the pages lying open (left null: the inside of the cover)
     *   leaves    [{front, back, p}] in the air, the one furthest along first
     *   lift      null or {page, side (-1 left, 1 right), t, sway, shine, colour}
     *   art       {cover, foil, inside, cloth: [r, g, b]}; glint: where the light is on the foil
     *   glow      [left, right] colours
     */
    draw({ open, pose, thick, turned, left, right, leaves, lift, art, glint, glow }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const swing = open * Math.PI, hinge = thick * (1 - soft(open));
      const book = times(move(pose.x, pose.y, pose.z), turnX(pose.lean), turnY(pose.yaw), turnZ(pose.roll), size(pose.scale, pose.scale, pose.scale),
        move(-0.5 * (1 - soft(open)), 0, (-thick / 2) * (1 - open)));
      const raised = lift ? lift.t : 0, dim = 1 - 0.62 * raised;

      const haze = (kind, all, power, more = {}) => {
        gl.useProgram(hazeAt.p); gl.bindVertexArray(square.array);
        gl.uniform1f(hazeAt.at.uKind, kind); gl.uniform1f(hazeAt.at.uPower, power); gl.uniform1f(hazeAt.at.uTall, height / width);
        gl.uniformMatrix4fv(hazeAt.at.uAll, false, all);
        gl.uniform3fv(hazeAt.at.uOne, more.one || [0, 0, 0]); gl.uniform3fv(hazeAt.at.uTwo, more.two || [0, 0, 0]); gl.uniform2fv(hazeAt.at.uBox, more.box || [0, 0]);
        gl.drawArrays(gl.TRIANGLES, 0, square.count);
      };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      haze(0, size(1, 1, 1), soft(open), { one: glow[0], two: glow[1] });
      const half = mix(0.52, OVER, soft(open));
      haze(1, times(view, book, move(mix(0.52, 0, soft(open)) + 0.03, -0.07, -BOARD - 0.02), size(half + 0.3, TALL + 0.3, 1)), 0.62, { box: [(half - 0.16) / (half + 0.3), (TALL - 0.16) / (TALL + 0.3)] });

      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      const solid = (model, [x, y, z, w, h, d], kind, colour, count = cube.count) => {
        gl.uniformMatrix4fv(solidAt.at.uModel, false, model);
        gl.uniformMatrix4fv(solidAt.at.uPart, false, times(move(x, y, z), size(w, h, d)));
        gl.uniform1f(solidAt.at.uKind, kind); gl.uniform3fv(solidAt.at.uColour, colour);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      };
      gl.useProgram(solidAt.p); gl.bindVertexArray(cube.array);
      gl.uniformMatrix4fv(solidAt.at.uView, false, view);
      gl.uniform1f(solidAt.at.uDim, dim); gl.uniform1f(solidAt.at.uGlint, glint);
      gl.uniform1i(solidAt.at.uPage, 0); gl.uniform1i(solidAt.at.uFoil, 1);
      const { cloth } = art, paper = [0.97, 0.93, 0.84];
      const front = times(book, move(0, 0, hinge), turnY(-swing));
      solid(book, [0, -TALL, -BOARD, OVER, 2 * TALL, BOARD], 0, cloth);
      solid(book, [-BOARD, -TALL, -BOARD, BOARD, 2 * TALL, hinge + 2 * BOARD], 0, cloth);
      solid(front, [0, -TALL, 0, OVER, 2 * TALL, BOARD], 0, cloth);
      if (open < 0.6) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, art.foil);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, art.cover);
        solid(front, [0, -TALL, BOARD + 0.002 - 1, OVER, 2 * TALL, 1], 1, cloth, 6);
      }
      const full = thick - 0.035, rightTop = 0.004 + full * (1 - turned), leftTop = 0.004 + full * turned;
      solid(book, [edgeOf(rightTop), -0.75, 0, 1 - edgeOf(rightTop), 1.5, blockOf(rightTop)], 2, paper);
      if (leftTop > 0.012) solid(book, [-1, -0.75, 0, 1 - edgeOf(leftTop), 1.5, blockOf(leftTop)], 2, paper);

      const page = (model, [from, to, twist], base, [over, under], shade, loose) => {
        gl.uniformMatrix4fv(leafAt.at.uModel, false, model);
        gl.uniform3f(leafAt.at.uBend, from, to, twist); gl.uniform1f(leafAt.at.uBase, base); gl.uniform1f(leafAt.at.uDip, dipOf(base));
        gl.uniform1f(leafAt.at.uLoose, loose ? 1 : 0);
        for (const [texture, back, hide] of [[over, 0, gl.BACK], [under, 1, gl.FRONT]]) {
          if (!texture) continue;
          gl.cullFace(hide);
          gl.uniform1f(leafAt.at.uBack, back); gl.uniform2fv(leafAt.at.uShade, shade[back]);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.drawArrays(gl.TRIANGLES, 0, sheet.count);
        }
      };
      gl.useProgram(leafAt.p); gl.bindVertexArray(sheet.array); gl.activeTexture(gl.TEXTURE0);
      gl.uniformMatrix4fv(leafAt.at.uView, false, view); gl.uniform1i(leafAt.at.uPage, 0); gl.uniform1f(leafAt.at.uDim, dim);

      // The part by the spine turns first and the outer edge follows, the bottom corner a touch ahead.
      const flying = leaves.map(({ p, ...leaf }, i) => {
        const a = soft(clamp(p * 1.22)), b = soft(clamp((p - 0.17) / 0.83)), mid = (a + b) / 2;
        return { ...leaf, mid, base: mix(rightTop, leftTop, mid) + 0.0016 * mix(leaves.length - i, i + 1, mid),
                 bend: [mix(REST[0], Math.PI - REST[0], a), mix(REST[1], Math.PI - REST[1], b), Math.sin(Math.PI * clamp(p * 1.08)) * 0.3] };
      });
      const cast = (leaf, side) => {
        const reach = leaf ? Math.cos(leaf.mid * Math.PI) * side : -1;
        return reach > 0 ? [reach * 0.9, 0.55 * Math.sqrt(reach)] : [0.1, leaf ? 0.35 * Math.max(0, 1 + reach * 2.5) : 0];
      };
      const none = [0, 0], coverShade = open < 1 ? [Math.max(0, Math.cos(swing)), 0.6 * clamp(1.3 - open * 1.5)] : none;
      if (right) page(book, [...REST, 0], rightTop, [right, null], [flying.length ? cast(flying[flying.length - 1], 1) : coverShade, none]);
      if (left) page(book, [Math.PI - REST[0], Math.PI - REST[1], 0], leftTop, [null, left], [none, cast(flying[0], -1)]);
      else page(times(front, move(0, 0, -0.003)), [0, 0, 0], 0, [null, art.inside], [none, cast(flying[0], -1)]);
      flying.forEach((leaf, i) => {
        const near = (other) => (other ? [0.45, 0.5 * Math.exp(-Math.abs(other.mid - leaf.mid) * 7)] : none);
        page(book, leaf.bend, leaf.base, [leaf.front, leaf.back], [near(flying[i - 1]), near(flying[i + 1])]);
      });

      if (lift && raised > 0.001) {
        const wide = Math.min(width * 0.62, height * 0.3) / unit, up = 0.9, scale = wide * (1 - up / FAR);
        const onPage = times(book, move(lift.side < 0 ? -1 : 0, 0, (lift.side < 0 ? leftTop : rightTop) + 0.03));
        const inAir = times(move(0, 0.02, up), turnY(lift.sway), turnX(-lift.sway * 0.4), size(scale, scale, scale), move(-0.5, 0, 0));
        gl.disable(gl.DEPTH_TEST);
        haze(2, times(view, move(0, 0.02, up - 0.2), size(scale * 1.55, scale * 1.75, 1)), raised * 0.9, { one: lift.colour.map(c => c * 0.75 + 0.12) });
        haze(1, times(view, move(0.02, -0.06, up - 0.1), size(scale * 0.68, scale * 0.93, 1)), raised * 0.6, { box: [0.55, 0.68] });
        gl.useProgram(leafAt.p); gl.bindVertexArray(sheet.array);
        gl.uniform1f(leafAt.at.uShine, lift.shine);
        page(between(onPage, inAir, raised), [0, 0, 0], 0, [lift.page, null], [none, none], true);
      }
    },

    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
