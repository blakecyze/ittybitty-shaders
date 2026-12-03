// @ts-check
/**
 * ittybitty/wrap
 *
 * Heat seen through a false-colour camera. A smooth field of heat rises from
 * the edges of the canvas, as rings, soft streaks or broad bands, and every
 * level of heat has its own colour, so each ripple becomes a run of violet
 * and olive, green, red and cyan, or a whole rainbow. Moving grain sits over
 * it like film.
 *
 * Heat is smooth, so it is worked out on a coarse grid and filtered up;
 * colour and grain stay at full resolution.
 *
 * https://ittybitty.dev/shaders/wrap (MIT)
 */
import { mount, gradient } from './runtime.js';

/**
 * @typedef {object} WrapOptions
 * @property {'arcs' | 'ribbons' | 'rainbow'} look Rings rising from two edges, soft streaks along a diagonal, or broad bands from two corners.
 * @property {'violet' | 'lime' | 'prism' | 'custom'} palette The run of colours heat is read through, from cold to hot.
 * @property {import('./runtime.js').Gradient} colors Custom palette, from cold (the background) to hot.
 * @property {number} speed How fast the heat moves.
 * @property {number} heat How hot it runs; higher reaches further up the palette.
 * @property {number} scale Size of the rings and streaks.
 * @property {number} turn Turns where the heat comes from, in degrees.
 * @property {number} warp How much the heat bends and folds.
 * @property {number} grain Strength of the moving film grain.
 * @property {boolean} mirror A second source on the opposite side.
 */

/** @type {WrapOptions} */
export const defaults = {
  look: 'arcs',
  palette: 'violet',
  colors: [
    [0, '#1c1c1c'],
    [0.3, '#4d44c4'],
    [0.5, '#6aa0b0'],
    [0.7, '#557a1c'],
    [1, '#c2efe4'],
  ],
  speed: 1,
  heat: 1,
  scale: 1,
  turn: 0,
  warp: 0,
  grain: 1,
  mirror: true,
};

/** Entries in each palette. */
const WRAP_LUT = 64;

/**
 * Palettes from cold (the empty background) to hot, 64 sRGB colours each, packed as hex.
 * @type {Record<Exclude<WrapOptions['palette'], 'custom'>, string>}
 */
const WRAP_PALETTES = {
  violet:
    '1c1c1c1e1d1f1f1e23211e28221f2d2420332621382823402b24482e275231295c342b67372d713a2f7b3d3286413592' +
    '44399f493dac4d41ba5148c75552ce595dd15c67d55f70d66177cd627fc46687c9698dd96d99e170a6d76fa6c16b9ead' +
    '699a9b6698886495756190625e8a515a8542588035557b2655781c597b1f5d8128618632668b3a6a90436e964c739b56' +
    '78a1607ca66c81ac7686b2818ab78b8fbd9694c3a298c9ac9dceb6a1d2c0a4d7c8a8dbd1abdfd9afe3e0c5ebebfffeff',
  lime:
    '1c1c1c1e1f1e20221e22271f232b1f25301f2735202a3b212d4322314b22355324395a253d6026406626416c26417026' +
    '407426417926447d28487e294c792a51742a58722b63702d706f2f7e6c328c69349b6539aa6140b85d42cb5841dc5447' +
    'd85655ca5b64bf5e74b86287b0659ba66ab09d6fc29574d38e78e2897dee8885f68b8efa8f97fb92a1fc96acfd9bb5fe' +
    'a0bffea4c8fea9d1feafdcfeb1e6fdaae7fa9ee0f693dcf289daee80d9ea76d7e66bd4e15fd0dc51cad741c4d030bcc9',
  prism:
    '1c1c1c1d1d1d1f1f1f221f1f251f1f291f202d2021312523342a263b2928452828502a2b5a2d2d6432307038337e3d36' +
    '8d41389d4539ae4a39bc5339c05f38ba6a38ad73389e7b3a8f7a3e8173447376496684505a93544ba5553bb4582dba64' +
    '25b77424ae832ba4922f9ca42996b42591c0298ccd2c86d92d81e4317fed3682f13a87f23e8bf3428ef34492f44794f4' +
    '4a97f54d9bf653a1f65ca8f565b0f570b7f879c1fa84c8fc8fc7fd98c7fe9ccffe9bd9fe9be1fe9ee9fea2f2fea7f9ff',
};

