// 그림: 귀여운 말, 주사위 눈, 효과음.

// 말 색(값마다 다르게, 이웃한 값끼리 잘 구별되게 돌려 쓴다)
const COATS = [
  ['#f6c177', '#c9843a'], ['#f4a3a8', '#c4606b'], ['#9fd3f2', '#4f95c4'], ['#b9e39b', '#6aa84f'],
  ['#d3b4f0', '#8e63c2'], ['#ffe08a', '#d1a32b'], ['#f7b98b', '#c86f3a'], ['#a7e8d8', '#45a58c'],
  ['#c9c9d6', '#7b7b92'], ['#f5d0e6', '#c46aa0'], ['#b5c7f5', '#5a74c4'], ['#e8d3b0', '#a7845a'],
];
export function coat(v) { return COATS[(v * 5) % COATS.length]; }

// 옆을 보고 오른쪽으로 달리는 말. 번호는 몸통 위 둥근 번호표에 크게.
export function horseSVG(v, opts = {}) {
  const [body, dark] = coat(v);
  const label = String(v);
  const fs = label.length > 1 ? 30 : 36;
  return `<svg class="horse${opts.cls ? ' ' + opts.cls : ''}" viewBox="0 0 160 120" aria-label="${v}번 말">
  <g class="h-all">
    <path class="h-tail" d="M30 52 C10 46 6 66 14 80 C18 70 24 64 34 62 Z" fill="${dark}"/>
    <g class="h-leg h-leg-b1"><rect x="40" y="70" width="11" height="32" rx="5" fill="${dark}"/><rect x="39" y="96" width="13" height="8" rx="3" fill="#5b4636"/></g>
    <g class="h-leg h-leg-f1"><rect x="92" y="70" width="11" height="32" rx="5" fill="${dark}"/><rect x="91" y="96" width="13" height="8" rx="3" fill="#5b4636"/></g>
    <ellipse cx="72" cy="62" rx="44" ry="24" fill="${body}" stroke="${dark}" stroke-width="3"/>
    <g class="h-leg h-leg-b2"><rect x="52" y="72" width="11" height="32" rx="5" fill="${body}" stroke="${dark}" stroke-width="2.5"/><rect x="51" y="97" width="13" height="8" rx="3" fill="#5b4636"/></g>
    <g class="h-leg h-leg-f2"><rect x="80" y="72" width="11" height="32" rx="5" fill="${body}" stroke="${dark}" stroke-width="2.5"/><rect x="79" y="97" width="13" height="8" rx="3" fill="#5b4636"/></g>
    <g class="h-head">
      <path d="M100 48 C104 26 112 14 124 12 L132 30 C126 40 118 50 112 58 Z" fill="${body}" stroke="${dark}" stroke-width="3"/>
      <ellipse cx="130" cy="32" rx="22" ry="18" fill="${body}" stroke="${dark}" stroke-width="3"/>
      <ellipse cx="146" cy="38" rx="11" ry="9" fill="#fff3e6" stroke="${dark}" stroke-width="2.5"/>
      <circle cx="148" cy="36" r="1.8" fill="${dark}"/>
      <path d="M118 16 L114 2 L126 12 Z" fill="${body}" stroke="${dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="131" cy="27" r="4.5" fill="#2b2230"/><circle cx="132.5" cy="25.5" r="1.6" fill="#fff"/>
      <ellipse cx="124" cy="36" rx="4" ry="2.5" fill="#ff9aa8" opacity=".75"/>
      <path d="M104 18 C96 22 94 34 98 44 C102 36 104 30 110 26 Z" fill="${dark}"/>
      <path d="M112 12 C106 10 100 16 102 22 C106 18 110 16 116 16 Z" fill="${dark}"/>
    </g>
    <circle cx="68" cy="60" r="19" fill="#fff" stroke="${dark}" stroke-width="3"/>
    <text x="68" y="${60 + fs * 0.36}" text-anchor="middle" font-size="${fs}" font-weight="900" fill="#2b2230" font-family="inherit">${label}</text>
  </g>
</svg>`;
}

// 주사위 한 개의 눈
const PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };
export function dieSVG(n) {
  const dots = (PIPS[n] || []).map(([x, y]) => `<circle cx="${22 + x * 28}" cy="${22 + y * 28}" r="8" fill="${n === 1 ? '#e0414f' : '#2b2230'}"/>`).join('');
  return `<svg class="die" viewBox="0 0 100 100"><rect x="4" y="4" width="92" height="92" rx="20" fill="#fff" stroke="#2b2230" stroke-width="5"/>${dots}</svg>`;
}

// 효과음(파일 없이 소리를 만든다). 첫 클릭 뒤에만 소리가 난다(브라우저 규칙).
let ctx = null; let on = true;
export function soundOn(v) { if (v != null) on = v; return on; }
function ac() { if (!ctx) { try { ctx = new AudioContext(); } catch { return null; } } if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function tone(freq, dur, type = 'sine', vol = 0.15, when = 0) {
  if (!on) return; const c = ac(); if (!c) return;
  const t = c.currentTime + when; const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  unlock() { ac(); },
  roll() { tone(520 + Math.random() * 200, 0.04, 'square', 0.05); },
  step() { tone(660, 0.07, 'triangle', 0.18); tone(880, 0.09, 'triangle', 0.14, 0.06); },
  miss() { tone(220, 0.06, 'sine', 0.06); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.2, i * 0.13)); },
  fanfare() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'square', 0.1, i * 0.16)); },
  join() { tone(880, 0.08, 'sine', 0.1); },
};
