// Generates snake_{wide,narrow}_{dark,light}.svg: a snake in the prism's colours eats a year of contributions.
// Data: the public contribution calendar at https://github.com/users/<user>/contributions, the one the profile page
// shows, so the total matches the profile. No token is needed.
// Usage: node snake.mjs <outDir> [user]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, user = 'pravton'] = process.argv.slice(2);
const res = await fetch(`https://github.com/users/${user}/contributions`);
if (!res.ok) throw new Error(`contribution calendar: HTTP ${res.status}`);
const html = await res.text();
const days = [...html.matchAll(/<td[^>]*\bdata-date="[^>]*>/g)].map(([td]) => ({
  date: td.match(/data-date="([^"]+)"/)[1],
  level: Number(td.match(/data-level="(\d)"/)[1]),
})).sort((a, b) => a.date.localeCompare(b.date));
const total = html.match(/([\d,]+)\s+contributions?\s+in the last year/)?.[1];
if (days.length < 300 || !total) throw new Error(`unexpected calendar page: ${days.length} days, total ${total}`);

const SANS = `'Inter','Helvetica Neue',Helvetica,Arial,sans-serif`;
const THEMES = {
  dark: { bg: '#07070c', line: '#2a2a3a', ink: '#f2f2f7', muted: '#9a9ab0', levels: ['#15151f', '#34344a', '#5a5a78', '#8c8cad', '#c8c8e0'], snake: ['#ff5a5f', '#ff9640', '#ffd84d', '#5ee38f', '#3fd8f2', '#7c83ff', '#c792ff'] },
  light: { bg: '#f8f8fb', line: '#d4d4e0', ink: '#14141f', muted: '#5d5d70', levels: ['#ebebf2', '#cfcfdf', '#a9a9c2', '#7d7d9c', '#4c4c6b'], snake: ['#d92d3a', '#d9620b', '#c79200', '#14904a', '#0a8aa6', '#4a50e0', '#8b3fd9'] },
};
const ROWS = 7, LEN = 7; // the snake is one cell long per colour

// Weeks as columns, Sunday on top, like GitHub's own calendar.
const first = new Date(days[0].date + 'T00:00:00Z');
const grid = [];
for (const d of days) {
  const n = Math.round((new Date(d.date + 'T00:00:00Z') - first) / 864e5) + first.getUTCDay();
  (grid[Math.floor(n / 7)] ||= Array(ROWS).fill(null))[n % 7] = d.level;
}

// Greedy route: always to the nearest uneaten day, quiet days first, around the snake's own body.
function route(cells) {
  const W = cells.length, key = (x, y) => x * ROWS + y;
  const food = new Map();
  cells.forEach((col, x) => col.forEach((l, y) => { if (l > 0) food.set(key(x, y), l); }));
  const path = []; const eaten = new Map();
  for (let x = -LEN - 1; x < 0; x++) path.push([x, 3]); // enters from the left
  const step = (x, y) => { path.push([x, y]); const k = key(x, y); if (food.delete(k)) eaten.set(k, path.length - 1); };
  const search = (goal, body = LEN - 1) => {
    const [sx, sy] = path[path.length - 1];
    const blocked = new Map(path.slice(-body - 1, -1).map(([x, y], i) => [`${x},${y}`, i + 1])); // free again after i steps
    const seen = new Set([`${sx},${sy}`]); let edge = [[sx, sy, null]];
    for (let n = 1; edge.length; n++) {
      const next = [];
      for (const cur of edge) for (const [dx, dy] of [[1, 0], [0, 1], [0, -1], [-1, 0]]) {
        const x = cur[0] + dx, y = cur[1] + dy, s = `${x},${y}`;
        if (x < 0 || x >= W || y < 0 || y >= ROWS || seen.has(s) || (blocked.get(s) ?? 0) >= n) continue;
        seen.add(s); const node = [x, y, cur];
        if (goal(x, y)) { const r = []; for (let c = node; c[2]; c = c[2]) r.unshift(c); return r; }
        next.push(node);
      }
      edge = next;
    }
    return null;
  };
  for (const max of [1, 2, 3, 4]) while ([...food.values()].some((l) => l <= max)) {
    const goal = (x, y) => (food.get(key(x, y)) ?? 9) <= max;
    const r = search(goal) || search(goal, 1); // boxed in: cross the tail
    if (!r) throw new Error('the snake is stuck');
    r.forEach(([x, y]) => step(x, y));
  }
  const home = search((x) => x === W - 1) || search((x) => x === W - 1, 1) || [];
  home.forEach(([x, y]) => step(x, y));
  const y = path[path.length - 1][1];
  for (let x = W; x <= W + LEN + 1; x++) path.push([x, y]); // leaves on the right
  return { path, eaten };
}