/**
 * Each look's shape of heat. The options above adjust these.
 * form: 0 rings, 1 streaks. Rings sit at even steps of log distance from a
 * point past the edge (focus, density), bend up at their ends (bend), fade by
 * depth between them and by spread and taper overall, over a haze (glow:
 * strength, spread, taper). Streaks are stretched blobs along a lane
 * (streak: length, lane, scatter, thickness). mirror: strength, extra reach,
 * turn in degrees, phase in rings.
 */
const WRAP_LOOKS = {
  arcs: { form: 0, angle: 0, intensity: 0.946, density: 9.26, focus: 0.57, bend: 2.88, depth: 1, spread: 0.181, taper: 1.46, shape: 1.27, offset: 0, glow: [0.62, 0.122, 0.46], reach: 0, warp: 0, softness: 0, mirror: [0.95, 0.01, 0, 0.17], streak: [0.35, 0.2, 0.12, 0.07] },
  ribbons: { form: 1, angle: 28, intensity: 1.1, density: 9.26, focus: 0.57, bend: 2.88, depth: 1, spread: 0.181, taper: 1.46, shape: 1.27, offset: 0, glow: [0.12, 0.3, 0.3], reach: 0, warp: 0.3, softness: 0, mirror: [0.8, 0.1, 0, 0.17], streak: [0.22, 0.22, 0.14, 0.055] },
  rainbow: { form: 0, angle: 192, intensity: 0.97, density: 11.05, focus: 1.137, bend: -0.74, depth: 0.7, spread: 0.136, taper: 0.33, shape: 3, offset: 0.22, glow: [0, 0.122, 0.46], reach: 0, warp: 0, softness: 0, mirror: [0.91, 0.204, 20.3, 0], streak: [0.35, 0.2, 0.12, 0.07] },
};

/** Rows in the heat grid, whatever the canvas size. */
const WRAP_ROWS = 330;

const WRAP_VERTEX = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// The heat pass. Texel j sits on canvas pixel j * uFieldStep, one past each
// edge, so the colour pass always interpolates and never clamps at an edge.
const WRAP_HEAT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;  // the canvas, in pixels
uniform float uFieldStep;  // canvas pixels between texels
uniform float uTime;
uniform float uIntensity;
uniform float uDensity;
uniform float uFocus;
uniform float uBend;
uniform float uDepth;
uniform float uSpread;
uniform float uTaper;
uniform float uShape;
uniform float uOffset;
uniform vec3 uGlow;     // strength, spread, taper
uniform vec2 uDir;      // unit vector from the centre towards the source
uniform float uReach;
uniform float uWarp;
uniform float uSoftness;
uniform vec4 uMirror;   // on, strength, extra reach, phase in rings
uniform vec2 uDir2;     // the second source's direction
uniform float uForm;    // 0 rings, 1 streaks
uniform vec4 uStreak;   // length, lane, scatter, thickness
uniform float uScale;   // larger draws everything bigger

float hash12(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float noise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + 1.0), f.x), f.y);
}

