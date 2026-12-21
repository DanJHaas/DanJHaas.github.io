/* Draws the circuit-board background.
   It is a small autorouter: anything marked data-keepout is avoided, and traces
   are routed out of anything marked data-part. It re-routes when the page resizes. */
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const DIRS = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  const header = document.querySelector(".site-header");
  if (document.body.classList.contains("home")) {
    const mark = () => header.classList.toggle("is-scrolled", scrollY > innerHeight * 0.55);
    addEventListener("scroll", mark, { passive: true });
    mark();
  }

  // Same seed every time, so the board looks the same on each visit.
  let seed = 1;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let nets = [], vias = [], svg = null;

  function route() {
    seed = 20240;
    nets = []; vias = [];
    const W = document.documentElement.clientWidth;
    const H = document.body.offsetHeight;
    const P = W < 760 ? 15 : 20; // grid pitch in px
    const cols = Math.ceil(W / P) + 1, rows = Math.floor(H / P);
    const used = new Int32Array(cols * rows); // 0 free, -1 keepout, n = net
    const at = (c, r) => r * cols + c;
    const box = el => {
      // Layout position, ignoring any transform an animation has applied.
      let l = 0, t = 0;
      for (let e = el; e; e = e.offsetParent) { l += e.offsetLeft; t += e.offsetTop; }
      return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight };
    };
    const block = (l, t, r, b, round) => {
      const cx = (l + r) / 2, cy = (t + b) / 2, rad = (r - l) / 2;
      for (let y = Math.max(0, Math.ceil(t / P)); y <= Math.min(rows - 1, b / P); y++)
        for (let x = Math.max(0, Math.ceil(l / P)); x <= Math.min(cols - 1, r / P); x++)
          if (!round || Math.hypot(x * P - cx, y * P - cy) <= rad) used[at(x, y)] = -1;
    };

    document.querySelectorAll("[data-keepout]").forEach(el => {
      const b = box(el);
      block(b.l - P * 1.5, b.t - P, b.r + P * 1.5, b.b + P);
    });
    const parts = [...document.querySelectorAll("[data-part]")].map(el => {
      const b = box(el), round = el.dataset.part === "round", inset = +(el.dataset.inset || 0);
      const p = { l: b.l + inset, t: b.t + inset, r: b.r - inset, b: b.b - inset, round };
      block(p.l, p.t, p.r, p.b, round);
      const s = box(el.closest("section, article"));
      return { ...p, area: s, open: !round };
    });

    const g = new Float32Array(cols * rows), from = new Int32Array(cols * rows), dirAt = new Int8Array(cols * rows);
    function find(sc, sr, gc, gr, id, limit) {
      g.fill(Infinity);
      const start = at(sc, sr), goal = at(gc, gr), heap = [];
      const push = (f, n) => {
        let i = heap.push([f, n]) - 1;
        while (i && heap[(i - 1) >> 1][0] > f) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; heap[i] = [f, n]; }
      };
      const pop = () => {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          let i = 0;
          for (;;) {
            let k = 2 * i + 1;
            if (k >= heap.length) break;
            if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
            if (heap[k][0] >= last[0]) break;
            heap[i] = heap[k]; i = k;
          }
          heap[i] = last;
        }
        return top[1];
      };
      const h = (c, r) => { const x = Math.abs(c - gc), y = Math.abs(r - gr); return Math.max(x, y) + 0.414 * Math.min(x, y); };
      g[start] = 0; from[start] = -1; dirAt[start] = -1; push(h(sc, sr), start);
      while (heap.length) {
        const n = pop();
        if (n === goal) {
          const cells = [];
          for (let k = n; k !== -1; k = from[k]) { cells.push([k % cols, (k / cols) | 0]); used[k] = id; }
          return cells.reverse();
        }
        const c = n % cols, r = (n / cols) | 0;
        for (let d = 0; d < 8; d++) {
          const x = c + DIRS[d][0], y = r + DIRS[d][1];
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          const m = at(x, y);
          if (used[m]) continue;
          if (d & 1 && used[at(x, r)] && used[at(c, y)]) continue; // would cross another trace
          let turn = dirAt[n] < 0 ? 0 : Math.abs(d - dirAt[n]);
          if (turn > 4) turn = 8 - turn;
          if (turn > 1) continue; // 45 degree bends only
          const cost = g[n] + (d & 1 ? 1.414 : 1) + turn * 1.6;
          if (cost < g[m] && cost < limit) { g[m] = cost; from[m] = n; dirAt[m] = d; push(cost + h(x, y), m); }
        }
      }
      return null;
    }

    function add(cells, width, startVia) {
      const pts = cells.filter((p, i) => {
        const a = cells[i - 1], b = cells[i + 1];
        return !a || !b || b[0] - p[0] !== p[0] - a[0] || b[1] - p[1] !== p[1] - a[1];
      }).map(([c, r]) => [c * P, r * P]);
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]);
      const d = "M" + pts.map(p => p.join(" ")).join("L");
      const ys = pts.map(p => p[1]);
      nets.push({ d, path: new Path2D(d), len, width, pts, top: Math.min(...ys), bottom: Math.max(...ys) });
      const end = pts[pts.length - 1];
      if (startVia) vias.push(pts[0]);
      if (end[0] > P && end[0] < W - P) vias.push(end);
    }

    // Fan out from each part in small parallel buses.
    let id = 1;
    for (const p of parts) {
      const cx = (p.l + p.r) / 2, cy = (p.t + p.b) / 2, ports = [];
      const seen = new Set();
      const port = (x, y, ox, oy) => {
        let c = Math.round(x / P), r = Math.round(y / P);
        for (let k = 0; k < 4 && used[at(c, r)] === -1; k++) { c = Math.round((x + ox * P * k) / P); r = Math.round((y + oy * P * k) / P); }
        if (c < 0 || r < 0 || c >= cols || r >= rows || used[at(c, r)] || seen.has(at(c, r))) return;
        seen.add(at(c, r)); ports.push([c, r, Math.atan2(y - cy, x - cx)]);
      };
      if (p.round) {
        const rad = (p.r - p.l) / 2, n = Math.floor(rad * 2 * Math.PI / (P * 1.5));
        for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI - Math.PI; port(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, Math.cos(a), Math.sin(a)); }
      } else {
        for (let x = p.l + P * 2; x < p.r - P; x += P) { port(x, p.t, 0, -1); port(x, p.b, 0, 1); }
        for (let y = p.t + P * 2; y < p.b - P; y += P) { port(p.l, y, -1, 0); port(p.r, y, 1, 0); }
      }
      ports.sort((a, b) => a[2] - b[2]);
      const A = { l: 0, r: cols - 1, t: Math.ceil(p.area.t / P) + 1, b: Math.min(rows - 2, Math.floor(p.area.b / P) - 1) };
      for (let i = 0; i < ports.length;) {
        const size = 3 + Math.floor(rand() * 6), bus = ports.slice(i, i + size);
        i += size + 1;
        if (rand() < 0.22) continue;
        const mid = bus[bus.length >> 1], a = mid[2] + (rand() - 0.5) * 0.5;
        const dx = Math.cos(a), dy = Math.sin(a);
        const kx = dx > 0 ? (A.r - mid[0]) / dx : (A.l - mid[0]) / dx, ky = dy > 0 ? (A.b - mid[1]) / dy : (A.t - mid[1]) / dy;
        const side = kx < ky, k = Math.min(kx, ky) * (side || rand() < 0.5 ? 1 : 0.7);
        const gc = Math.round(mid[0] + dx * k), gr = Math.round(mid[1] + dy * k);
        const width = rand() < 0.16 ? 6 : 2.5;
        bus.forEach((s, j) => {
          const o = j - (bus.length >> 1), stagger = side ? 0 : Math.round(rand() * 2);
          const c = side ? (dx > 0 ? A.r : A.l) : gc + (dy > 0 ? -o : o);
          const r = side ? gr + (dx > 0 ? o : -o) : gr + (dy > 0 ? -stagger : stagger);
          if (c < 0 || r < 0 || c >= cols || r >= rows || used[at(c, r)] || used[at(s[0], s[1])]) return;
          const cells = find(s[0], s[1], c, r, id, 170);
          if (cells) { add(cells, width, p.open); id++; }
        });
      }
    }

    // Short local connections in the leftover space.
    const topRow = Math.ceil((document.querySelector(".hero") ? innerHeight : 0) / P) + 2;
    for (let i = 0, n = (cols * (rows - topRow)) / 130; i < n; i++) {
      const c = 1 + Math.floor(rand() * (cols - 2)), r = topRow + Math.floor(rand() * (rows - topRow - 2));
      const x = c + Math.round((rand() - 0.5) * 24), y = r + Math.round((rand() - 0.5) * 14);
      if (x < 1 || y < topRow || x >= cols - 1 || y >= rows - 1 || Math.hypot(x - c, y - r) < 5) continue;
      if (used[at(c, r)] || used[at(x, y)]) continue;
      const cells = find(c, r, x, y, id, 40);
      if (cells) { add(cells, 2.5, true); id++; }
    }

    const next = document.createElementNS(NS, "svg");
    next.setAttribute("class", "traces");
    next.setAttribute("aria-hidden", "true");
    next.setAttribute("width", W); next.setAttribute("height", H);
    next.innerHTML = nets.map(n => `<path d="${n.d}" stroke-width="${n.width}"/>`).join("") +
      vias.map(v => `<circle cx="${v[0]}" cy="${v[1]}" r="5"/>`).join("");
    svg ? svg.replaceWith(next) : document.body.prepend(next);
    svg = next;
    draw();
  }

  /* Light and current, on a canvas over the static traces */
  const canvas = document.createElement("canvas");
  canvas.className = "current";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const light = { x: innerWidth * 0.7, y: innerHeight * 0.45, tx: innerWidth * 0.7, ty: innerHeight * 0.45 };
  let pulses = [], wait = 0, last = 0, vw = 0, vh = 0;

  function size() {
    // Use the displayed size, not innerWidth: that includes the scrollbar, which
    // would squash this layer and pull the glow away from the traces.
    const d = Math.min(devicePixelRatio || 1, 2);
    vw = canvas.clientWidth; vh = canvas.clientHeight;
    canvas.width = Math.round(vw * d); canvas.height = Math.round(vh * d);
    ctx.setTransform(canvas.width / vw, 0, 0, canvas.height / vh, 0, 0);
  }

  function draw() {
    const top = scrollY, bottom = top + vh, R = Math.max(280, Math.min(vw, 1500) * 0.27);
    ctx.clearRect(0, 0, vw, vh);
    ctx.save();
    ctx.translate(0, -top);
    ctx.lineCap = ctx.lineJoin = "round";
    const lx = light.x, ly = light.y + top;
    const glow = (rgb, a) => {
      const f = ctx.createRadialGradient(lx, ly, 0, lx, ly, R);
      f.addColorStop(0, `rgba(${rgb},${a})`); f.addColorStop(0.5, `rgba(${rgb},${a * 0.45})`); f.addColorStop(1, `rgba(${rgb},0)`);
      return f;
    };
    ctx.fillStyle = glow("1,80,160", 0.38);
    ctx.fillRect(lx - R, ly - R, R * 2, R * 2);
    ctx.strokeStyle = glow("102,178,255", 0.85);
    for (const n of nets) if (n.bottom > ly - R && n.top < ly + R) { ctx.lineWidth = n.width; ctx.stroke(n.path); }
    ctx.strokeStyle = glow("240,196,90", 1);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const [x, y] of vias) if (Math.abs(x - lx) < R && Math.abs(y - ly) < R) { ctx.moveTo(x + 5, y); ctx.arc(x, y, 5, 0, 7); }
    ctx.stroke();
    for (const p of pulses) {
      if (p.net.bottom < top || p.net.top > bottom) continue;
      ctx.setLineDash([p.size, p.net.len + p.size * 2]);
      ctx.lineDashOffset = p.size - p.at;
      ctx.lineWidth = p.net.width + 6; ctx.strokeStyle = "rgba(102,178,255,.22)"; ctx.stroke(p.net.path);
      ctx.lineWidth = p.net.width; ctx.strokeStyle = "#e4f6ff"; ctx.stroke(p.net.path);
    }
    ctx.restore();
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    light.x += (light.tx - light.x) * Math.min(1, dt * 9);
    light.y += (light.ty - light.y) * Math.min(1, dt * 9);
    wait -= dt;
    if (wait <= 0 && pulses.length < 5) {
      const seen = nets.filter(n => n.len > 220 && n.bottom > scrollY && n.top < scrollY + innerHeight);
      if (seen.length) pulses.push({ net: seen[Math.floor(Math.random() * seen.length)], at: 0, size: 46, speed: 420 });
      wait = 0.7;
    }
    for (const p of pulses) p.at += p.speed * dt;
    pulses = pulses.filter(p => p.at < p.net.len + p.size);
    draw();
    requestAnimationFrame(frame);
  }

  addEventListener("pointermove", e => { light.tx = e.clientX; light.ty = e.clientY; }, { passive: true });
  // Press anywhere on the board to send current down the nearest traces.
  addEventListener("pointerdown", e => {
    light.tx = e.clientX; light.ty = e.clientY;
    if (still || e.target.closest(".hero")) return;
    const y = e.clientY + scrollY;
    nets.map(net => ({ net, d: Math.min(...net.pts.map(p => Math.hypot(p[0] - e.clientX, p[1] - y))) }))
      .filter(n => n.d < 420).sort((a, b) => a.d - b.d).slice(0, 22)
      .forEach(({ net }) => pulses.push({ net, at: 0, size: 70, speed: 900 }));
  });

  let timer, lastW = 0, lastH = 0;
  const relayout = () => {
    const w = document.documentElement.clientWidth, h = document.body.offsetHeight;
    if (w === lastW && Math.abs(h - lastH) < 4) return;
    lastW = w; lastH = h; route();
  };
  size();
  new ResizeObserver(() => { size(); draw(); }).observe(canvas);
  addEventListener("resize", () => { size(); draw(); });
  document.fonts.ready.then(() => {
    relayout();
    new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(relayout, 120); }).observe(document.body);
    if (still) addEventListener("scroll", draw, { passive: true });
    else requestAnimationFrame(frame);
  });

  /* Portrait ring catches the light */
  const ring = document.querySelector(".via");
  if (ring && !still) addEventListener("pointermove", e => {
    const b = ring.getBoundingClientRect();
    ring.style.setProperty("--sheen", Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) * 180 / Math.PI + 90 + "deg");
  }, { passive: true });
})();
