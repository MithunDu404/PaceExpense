import { $, clamp, cssColor, easeInOut, job, lerp, motion, onLayout, onTheme, painter, range, root, view, wake } from './lib.js';

/* One light for the whole page. It sits under the horizon in the opening, travels below the fold while
   the demos play, and climbs over the edge when the phones turn to day. Scenes write to `light`; this
   file turns it into one full-screen shader. Without WebGL the CSS gradient in `.sky` is shown instead. */
export const light = { ignite: motion ? 0 : 1, open: 0, heat: 0, mid: 0, enter: 0, turn: 0, leave: 0, lean: 0, rot: 0, opening: null, rim: null };
/** Where the horizon is, in pixels: `limb` is its highest point, `R` the radius of the curve. */
export const horizon = { limb: innerHeight * 0.8, R: Math.max(innerWidth * 0.78, 560), rim: null };
const sink = () => easeInOut(range(light.open, 0.03, 0.34));
export const openingLimb = () => lerp(horizon.limb, view.h * 1.16, sink());

const FRAG = `precision highp float;
uniform vec2 uC, uSun; uniform float uH, uRad, uScale, uPow, uCorePow, uDay, uGround, uTicks, uRot, uStep, uT, uSpread, uSet;
uniform vec3 cBase, cDeep, cGlow, cCore, cGround, cEdge, dBase, dDeep, dGlow, dCore, dGround;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, uH - gl_FragCoord.y) / uScale;
  float H = uH / uScale;
  vec2 q = p - uC;
  float d = length(q), h = d - uRad, a = atan(q.x, -q.y);
  float hh = max(h, -h * .5), along = (a - uSun.x) * uRad;
  float ds = length(p - (uC + (uRad + uSun.y) * vec2(sin(uSun.x), -cos(uSun.x))));

  float day = smoothstep(0., 1., clamp(uDay * 3.4 - mix(ds / H, max(1.5 - ds / H, 0.), uSet), 0., 1.));
  day = mix(day, 1., smoothstep(.9, 1., uDay));
  vec3 base = mix(cBase, dBase, day), deep = mix(cDeep, dDeep, day), glow = mix(cGlow, dGlow, day), core = mix(cCore, dCore, day);

  float s1 = sin(along * .0041 + uT * .11 + 1.6 * sin(along * .0017 - uT * .07 + hh * .003));
  float s2 = sin(along * .0093 - uT * .09 + 1.9 * sin(along * .0031 + uT * .05 - hh * .006));
  float haze = .92 + .1 * s1 + .07 * s1 * s2;
  float wide = exp(-hh / (H * .4)) * exp(-along * along / (uSpread * uSpread * 1.9));
  float near = exp(-hh / (H * .13)) * exp(-along * along / (uSpread * uSpread * .62));
  float hot = exp(-hh / (H * .035)) * exp(-along * along / (uSpread * uSpread * .16));
  float disc = exp(-ds * ds / (H * H * .006)) + .5 * exp(-ds * ds / (H * H * .04));
  vec3 col = mix(base, deep, clamp(wide * haze * uPow, 0., .92));
  col = mix(col, glow, clamp(near * haze * uPow * .82, 0., .95));
  col = mix(col, core, clamp(hot * uPow * .7 + disc * uCorePow, 0., 1.));

  float inside = smoothstep(.8, -.8, h);
  vec3 ground = mix(mix(cEdge, cGround, smoothstep(0., -uRad * .12, h)), dGround, day);
  ground = mix(ground, glow, exp(h / (H * .05)) * exp(-along * along / (uSpread * uSpread * .5)) * .2 * uPow);
  float k = (a - uRot) / uStep, near_ = abs(fract(k + .5) - .5) * uStep * d;
  float week = step(mod(floor(k + .5) + 700., 7.), .5);
  float tick = smoothstep(1.3, .5, near_) * step(h, -12.) * step(-mix(24., 38., week), h) * uTicks;
  ground = mix(ground, mix(base, mix(cCore, vec3(.12), day), .75), tick * mix(.45, .85, week));
  col = mix(col, ground, inside * uGround);
  float line = exp(-h * h / 2.2) * exp(-along * along / (uSpread * uSpread * .9));
  col = mix(col, mix(core, glow, .35 + .4 * day), line * uGround * clamp(uPow, 0., 1.));

  col += (hash(p + fract(uT)) - .5) * 3.2 / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

const canvas = $('[data-sky]');
const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !location.search.includes('sky=soft') });

/** The same few numbers whether or not they are drawn, so the scenes can read where the horizon is. */
function state() {
    const { w, h, s: at, y } = view;
    const { opening, rim } = light;
    if (opening && rim) {
        light.mid = range(at, opening.top + opening.len, rim.top - h);
        light.enter = range(at, rim.top - h, rim.top);
        light.leave = range(at, rim.top + rim.len, rim.top + rim.len + h * 0.9);
    }
    let limb = lerp(openingLimb(), h * 1.8, range(light.mid, 0.95, 1)), pow = lerp(1, 0.42, sink()), R = horizon.R, ground = 1;
    pow = Math.max(pow, light.heat * 1.25);
    pow = lerp(pow, lerp(0.34, 0.62, light.mid), range(light.mid, 0, 0.06));
    if (light.enter > 0 && horizon.rim) {
        limb = horizon.rim.limb + Math.max(0, rim.top - y) - Math.max(0, y - rim.top - rim.len);
        R = horizon.rim.R;
        pow = lerp(0.62, 1.05, light.enter);
        ground = 1 - light.leave;
    }
    const set = root.dataset.theme === 'light', climb = easeInOut(range(light.turn, 0.3, 0.72)), rise = set ? 1 - climb : climb;
    const day = easeInOut(range(light.turn, 0.4, 0.66));
    pow *= (set ? 1 : lerp(1, 0.5, range(light.turn, 0.6, 1))) * light.ignite * (1 - light.leave);
    return {
        limb, R, pow, day, ground, set,
        sunA: light.lean * 0.16 + (light.enter > 0 ? 0 : Math.sin(light.mid * Math.PI * 2) * 0.22),
        sunH: lerp(-h * 0.02, h * 0.74, rise),
        corePow: light.enter * (1 - light.leave * 0.8) * (set
            ? lerp(0.5, 0.95, range(light.turn, 0, 0.34)) * (1 - range(light.turn, 0.6, 0.76))
            : range(light.turn, 0.24, 0.4) * lerp(0.95, 0.5, range(light.turn, 0.66, 1))),
        spread: Math.max(w * 0.42, 300),
    };
}

let ready, lost = false;
/** Settles once the sky can be drawn, or never will be. */
export const skyReady = new Promise(done => { ready = done; });
const giveUp = () => { lost = true; root.classList.remove('gl'); root.classList.add('no-gl'); ready(); };
if (gl) {
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); giveUp(); });
    const parallel = gl.getExtension('KHR_parallel_shader_compile'), program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAG]].map(([type, src]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(program, s);
        return s;
    });
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    /* Asking for any result before it is done would freeze the page for as long as the compiler takes. */
    job(() => {
        if (lost) return false;
        if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return true;
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(program), ...shaders.map(s => gl.getShaderInfoLog(s))].join(' '));
        start(program);
        ready();
        return false;
    });
} else giveUp();

function start(program) {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const at = {};
    const u = name => (at[name] ??= gl.getUniformLocation(program, name));

    let quality = Math.min(devicePixelRatio, 1.5), slow = 0, drawn = '', drawnAt = 0, across = 0, down = 0;
    root.classList.add('gl');
    onLayout(() => { across = canvas.clientWidth; down = canvas.clientHeight; });

    onTheme(() => {
        for (const [name, prop] of [['cBase', '--canvas'], ['cDeep', '--sky-deep'], ['cGlow', '--sky-glow'], ['cCore', '--sky-core'], ['cGround', '--ground'], ['cEdge', '--ground-edge'],
            ['dBase', '--day-canvas'], ['dDeep', '--day-deep'], ['dGlow', '--day-glow'], ['dCore', '--day-core'], ['dGround', '--day-ground']]) {
            gl.uniform3fv(u(name), cssColor(prop).map(v => v / 255));
        }
        drawn = '';
    });

    painter((t, dt) => {
        if (lost) return;
        const s = state();
        const alive = motion && s.pow > 0.02 && s.limb < view.h * 1.3 && s.day < 1;
        const key = [s.limb, s.R, s.pow, s.day, s.ground, s.sunA, s.sunH, s.corePow, light.rot, view.w, view.h, quality].map(v => v.toFixed(3)).join();
        /* The haze alone moves so slowly that half the frames are enough for it. */
        if (key === drawn && (!alive || t - drawnAt < 30)) return;
        drawn = key;
        drawnAt = t;
        slow = clamp(slow + (dt > 26 ? 1 : -0.5), 0, 40);
        if (slow === 40 && quality > 0.6) { quality *= 0.7; slow = 0; }
        const W = Math.round(across * quality), H = Math.round(down * quality);
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
        gl.uniform2f(u('uC'), view.w / 2, s.limb + s.R);
        gl.uniform2f(u('uSun'), s.sunA, s.sunH);
        const f = (name, v) => gl.uniform1f(u(name), v);
        f('uH', H); f('uScale', quality); f('uRad', s.R); f('uPow', s.pow); f('uCorePow', s.corePow); f('uDay', s.day); f('uSet', s.set ? 1 : 0);
        f('uGround', s.ground); f('uTicks', view.w < 760 ? 0 : light.enter * (1 - light.leave)); f('uRot', light.rot); f('uStep', horizon.rim?.tick ?? 0.05);
        f('uSpread', s.spread); f('uT', (t / 1000) % 600);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    /* The haze drifts only while the light is in view; the rest of the time a frame is drawn when something changed. */
    let running = false;
    const drift = () => {
        const live = !document.hidden && !lost && (light.mid < 0.06 || (light.enter > 0 && light.leave < 1));
        running = live;
        return live;
    };
    if (motion) painter(() => { if (!running && drift()) job(drift); });
    document.addEventListener('visibilitychange', wake);
}