// Heat from one source on the edge that dir points at. p is in canvas
// heights with y down; edge is the distance from the centre to that edge.
float heat(vec2 p, vec2 mid, vec2 dir, float reach, float t) {
  float aspect = 2.0 * mid.x;
  float edge = min(0.5 / max(abs(dir.y), 1e-3), 0.5 * aspect / max(abs(dir.x), 1e-3));
  vec2 v = p - mid;
  // Source frame: u across the edge, e the distance in from it.
  float u = dot(v, vec2(-dir.y, dir.x));
  float e = edge + reach - dot(v, dir);
  // Scale works in the source frame, so the rings stay anchored to their edge.
  u /= uScale;
  e /= uScale;
  // Slow, large bends, so rings fold without breaking up. Skipped when off.
  if (uWarp > 0.0) {
    vec2 w = vec2(noise(vec2(u, e) * 2.3 + vec2(t * 0.35, 1.7)), noise(vec2(u, e) * 2.3 + vec2(4.1, -t * 0.3))) - 0.5;
    u += uWarp * w.x;
    e += uWarp * w.y;
  }
  if (uForm > 0.5) {
    // Streaks: one soft, stretched blob per cell along the edge, each with its
    // own length, line, thickness and heat, all sliding slowly along it.
    float cell = uStreak.x;
    float x = u / cell + t * 0.09;
    float id = floor(x);
    float h = 0.0;
    // Four cells each way: a streak further than that adds under 1e-3, so no seam shows.
    for (int i = -4; i <= 4; i++) {
      float c = id + float(i);
      float dx = (x - c - hash11(c * 1.37 + 0.5)) * cell;
      // Long and thin, so streaks read as smears rather than round blobs.
      float len = cell * mix(0.6, 1.4, hash11(c * 2.11 + 3.1));
      // Each streak sways across the edge on its own slow cycle.
      float lane = uStreak.y + uStreak.z * (hash11(c * 3.07 + 7.3) - 0.5) * 2.0 + 0.025 * sin(t * 0.9 + 6.2831853 * hash11(c * 9.1 + 2.3));
      float th = uStreak.w * mix(0.6, 1.3, hash11(c * 5.03 + 1.9));
      float de = e - lane - 0.15 * dx * (hash11(c * 7.7 + 4.4) - 0.5);
      h += mix(0.55, 1.05, hash11(c * 4.21 + 9.7)) * exp(-dx * dx / (len * len) - de * de / (th * th));
    }
    float ein0 = max(e, 0.0);
    float haze = uGlow.x * exp(-(ein0 * ein0 + u * u * uGlow.z * uGlow.z) / (uGlow.y * uGlow.y));
    return haze + (1.0 - haze) * (1.0 - exp(-2.4 * h));
  }
  // Out of reach of both the rings and the haze (each under 1e-4): no heat,
  // so the log, cosine and powers below are skipped across most of the canvas.
  float ein = max(e, 0.0);
  float eo = ein - uOffset;
  float reachEnv = (eo * eo + u * u * uTaper * uTaper) / (uSpread * uSpread);
  float reachGlow = (ein * ein + u * u * uGlow.z * uGlow.z) / (uGlow.y * uGlow.y);
  if (reachEnv > 5.0 && pow(reachEnv, uShape) > 9.3 && (uGlow.x == 0.0 || reachGlow > 9.3)) return 0.0;
  // Rings sit at even steps of log distance from a point past the edge, so
  // they crowd together towards it and all drift there at one pace. k is the
  // local ring frequency: where rings crowd closer than the blur, they melt.
  float d = max(uFocus + e - uBend * u * u, 1e-3);
  float k = uDensity / d;
  float ring = 0.5 + 0.5 * cos(6.2831853 * (uDensity * log(d) + t * 0.18)) * exp(-19.739 * uSoftness * uSoftness * k * k);
  ring = 1.0 - uDepth * (1.0 - ring);
  float env = exp(-pow(reachEnv, uShape));
  float glow = uGlow.x * exp(-reachGlow);
  return glow + (1.0 - glow) * env * ring;
}

out vec4 fragColor;

void main() {
  vec2 fc = (gl_FragCoord.xy - 0.5) * uFieldStep;
  float aspect = uResolution.x / uResolution.y;
  vec2 p = vec2(fc.x / uResolution.y, 1.0 - fc.y / uResolution.y);
  vec2 mid = vec2(0.5 * aspect, 0.5);
  float f = heat(p, mid, uDir, uReach, uTime);
  // The second source runs out of step, so the two never pulse together.
  if (uMirror.x > 0.5) f = max(f, uMirror.y * heat(p, mid, uDir2, uReach + uMirror.z, uTime + uMirror.w / 0.18));
  fragColor = vec4(f * uIntensity, 0.0, 0.0, 1.0);
}`;

export const fragment = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uGrain;
uniform sampler2D uField;   // heat, from the low-resolution pass
uniform vec2 uFieldSize;    // its size in texels
uniform float uFieldStep;   // canvas pixels between its texels
uniform sampler2D uNoise;   // 256 x 256: grain in red; the palette along the first row in green, blue, alpha
uniform vec2 uJump;         // this frame's offset into the grain, in texels
uniform float uCustom;      // 1 to read heat through the custom stops instead
uniform vec4 uStop0, uStop1, uStop2, uStop3, uStop4, uStop5; // OKLab colour, position
uniform float uStopCount;   // stops in use; unused stops repeat the last, so the blend needs no count

out vec4 fragColor;

// The custom palette: piecewise-linear through up to six OKLab stops, unrolled.
vec3 stops(float x) {
  vec3 c = uStop0.rgb;
  c = mix(c, uStop1.rgb, clamp((x - uStop0.a) / max(uStop1.a - uStop0.a, 1e-4), 0.0, 1.0));
  c = mix(c, uStop2.rgb, clamp((x - uStop1.a) / max(uStop2.a - uStop1.a, 1e-4), 0.0, 1.0));
  c = mix(c, uStop3.rgb, clamp((x - uStop2.a) / max(uStop3.a - uStop2.a, 1e-4), 0.0, 1.0));
  c = mix(c, uStop4.rgb, clamp((x - uStop3.a) / max(uStop4.a - uStop3.a, 1e-4), 0.0, 1.0));
  c = mix(c, uStop5.rgb, clamp((x - uStop4.a) / max(uStop5.a - uStop4.a, 1e-4), 0.0, 1.0));
  return c;
}

vec3 oklabToSrgb(vec3 lab) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * lab;
  vec3 c = max(mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * (lms * lms * lms), 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  float f = texture(uField, (gl_FragCoord.xy / uFieldStep + 0.5) / uFieldSize).r;
  vec3 colour = uCustom > 0.5
    ? oklabToSrgb(stops(clamp(f, 0.0, 1.0)))
    : texture(uNoise, vec2((clamp(f, 0.0, 1.0) * ${WRAP_LUT - 1}.0 + 0.5) / 256.0, 0.5 / 256.0)).gba;
  // Film grain: grey, two thirds of a CSS pixel across, new every frame. The
  // texture's bilinear filter does the smoothing between grains.
  float g = texture(uNoise, (gl_FragCoord.xy / max(1.0, 0.67 * uPixelRatio) + uJump) / 256.0).r - 0.5;
  // It sits like a soft-light layer: faint in the shadows, strongest in mid-tones.
  float l = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour += g * uGrain * (6.4 + 78.0 * l * (1.0 - l)) / 255.0;
  fragColor = vec4(colour, 1.0);
}
`;

