// 학생 화면(디벗·휴대폰 세로). 닉네임만 넣고 들어와 판마다 말 번호 하나를 고른다.
import { backend, isMock } from './net.js';
import * as G from './game.js';
import { horseSVG, coat } from './art.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'dk-kid' + (isMock ? '-mock' : '');
const q = new URLSearchParams(location.search);

let net; let uid; let code = null; let room = null; let me = null;
let unsubRoom = null; let unsubMe = null; let view = '';
let sending = false;

(async function start() {
  net = await backend();
  uid = await net.signIn();
  const saved = JSON.parse(localStorage.getItem(SAVE) || 'null');
  const want = q.get('room');
  if (saved && (!want || want === saved.code)) {
    const p = await net.getPlayer(saved.code, uid).catch(() => null);
    const r = await net.getRoom(saved.code).catch(() => null);
    if (p && r) return enter(saved.code);
  }
  drawJoin(want || '', saved?.name || '');
})().catch((e) => { $app.innerHTML = `<div class="center-msg">서버에 연결하지 못했어요.<br><small>${esc(e.message)}</small></div>`; });

function drawJoin(c, name, err = '') {
  view = 'join';
  $app.innerHTML = `
  <main class="k-join">
    <div class="k-logo">${horseSVG(7, { cls: 'run' })}<h1>주사위 경마</h1></div>
    <label>접속코드<input id="code" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" value="${esc(c)}" autocomplete="off"></label>
    <label>닉네임<input id="name" maxlength="8" placeholder="8글자까지" value="${esc(name)}" autocomplete="off"></label>
    <p class="err">${esc(err)}</p>
    <button class="btn huge" id="go">들어가기</button>
  </main>`;
  const go = document.getElementById('go');
  const submit = async () => {
    const cv = document.getElementById('code').value.trim();
    const nv = document.getElementById('name').value.trim().replace(/\s+/g, ' ');
    if (!/^\d{4}$/.test(cv)) return drawJoin(cv, nv, '접속코드 4자리를 넣어 주세요.');
    if (!nv) return drawJoin(cv, nv, '닉네임을 넣어 주세요.');
    go.disabled = true; go.textContent = '들어가는 중…';
    try {
      const r = await net.getRoom(cv);
      if (!r || r.phase === 'final') return drawJoin(cv, nv, '그런 방이 없어요. 코드를 다시 확인해 주세요.');
      await net.setPlayer(cv, uid, { name: nv.slice(0, 8), at: Date.now() });
      localStorage.setItem(SAVE, JSON.stringify({ code: cv, name: nv }));
      enter(cv);
    } catch (e) { drawJoin(cv, nv, '들어가지 못했어요. 다시 눌러 주세요.'); }
  };
  go.onclick = submit;
  document.getElementById('name').onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  if (!c) document.getElementById('code').focus();
}

function enter(c) {
  code = c; view = '';
  unsubRoom?.(); unsubMe?.();
  unsubRoom = net.onRoom(code, (r) => { room = r; render(); }, () => {});
  unsubMe = net.onPlayer(code, uid, (p) => {
    if (!p && me) { // 선생님이 내보냈을 때
      me = null; unsubRoom?.(); unsubMe?.(); localStorage.removeItem(SAVE);
      return drawJoin('', '', '방에서 나왔어요. 다시 들어올 수 있어요.');
    }
    me = p; render();
  }, () => {});
}

function render() {
  if (!room || !me) return;
  const ph = room.phase;
  if (ph === 'lobby') drawWait();
  else if (ph === 'pick') drawPick();
  else if (ph === 'race') drawRace();
  else if (ph === 'result') drawResult();
  else if (ph === 'final') drawFinal();
}

const head = (sub) => `<header class="k-top"><span class="k-me">${esc(me.name)}</span><span class="k-sub">${sub}</span><span class="k-score">⭐ ${myScore().total}점</span></header>`;
const myScore = () => (room.scores && room.scores[uid]) || { total: 0, bestCount: 0, chance: 0, per: [] };

function drawWait() {
  const key = 'wait' + room.round;
  if (view === key) return; view = key;
  $app.innerHTML = `${head(room.round ? `${room.round}판 끝` : '대기 중')}
  <main class="k-center">
    <div class="k-bob">${horseSVG(1 + Math.floor(Math.random() * 12), { cls: 'run' })}</div>
    <h2>${room.round ? `${room.round + 1}판을 준비하고 있어요` : '잘 들어왔어요!'}</h2>
    <p>선생님이 경주를 고를 때까지 기다려요.<br>TV 화면을 봐 주세요 📺</p>
  </main>`;
}

function drawPick() {
  const kind = room.kinds[room.round]; const k = G.KINDS[kind];
  const key = 'p' + room.round; const mine = me[key];
  view = 'pick' + room.round;
  $app.innerHTML = `${head(`${room.round + 1}판`)}
  <main class="k-pick">
    <h2>${'🎲'.repeat(k.dice)} ${k.name}</h2>
    <p class="k-ask">어떤 수가 가장 잘 나올까요?<br><b>응원할 말</b>을 하나 골라요!</p>
    <div class="k-grid" style="--cols:${k.cols}">
      ${k.choices.map((v) => `<button class="k-num ${mine === v ? 'on' : ''}" data-v="${v}" style="--c:${coat(v)[0]};--d:${coat(v)[1]}">${v}</button>`).join('')}
    </div>
    <div class="k-chosen">${mine != null
      ? `<div class="k-mine">${horseSVG(mine, { cls: 'run' })}</div><p><b>${mine}번 말</b>을 응원해요!<br><small>선생님이 마감하기 전까지는 바꿀 수 있어요.</small></p>`
      : '<p class="muted">아직 고르지 않았어요</p>'}</div>
  </main>`;
  document.querySelectorAll('.k-num').forEach((b) => b.onclick = async () => {
    if (sending) return; sending = true;
    const v = Number(b.dataset.v);
    document.querySelectorAll('.k-num').forEach((x) => x.classList.toggle('on', x === b));
    try { await net.setPlayer(code, uid, { [key]: v, at: Date.now() }); }
    catch { alert('벌써 마감됐어요!'); }
    sending = false;
  });
}

