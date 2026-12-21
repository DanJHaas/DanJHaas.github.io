/* Projects page: boards tilt toward the pointer, and their gold and solder catch the light.
   Works on any image inside a .pcb element. */
document.querySelectorAll(".pcb").forEach(async pcb => {
  const img = pcb.querySelector("img"), area = pcb.closest(".project");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  try { await img.decode(); } catch (e) { return; }
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  img.after(canvas);
  const gl = shade(canvas, img, `
    uniform vec2 light, texel; uniform float aspect;
    float lum(vec2 p) { return dot(texture2D(tex, p).rgb, vec3(.3, .59, .11)); }
    void main() {
      vec4 t = texture2D(tex, uv);
      if (t.a < .004) { gl_FragColor = vec4(0.); return; }
      vec3 c = t.rgb / t.a;
      vec2 bump = vec2(lum(uv - vec2(texel.x, 0.)) - lum(uv + vec2(texel.x, 0.)), lum(uv - vec2(0., texel.y)) - lum(uv + vec2(0., texel.y)));
      vec3 n = normalize(vec3(-bump * .9, 1.));
      vec3 L = vec3((light - uv) * vec2(aspect, 1.), .38);
      float fall = exp(-dot(L.xy, L.xy) * 2.2);
      vec3 H = normalize(normalize(L) + vec3(0., 0., 1.));
      float gold = smoothstep(.12, .4, c.r - c.b) * smoothstep(.4, .65, c.r);
      float spec = pow(max(dot(n, H), 0.), 38.);
      vec3 o = c * (.78 + .62 * fall);
      o += vec3(1., .84, .45) * gold * spec * 1.1;
      o += vec3(.5, .75, 1.) * (1. - gold) * spec * .13;
      gl_FragColor = vec4(min(o, 1.) * t.a, t.a);
    }`);
  if (!gl) canvas.remove();

  const cur = { x: .3, y: .2, rx: 0, ry: 0 }, to = { ...cur };
  let over = false, running = false;
  const paint = () => {
    pcb.style.setProperty("--rx", cur.rx + "deg");
    pcb.style.setProperty("--ry", cur.ry + "deg");
    gl?.draw({ light: [cur.x, cur.y], texel: [1.5 / img.naturalWidth, 1.5 / img.naturalHeight], aspect: img.naturalWidth / img.naturalHeight });
  };
  const step = () => {
    let gap = 0;
    for (const k in cur) { const d = to[k] - cur[k]; cur[k] += d * .1; gap = Math.max(gap, Math.abs(d)); }
    paint();
    running = gap > .002;
    if (running) requestAnimationFrame(step);
  };
  const go = () => { if (!running) { running = true; requestAnimationFrame(step); } };
  // With no pointer nearby, scrolling sweeps the light across the board.
  const sweep = () => {
    if (over) return;
    const b = area.getBoundingClientRect(), p = (b.top + b.height / 2) / innerHeight;
    if (p < -.6 || p > 1.6) return;
    Object.assign(to, { x: 1.15 - p * 1.3, y: .1 + p * .5, rx: 0, ry: 0 });
    go();
  };
  paint();
  addEventListener("resize", paint);
  if (still) return;
  area.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    over = true;
    const b = area.getBoundingClientRect(), s = pcb.getBoundingClientRect();
    to.x = (e.clientX - s.left) / s.width; to.y = (e.clientY - s.top) / s.height;
    to.ry = ((e.clientX - b.left) / b.width - .5) * 30; to.rx = -((e.clientY - b.top) / b.height - .5) * 22;
    go();
  }, { passive: true });
  area.addEventListener("pointerleave", () => { over = false; sweep(); });
  addEventListener("scroll", sweep, { passive: true });
  sweep();
});