/**
 * Which learned palette the texture holds, so it is only uploaded again when it changes.
 * A custom palette is blended in the shader from its stops instead.
 * @param {WrapOptions} o
 */
function wrapPaletteKey(o) {
  return o.palette === 'custom' ? 'violet' : o.palette;
}

/** @param {WrapOptions} o */
function wrapHeatUniforms(o) {
  const k = WRAP_LOOKS[o.look] ?? WRAP_LOOKS.arcs;
  const a = ((k.angle + o.turn) * Math.PI) / 180;
  const a2 = ((k.angle + o.turn + 180 + k.mirror[2]) * Math.PI) / 180;
  return {
    uIntensity: k.intensity * o.heat,
    uDensity: k.density,
    uFocus: k.focus,
    uBend: k.bend,
    uDepth: k.depth,
    uSpread: k.spread,
    uTaper: k.taper,
    uShape: k.shape,
    uOffset: k.offset,
    uGlow: k.glow,
    uDir: [Math.sin(a), Math.cos(a)],
    uReach: k.reach,
    uWarp: k.warp + o.warp,
    uSoftness: k.softness,
    uMirror: [o.mirror ? 1 : 0, k.mirror[0], k.mirror[1], k.mirror[3]],
    uDir2: [Math.sin(a2), Math.cos(a2)],
    uForm: k.form,
    uStreak: k.streak,
    uScale: o.scale,
  };
}

/**
 * The heat pass and the grain-and-palette texture, on texture units 0 and 1.
 * Heat is kept as half floats where the device can render to them, and as
 * 8 bits otherwise, which bands very slightly.
 * @param {import('./runtime.js').Context} ctx
 */
