// Throwaway geometry audit for the logo variants in logo-exploration-round-2.canvas.tsx
// Reports bounding boxes + optical margins within the 24x24 viewBox so the
// "star too close to the top edge" caveat on variant D can be judged numerically.

function parsePoints(d) {
  const all = [];
  let last = null;
  d.split(/(?=[MLHVAZ])/).forEach((tok) => {
    const cmd = tok[0];
    const v = tok
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (cmd === "M" || cmd === "L") {
      last = [v[0], v[1]];
      all.push(last);
    } else if (cmd === "H") {
      last = [v[0], last[1]];
      all.push(last);
    } else if (cmd === "V") {
      last = [last[0], v[0]];
      all.push(last);
    } else if (cmd === "A") {
      // A rx ry rot large sweep tx ty
      // SVG spec endpoint->center conversion (MDN), then sample the arc.
      // Endpoints alone badly understate the bbox of a 270-degree arc.
      const [rx, ry, phi, large, sweep, tx, ty] = v;
      const start = all[all.length - 1];
      const [sx, sy] = start;
      const rad = (phi * Math.PI) / 180;
      const dx = (sx - tx) / 2;
      const dy = (sy - ty) / 2;
      const x1p = Math.cos(rad) * dx + Math.sin(rad) * dy;
      const y1p = -Math.sin(rad) * dx + Math.cos(rad) * dy;
      const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
      const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
      const ratio = den === 0 ? 0 : Math.max(0, num / den);
      const coef = (large === sweep ? -1 : 1) * Math.sqrt(ratio);
      const cxp = (coef * (rx * y1p)) / ry;
      const cyp = (coef * (-ry * x1p)) / rx;
      const cx = Math.cos(rad) * cxp - Math.sin(rad) * cyp + (sx + tx) / 2;
      const cy = Math.sin(rad) * cxp + Math.cos(rad) * cyp + (sy + ty) / 2;
      const ux = (x1p - cxp) / rx;
      const uy = (y1p - cyp) / ry;
      const vx = (-x1p - cxp) / rx;
      const vy = (-y1p - cyp) / ry;
      const ang = (ax, ay, bx, by) => {
        const dot = ax * bx + ay * by;
        const len = Math.hypot(ax, ay) * Math.hypot(bx, by);
        if (len === 0) return 0;
        let c = dot / len;
        c = Math.min(1, Math.max(-1, c));
        return (ax * by - ay * bx) < 0 ? -Math.acos(c) : Math.acos(c);
      };
      let theta1 = ang(1, 0, ux, uy);
      let delta = ang(ux, uy, vx, vy);
      if (sweep === 0 && delta > 0) delta -= 2 * Math.PI;
      if (sweep === 1 && delta < 0) delta += 2 * Math.PI;
      const steps = 96;
      for (let i = 1; i < steps; i++) {
        const t = theta1 + (delta * i) / steps;
        all.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
      }
      all.push([tx, ty]);
      last = [tx, ty];
    }
  });
  return all;
}

const variants = [
  {
    label: "D northstar",
    paths: [
      "M12 2.4 L13.5 6.9 L18 8.4 L13.5 9.9 L12 14.4 L10.5 9.9 L6 8.4 L10.5 6.9 Z",
      "M12 14.4 V19",
    ],
    circle: [12, 12, 10],
  },
  {
    label: "L open-compass",
    paths: ["M12 3 A9 9 0 1 0 21 12", "M9 15 L13 7 L20 4 L17 11 Z"],
    circle: null,
  },
  {
    label: "K nomadic-n",
    paths: ["M4 20 V4 H7 L16 15 V8 H13 L20 1 V20 H17 L8 9 V20 Z"],
    circle: null,
  },
  {
    label: "O human-compass",
    paths: ["M12 10 L22 20 L12 16 L2 20 Z"],
    circle: [12, 5, 3],
  },
  { label: "M learning-beacon", paths: ["M2 10 L11 3 V17 L2 21 Z", "M13 3 L22 10 V21 L13 17 Z"], circle: null },
  { label: "N tri-step", paths: ["M2 15 H8 V21 H2 Z", "M9 9 H15 V15 H9 Z", "M16 3 H22 V9 H16 Z"], circle: null },
];

console.log("viewBox 24x24 | unit = 1/24 of glyph width\n");
for (const v of variants) {
  const all = [];
  if (v.circle) {
    const [cx, cy, r] = v.circle;
    all.push([cx - r, cy], [cx + r, cy], [cx, cy - r], [cx, cy + r]);
  }
  v.paths.forEach((p) => all.push(...parsePoints(p)));

  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const f = (n) => n.toFixed(2);
  console.log(
    v.label.padEnd(20),
    "x[" + f(minX) + "," + f(maxX) + "]",
    "y[" + f(minY) + "," + f(maxY) + "]",
    "W=" + f(maxX - minX).padStart(5),
    "H=" + f(maxY - minY).padStart(5),
    "| top=" + f(minY).padStart(5),
    "bot=" + f(24 - maxY).padStart(5),
    "L=" + f(minX).padStart(5),
    "R=" + f(24 - maxX).padStart(5),
  );
}
