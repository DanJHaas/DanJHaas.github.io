/* Port of src/boid.py from github.com/DanJHaas/PythonBoids.
   Same rules, order and constants, in the same 1000 x 1000 world.
   Only the playback is slower: each step is spread over several frames. */
(() => {
  const canvas = document.querySelector(".boids canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d"), SIZE = 1000;
  const numboids = 100, visrange = 75, boundmargin = 100;
  const STEP = 1000 / 18; // ms per simulation step
  const boids = Array.from({ length: numboids }, () => ({
    x: Math.random() * 100 + 500, y: Math.random() * 100 + 500,
    dx: Math.random() * 10 - 5, dy: Math.random() * 10 - 5, px: 0, py: 0
  }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function flytoboid(boid) {
    let cx = 0, cy = 0, n = 0;
    for (const b of boids) if (dist(boid, b) < visrange) { cx += b.x; cy += b.y; n++; }
    if (n) { boid.dx += (cx / n - boid.x) * 0.005; boid.dy += (cy / n - boid.y) * 0.005; }
  }
  function avoidothers(boid) {
    let mx = 0, my = 0;
    for (const b of boids) if (b !== boid && dist(boid, b) < 25) { mx += boid.x - b.x; my += boid.y - b.y; }
    boid.dx += mx * 0.05; boid.dy += my * 0.05;
  }
  function matchvelocity(boid) {
    let ax = 0, ay = 0, n = 0;
    for (const b of boids) if (dist(boid, b) < visrange) { ax += b.dx; ay += b.dy; n++; }
    if (n) { boid.dx += (ax / n - boid.dx) * 0.05; boid.dy += (ay / n - boid.dy) * 0.05; }
  }
  function limitspeed(boid) {
    const speed = Math.hypot(boid.dx, boid.dy);
    if (speed > 15) { boid.dx = boid.dx / speed * 15; boid.dy = boid.dy / speed * 15; }
  }
  function keepinbound(boid) {
    if (boid.x < boundmargin) boid.dx += 3;
    if (boid.x > SIZE - boundmargin) boid.dx -= 3;
    if (boid.y < boundmargin) boid.dy += 3;
    if (boid.y > SIZE - boundmargin) boid.dy -= 3;
  }
  function update() {
    for (const b of boids) {
      b.px = b.x; b.py = b.y;
      flytoboid(b); avoidothers(b); matchvelocity(b); limitspeed(b); keepinbound(b);
      b.x += b.dx; b.y += b.dy;
    }
  }
  function draw(k) {
    const s = canvas.width / SIZE;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = "#7fbcea";
    for (const b of boids) {
      const x = b.px + (b.x - b.px) * k, y = SIZE - (b.py + (b.y - b.py) * k); // pyglet's y axis points up
      const a = Math.atan2(b.dx, b.dy), c = Math.cos(a), n = Math.sin(a);
      ctx.beginPath();
      for (const [u, v] of [[0, -13], [7, 10], [-7, 10]]) ctx.lineTo(x + u * c - v * n, y + u * n + v * c);
      ctx.fill();
    }
  }

  for (let i = 0; i < 60; i++) update();
  draw(1);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let visible = false, prev = 0, acc = 0;
  new IntersectionObserver(([e]) => {
    const start = e.isIntersecting && !visible;
    visible = e.isIntersecting;
    if (start) { prev = performance.now(); requestAnimationFrame(loop); }
  }).observe(canvas);
  function loop(now) {
    if (!visible) return;
    acc += Math.min(100, Math.max(0, now - prev)); prev = now;
    while (acc >= STEP) { update(); acc -= STEP; }
    draw(acc / STEP);
    requestAnimationFrame(loop);
  }
})();