function wrapHeatPass(ctx) {
  const { gl, canvas } = ctx;
  const units = { field: ctx.textureUnit(0), noise: ctx.textureUnit(1) };
  const float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  /** @type {WebGLProgram | null} */ let program = null;
  /** @type {WebGLTexture | null} */ let field = null;
  /** @type {WebGLFramebuffer | null} */ let target = null;
  /** @type {WebGLTexture | null} */ let noise = null;
  /** @type {Record<string, WebGLUniformLocation | null>} */ let at = {};
  /** @type {Record<string, number | number[]>} */ let values = {};
  let stale = true;
  let width = 0;
  let height = 0;
  let palette = '';
  // Reused every frame, so the frame hook allocates nothing.
  const jump = [0, 0];
  const res = [0, 0];
  const size = [0, 0];
  // Grain in red, fixed random values; the palette rides along the first row.
  const texels = new Uint8Array(256 * 256 * 4);
  let seed = 0x9e3779b9;
  for (let i = 0; i < 256 * 256; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    texels[i * 4] = seed & 255;
  }

  /** @param {number} unit @param {number} filter @param {number} wrap */
  const texture = (unit, filter, wrap) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };

  /** @param {WrapOptions} o */
  const fill = (o) => {
    const hex = o.palette === 'custom' ? WRAP_PALETTES.violet : WRAP_PALETTES[o.palette] ?? WRAP_PALETTES.violet;
    for (let i = 0; i < WRAP_LUT; i++) {
      for (let c = 0; c < 3; c++) texels[i * 4 + 1 + c] = parseInt(hex.slice(i * 6 + c * 2, i * 6 + c * 2 + 2), 16);
    }
    gl.activeTexture(gl.TEXTURE0 + units.noise);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, texels, 0);
    palette = wrapPaletteKey(o);
  };

  const build = () => {
    noise = texture(units.noise, gl.LINEAR, gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels);
    palette = '';
    ctx.sampler('uNoise', units.noise);
    ctx.sampler('uField', units.field);
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    program = gl.createProgram();
    if (!vs || !fs || !program) return void (program = null);
    gl.shaderSource(vs, WRAP_VERTEX);
    gl.compileShader(vs);
    gl.shaderSource(fs, WRAP_HEAT);
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`ittybitty: heat pass failed to link\n${gl.getProgramInfoLog(program)}`);
    }
    at = {};
    width = height = 0;
    stale = true;
  };

  /** @param {WebGLProgram} p @param {string} name @param {number | number[]} v */
  const send = (p, name, v) => {
    const loc = name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name));
    if (!loc) return;
    if (typeof v === 'number') gl.uniform1f(loc, v);
    else if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
    else gl.uniform4f(loc, v[0], v[1], v[2], v[3]);
  };

  build();

  return {
    /** @param {WrapOptions} o */
    update(o) {
      values = wrapHeatUniforms(o);
      stale = true;
      if (wrapPaletteKey(o) !== palette && noise) fill(o);
    },
    /** @param {number} _dt @param {number} time */
    frame(_dt, time) {
      // A new stretch of the grain every 60th of a second.
      const n = Math.floor(time * 60);
      jump[0] = Math.imul(n, 0x9e3779b1) >>> 24;
      jump[1] = Math.imul(n ^ 0x5bd1e995, 0x85ebca6b) >>> 24;
      ctx.uniform('uJump', jump);
      if (!program) return;
      const step = Math.max(1, canvas.height / WRAP_ROWS);
      const w = Math.ceil(canvas.width / step) + 1;
      const h = Math.ceil(canvas.height / step) + 1;
      if (w !== width || h !== height) {
        width = w;
        height = h;
        if (field) gl.deleteTexture(field);
        if (target) gl.deleteFramebuffer(target);
        field = texture(units.field, gl.LINEAR, gl.CLAMP_TO_EDGE);
        if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        target = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0);
        const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (!complete) return;
      }
      const effect = gl.getParameter(gl.CURRENT_PROGRAM);
      const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.useProgram(program);
      if (stale) {
        for (const name in values) send(program, name, values[name]);
        stale = false;
      }
      res[0] = canvas.width;
      res[1] = canvas.height;
      size[0] = w;
      size[1] = h;
      send(program, 'uResolution', res);
      send(program, 'uFieldStep', step);
      send(program, 'uTime', time);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(effect);
      gl.activeTexture(gl.TEXTURE0 + units.field);
      gl.bindTexture(gl.TEXTURE_2D, field);
      gl.activeTexture(gl.TEXTURE0 + units.noise);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      ctx.uniform('uFieldSize', size);
      ctx.uniform('uFieldStep', step);
    },
    restore() {
      program = field = target = noise = null;
      build();
      palette = '';
      stale = true;
      const o = /** @type {WrapOptions | undefined} */ (ctx.options?.());
      if (o) fill(o);
    },
    destroy() {
      if (program) gl.deleteProgram(program);
      for (const t of [field, noise]) if (t) gl.deleteTexture(t);
      if (target) gl.deleteFramebuffer(target);
    },
  };
}

/** @type {import('./runtime.js').EffectSpec<WrapOptions>} */
export const spec = {
  defaults,
  fragment,
  time: 2.71,
  dpr: 2,
  speed: (o) => o.speed,
  attach: wrapHeatPass,
  update(o) {
    return { uGrain: o.grain, uCustom: o.palette === 'custom', ...gradient(o.colors) };
  },
};

/**
 * @param {HTMLCanvasElement} canvas Sized with CSS.
 * @param {Partial<WrapOptions> & import('./runtime.js').RuntimeOptions} [options]
 */
export function wrap(canvas, options = {}) {
  return mount(canvas, spec, { ...defaults, ...options });
}
