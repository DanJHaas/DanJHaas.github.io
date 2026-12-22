/* Home page: the pointer is a lamp over the bench photo, and the oscilloscope is on.
   Move to change its frequency and amplitude, click to change its waveform. */
(async () => {
  const hero = document.querySelector(".hero"), img = hero.querySelector(".hero-photo");
  try { await img.decode(); } catch (e) { return; }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  img.after(canvas);

  const gl = shade(canvas, img, `
    uniform vec2 scale, offset, lamp, size;
    uniform mat3 toScreen;
    uniform float time, freq, amp, shapeA, shapeB, blend, bench, scope;
    float wave(float x, float s) {
      float p = fract(x);
      if (s < .5) return sin(x * 6.28318);
      if (s < 1.5) return clamp(sin(x * 6.28318) * 14., -1., 1.);
      if (s < 2.5) return abs(p * 4. - 2.) - 1.;
      return p < .94 ? p / .47 - 1. : 1. - (p - .94) / .03;
    }
    float sig(float x) { return mix(wave(x, shapeA), wave(x, shapeB), blend) * amp; }
    void main() {
      vec2 q = uv * scale + offset;
      vec3 photo = texture2D(tex, q).rgb;
      float lum = dot(photo, vec3(.3, .59, .11));
      vec3 night = mix(photo, lum * vec3(.32, .62, 1.), .72) * .5;
      vec2 d = (uv - lamp) * size / min(max(size.x, size.y * .9), size.y * 1.7);
      float l = exp(-dot(d, d) * 9.);
      vec3 c = mix(night, photo * 1.12, l) * bench;

      vec3 h = toScreen * vec3(q, 1.);
      vec2 s = h.xy / h.z;
      vec2 e = (s - .5) * vec2(1.4, 1.);
      c += photo * vec3(1., .78, .32) * scope * .5 * exp(-dot(e, e) * 1.6);

      vec2 edge = smoothstep(vec2(0.), vec2(.012), s) * smoothstep(vec2(0.), vec2(.016), 1. - s);
      float inside = edge.x * edge.y;
      if (inside > 0.) {
        vec2 grid = abs(fract(s * vec2(10., 8.)) - .5);
        float lines = smoothstep(.46, .5, max(grid.x, grid.y));
        float axis = smoothstep(.008, .0, min(abs(s.x - .5), abs(s.y - .5)));
        vec3 lcd = vec3(.004, .03, .07) + vec3(.12, .3, .48) * (lines * .35 + axis * .5);
        // distance to the nearest piece of the trace, built from short segments
        float dist = 1.;
        vec2 prev = vec2(0.);
        for (int i = 0; i <= 32; i++) {
          float sx = s.x + (float(i) - 16.) * .004;
          vec2 cur = vec2(sx, .5 - sig((sx - .5) * freq + time * .35) * .36);
          if (i > 0) {
            vec2 pa = s - prev, ba = cur - prev;
            dist = min(dist, length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)));
          }
          prev = cur;
        }
        lcd += vec3(1., .8, .25) * (smoothstep(.016, .006, dist) + .5 * exp(-dist * 26.));
        c = mix(c, mix(photo * .25, lcd, scope), inside);
      }
      if (q.y < 0.) c = vec3(0., .1216, .2471);
      gl_FragColor = vec4(c, 1.);
    }`);
  if (!gl) { canvas.remove(); return; }

  // Corners of the oscilloscope screen in the photo (TL, TR, BR, BL), mapped to a unit square.
  const Q = [[1691.7,149.3],[1982,130.7],[2005,339.3],[1725,377.3]].map(([x, y]) => [x / 4000, y / 2252]);
  const toScreen = (() => {
    const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]] = Q;
    const dx1 = x1-x2, dx2 = x3-x2, sx = x0-x1+x2-x3, dy1 = y1-y2, dy2 = y3-y2, sy = y0-y1+y2-y3;
    const D = dx1*dy2 - dx2*dy1, g = (sx*dy2 - dx2*sy) / D, h = (dx1*sy - sx*dy1) / D;
    const a = x1-x0+g*x1, b = x3-x0+h*x3, c = x0, d = y1-y0+g*y1, e = y3-y0+h*y3, f = y0;
    // inverse (adjugate) in column-major order
    return new Float32Array([e-f*h, f*g-d, d*h-e*g, c*h-b, a-c*g, b*g-a*h, b*f-c*e, c*d-a*f, a*e-b*d]);
  })();

  let seen = false;
  try { seen = sessionStorage.getItem("bench-on"); sessionStorage.setItem("bench-on", "1"); } catch (e) {}
  const skip = still || seen, ratio = 4000 / 2252;
  let shapeA = 0, shapeB = 0, blend = 1, freq = 3, amp = .8, moved = false;
  const lamp = [.5, .3], to = [.5, .3];
  const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  function render(t) {
    const W = hero.clientWidth, H = hero.clientHeight, narrow = W < 760;
    const top = narrow ? 58 : 0;
    const pw = Math.max(W, (H - top) * ratio) * (narrow ? 1 : 1.16), ph = pw / ratio;
    const left = Math.min(0, Math.max(W - pw, W * (narrow ? .5 : .47) - pw * .462));
    // power-on: scope first, then the bench lights
    const flick = t < .55 && Math.sin(t * 70) > .2 ? .5 : 1;
    gl.draw({
      scale: [W / pw, H / ph], offset: [-left / pw, -top / ph], size: [W, H], lamp, toScreen,
      time: still ? 0 : t, freq, amp, shapeA, shapeB, blend,
      scope: skip ? 1 : ease((t - .15) / .4) * flick, bench: skip ? 1 : .04 + .96 * ease((t - .75) / 1.1)
    });
  }

  addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    const b = hero.getBoundingClientRect();
    moved = true; to[0] = (e.clientX - b.left) / b.width; to[1] = (e.clientY - b.top) / b.height;
  }, { passive: true });
  hero.addEventListener("click", e => {
    const b = hero.getBoundingClientRect();
    moved = true; to[0] = (e.clientX - b.left) / b.width; to[1] = (e.clientY - b.top) / b.height;
    shapeA = shapeB; shapeB = (shapeB + 1) % 4; blend = still ? 1 : 0;
    if (still) render(0);
  });

  if (still) { render(0); addEventListener("resize", () => render(0)); return; }
  let start = null, prev = 0, visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
  requestAnimationFrame(function loop(now) {
    start ??= now;
    const dt = Math.min(.05, (now - prev) / 1000); prev = now;
    if (visible) {
      const t = (now - start) / 1000, k = Math.min(1, dt * 7);
      if (!moved) { to[0] = .5 + .22 * Math.sin(t * .45); to[1] = .32 + .1 * Math.sin(t * .7); }
      lamp[0] += (to[0] - lamp[0]) * k; lamp[1] += (to[1] - lamp[1]) * k;
      freq += (1.5 + lamp[0] * 5 - freq) * k;
      amp += (1 - lamp[1] * .75 - amp) * k;
      blend = Math.min(1, blend + dt * 3);
      render(t);
    }
    requestAnimationFrame(loop);
  });
})();