function drawRace() {
  const race = room.race; if (!race) return;
  const k = G.KINDS[race.kind]; const v = me['p' + room.round];
  const horses = (race.horses || []).map(Number);
  const pos = race.pos || {};
  const sorted = [...horses].sort((a, b) => (pos[b] - pos[a]) || ((race.at || {})[a] - (race.at || {})[b]));
  const myPlace = v != null ? sorted.indexOf(v) + 1 : 0;
  const body = v == null
    ? '<p class="k-big">이번 판은 고르지 않았어요.<br>TV를 보며 친구들을 응원해요!</p>'
    : `<div class="k-myhorse">${horseSVG(v, { cls: 'run' })}</div>
      <p class="k-big"><b>${v}번 말</b> ${pos[v] || 0} / ${k.length}칸</p>
      <div class="k-mini"><i style="width:${(pos[v] || 0) / k.length * 100}%;background:${coat(v)[0]}"></i></div>
      <p class="k-place">지금 ${myPlace}등 ${myPlace === 1 ? '🔥' : ''}</p>`;
  const last = race.last ? `${race.last.faces.join(race.kind === 'prod' ? '×' : '+')} = ${race.last.value}` : '출발 준비';
  if (view !== 'race' + room.round) {
    view = 'race' + room.round;
    $app.innerHTML = `${head(`${room.round + 1}판 경주 중`)}<main class="k-center k-race"><p class="k-tv">📺 TV를 보며 응원해요!</p><div id="kr"></div><p class="k-last" id="kl"></p></main>`;
  }
  document.getElementById('kr').innerHTML = body;
  document.getElementById('kl').textContent = '🎲 ' + last;
}

function drawResult() {
  const key = 'result' + room.round;
  if (view === key) return; view = key;
  const res = room.results[room.round]; if (!res) return;
  const sc = myScore(); const mine = sc.per[room.round];
  const v = me['p' + room.round];
  let body;
  if (v == null) body = '<p class="k-big">이번 판은 고르지 않았어요.</p>';
  else {
    const row = res.places.find((p) => p.value === v);
    const imp = !G.possible(res.kind, v);
    const count = res.counts[v] || 0;
    body = `<div class="k-myhorse">${horseSVG(v, { cls: row && row.place === 1 ? 'run' : '' })}</div>
      <p class="k-big">${row && row.place === 1 ? '🏆 우승!' : row ? `${row.place}등` : ''}</p>
      <p class="k-pts">+${mine ? mine.points : 0}점</p>
      <div class="k-facts">
        <p>${v}은(는) ${res.rolls}번 중 <b>${count}번</b> 나왔어요.</p>
        <p>나올 수 있는 방법: <b>${G.ways(res.kind)[v] || 0}가지</b> / ${G.total(res.kind)}가지</p>
        ${imp ? '<p class="warn">곱으로는 나올 수 없는 수였어요! 그래서 0점이에요.</p>' : ''}
        ${mine && mine.best ? '<p class="good">가장 잘 나오는 값을 골랐어요! 🎯</p>' : ''}
      </div>`;
  }
  $app.innerHTML = `${head(`${room.round + 1}판 결과`)}
  <main class="k-center">
    <p class="k-win">${res.winner}번 말 우승!</p>
    ${body}
    <p class="k-total">지금까지 <b>${sc.total}점</b></p>
    <p class="muted">TV에서 결과표를 같이 봐요 📺</p>
  </main>`;
}

function drawFinal() {
  if (view === 'final') return; view = 'final';
  const all = Object.entries(room.scores || {}).map(([u, s]) => ({ uid: u, name: s.name, score: s }));
  all.sort((a, b) => (b.score.total - a.score.total) || (b.score.chance - a.score.chance));
  const sc = myScore();
  const place = all.findIndex((p) => p.uid === uid) + 1;
  const higher = all.filter((p) => p.score.total > sc.total).length + 1;
  const aw = G.awards(all);
  const isP = aw.predict.some((p) => p.uid === uid); const isC = aw.chance.some((p) => p.uid === uid);
  $app.innerHTML = `${head('최종')}
  <main class="k-center">
    ${isP ? '<div class="k-award gold">👑 예측왕!</div>' : ''}
    ${isC ? '<div class="k-award blue">🎯 가능성왕!</div>' : ''}
    <p class="k-big">총 <b>${sc.total}점</b></p>
    <p>${place ? `${all.length}명 중 ${higher}등` : ''}</p>
    <p>가장 잘 나오는 값을 <b>${sc.bestCount}번</b> 골랐어요.</p>
    <div class="k-facts">
      ${(sc.per || []).map((x, r) => x && room.results[r] ? `<p>${r + 1}판 ${G.KINDS[room.results[r].kind].short}: ${x.value ?? '-'}번 말 → ${x.points}점</p>` : '').join('')}
    </div>
    <p class="muted">TV에서 예측왕과 가능성왕을 발표해요!</p>
  </main>`;
  localStorage.removeItem(SAVE);
}