function draw(t, layout) {
  const wide = layout === 'wide';
  const cells = wide ? grid : grid.slice(-22);
  const W = wide ? 900 : 400, M = wide ? 40 : 22;
  const P = (W - 2 * M) / cells.length, C = P * 0.8, top = wide ? 30 : 26;
  const H = Math.round(top + ROWS * P + (wide ? 46 : 82));
  const { path, eaten } = route(cells);
  const steps = path.length - 1, dur = (steps * 0.085).toFixed(1), HOLD = 0.985;
  const px = (x) => (M + x * P + C / 2).toFixed(1), py = (y) => (top + y * P + C / 2).toFixed(1);
  const still = [], live = [];
  cells.forEach((col, x) => col.forEach((l, y) => {
    if (l === null) return;
    const box = `x="${(M + x * P).toFixed(1)}" y="${(top + y * P).toFixed(1)}"`;
    still.push(`<rect ${box} class="c l${l}"/>`);
    const at = eaten.get(x * ROWS + y);
    if (at !== undefined) live.push(`<rect ${box} class="c l0" opacity="0"><animate attributeName="opacity" dur="${dur}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0" keyTimes="0;${((at / steps) * HOLD).toFixed(4)};${HOLD}"/></rect>`);
  }));
  // Straight runs are merged, then the body is one dash per colour sliding along the same path.
  const turns = path.filter((p, i) => !i || i === steps || (path[i + 1][0] - p[0] !== p[0] - path[i - 1][0]) || (path[i + 1][1] - p[1] !== p[1] - path[i - 1][1]));
  const d = 'M' + turns.map(([x, y]) => `${px(x)} ${py(y)}`).join('L');
  const L = steps * P;
  const body = t.snake.map((c, i) => {
    const len = (LEN - i) * P * 0.86; // violet is the head, so red is drawn first and longest
    const lead = L + len;
    return `<path d="${d}" stroke="${c}" stroke-dasharray="${len.toFixed(1)} ${(L * 2).toFixed(0)}" stroke-dashoffset="${len.toFixed(1)}"><animate attributeName="stroke-dashoffset" dur="${dur}s" repeatCount="indefinite" values="${len.toFixed(1)};${(len - L).toFixed(1)};${(len - lead).toFixed(1)}" keyTimes="0;${HOLD};1"/></path>`;
  });
  const y1 = Math.round(top + ROWS * P + (wide ? 26 : 26));
  const note = wide
    ? `<text x="${M}" y="${y1}" class="n">${total} contributions <tspan class="m">in the last year, including private work and my AI agents</tspan></text>`
    : `<text x="${M}" y="${y1}" class="n">${total} contributions</text><text x="${M}" y="${y1 + 21}" class="m">in the last year, including private work</text><text x="${M}" y="${y1 + 41}" class="m">and my AI agents. Grid: the last 5 months.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="A rainbow snake eats its way through my GitHub contribution calendar. ${total} contributions in the last year, including private work and contributions made by my AI agents.">
  <style>
    text{font-family:${SANS}}.n{font-size:15px;font-weight:600;fill:${t.ink}}.m{font-size:${wide ? 15 : 14}px;font-weight:400;fill:${t.muted}}
    .c{width:${C.toFixed(1)}px;height:${C.toFixed(1)}px;rx:${(C * 0.22).toFixed(1)}px}
    ${t.levels.map((c, i) => `.l${i}{fill:${c}}`).join('')}
    .s path{fill:none;stroke-width:${(C * 0.86).toFixed(1)}px;stroke-linecap:round;stroke-linejoin:round}
    @media (prefers-reduced-motion:reduce){.live{display:none}}
  </style>
  <clipPath id="k"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16"/></clipPath>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="${t.bg}" stroke="${t.line}"/>
  <g>${still.join('')}</g>
  <g class="live" clip-path="url(#k)"><g>${live.join('')}</g><g class="s">${body.join('')}</g></g>
  ${note}
</svg>
`;
}
for (const mode of ['dark', 'light']) for (const layout of ['wide', 'narrow']) {
  writeFileSync(join(out, `snake_${layout}_${mode}.svg`), draw(THEMES[mode], layout));
}
console.log(`${days.length} days, ${total} contributions`);
