// 선생님(TV·전자칠판) 화면. 이 화면이 심판이다: 주사위를 굴리고, 순위와 점수를 매겨 방 문서에 적는다.
import { backend, isMock, configured } from './net.js';
import * as G from './game.js';
import { horseSVG, dieSVG, sfx, soundOn, coat } from './art.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'dk-tv-room' + (isMock ? '-mock' : '');

let net; let uid; let code = null; let room = null; let players = [];
let unsubRoom = null; let unsubPlayers = null;
let view = ''; // 지금 그려진 화면(같은 화면이면 부분만 바꾼다)
let resultTab = 'round';
let fast = localStorage.getItem('dk-fast') === '1';
soundOn(localStorage.getItem('dk-sound') !== '0');

// ───────── 시작 ─────────
(async function start() {
  net = await backend();
  uid = await net.signIn();
  const saved = localStorage.getItem(SAVE);
  if (saved) {
    const r = await net.getRoom(saved).catch(() => null);
    if (r && r.owner === uid && r.phase !== 'final') return open(saved);
  }
  drawHome();
})().catch((e) => { $app.innerHTML = `<div class="center-msg">서버에 연결하지 못했어요.<br><small>${esc(e.message)}</small></div>`; });

addEventListener('pointerdown', () => sfx.unlock(), { once: true });

function drawHome() {
  view = 'home';
  $app.innerHTML = `
  <div class="tv-home">
    <div class="home-title">${horseSVG(7, { cls: 'run big' })}<h1>주사위 경마</h1></div>
    <p class="home-sub">두 주사위의 합 → 곱 → 세 주사위의 합, 세 판을 달려요.<br>어떤 수가 가장 잘 나올지 예측해 보세요!</p>
    <button class="btn huge" id="make">방 만들기</button>
    ${!configured && !isMock ? '<p class="warn">아직 서버(Firebase) 설정이 없어 이 컴퓨터 안에서만 되는 시험판으로 돌아가요.</p>' : ''}
    ${isMock ? '<p class="warn">시험판(가짜 서버)이에요.</p>' : ''}
  </div>`;
  document.getElementById('make').onclick = makeRoom;
}

async function makeRoom() {
  const btn = document.getElementById('make'); btn.disabled = true; btn.textContent = '만드는 중…';
  for (let i = 0; i < 8; i++) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    try {
      await net.createRoom(c, { owner: uid, phase: 'lobby', round: 0, kinds: [...G.ORDER], race: null, results: [null, null, null], scores: {} });
      await net.clearPlayers(c).catch(() => {}); // 오래된 같은 번호 방의 학생 목록 지우기
      localStorage.setItem(SAVE, c);
      return open(c);
    } catch (e) { /* 이미 쓰는 번호: 다른 번호로 */ }
  }
  btn.disabled = false; btn.textContent = '다시 만들기';
  alert('방을 만들지 못했어요. 인터넷 연결을 확인해 주세요.');
}

function open(c) {
  code = c;
  unsubRoom?.(); unsubPlayers?.();
  unsubRoom = net.onRoom(code, (r) => { room = r; render(); }, (e) => console.warn(e));
  unsubPlayers = net.onPlayers(code, (list) => {
    const before = players.length;
    players = list.filter((p) => p.name).sort((a, b) => String(a.name).localeCompare(b.name, 'ko'));
    if (players.length > before && view === 'lobby') sfx.join();
    render();
  }, (e) => console.warn(e));
}

const kidURL = () => {
  const u = new URL('index.html', location.href);
  u.search = ''; u.searchParams.set('room', code); if (isMock) u.searchParams.set('mock', '');
  return u.toString().replace('mock=', 'mock');
};
const kindOf = () => room.kinds[room.round];
const pickKey = (r = room.round) => 'p' + r;

// ───────── 화면 고르기 ─────────
function render() {
  if (!room) return;
  if (room.phase === 'lobby') drawLobby();
  else if (room.phase === 'pick') drawPick();
  else if (room.phase === 'race') drawRace();
  else if (room.phase === 'result') drawResult();
  else if (room.phase === 'final') drawFinal();
}

function topBar(title) {
  return `<header class="tv-top">
    <div class="tt-left"><b class="logo">🏇 주사위 경마</b><span class="tt-title">${title}</span></div>
    <div class="tt-right">
      <span class="tt-code">접속코드 <b>${code}</b></span>
      <span class="tt-count">👦👧 ${players.length}명</span>
      <button class="btn small ghost" id="snd">${soundOn() ? '🔊' : '🔇'}</button>
      <button class="btn small ghost" id="menu">⋯</button>
    </div>
  </header>`;
}
function bindTop() {
  const s = document.getElementById('snd');
  if (s) s.onclick = () => { soundOn(!soundOn()); localStorage.setItem('dk-sound', soundOn() ? '1' : '0'); s.textContent = soundOn() ? '🔊' : '🔇'; };
  const m = document.getElementById('menu');
  if (m) m.onclick = () => {
    const what = prompt('번호를 넣으세요\n1: 학생 접속 안내(QR) 다시 보기\n2: 지금 판을 처음부터(예측 다시 받기)\n3: 바로 최종 발표\n4: 방 닫고 새 방 만들기');
    if (what === '1') showJoinOverlay();
    if (what === '2') restartRound();
    if (what === '3') goFinal();
    if (what === '4') { localStorage.removeItem(SAVE); unsubRoom?.(); unsubPlayers?.(); room = null; drawHome(); }
  };
}

function qrSVG(text, cell = 8) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

// ───────── 대기실 ─────────
function drawLobby() {
  view = 'lobby';
  const url = kidURL();
  $app.innerHTML = `${topBar('학생들이 들어오는 중')}
  <main class="lobby">
    <section class="join-card">
      <div class="qr">${qrSVG(url)}</div>
      <div class="join-info">
        <div class="join-label">접속코드</div>
        <div class="join-code">${code}</div>
        <div class="join-url">${esc(url.replace(/^https?:\/\//, ''))}</div>
        <p class="join-help">QR을 찍거나 주소에 들어가서<br>닉네임만 넣으면 돼요.</p>
      </div>
    </section>
    <section class="lobby-side">
      <h2>들어온 친구 <b>${players.length}</b>명</h2>
      <div class="chips" id="chips">${playerChips()}</div>
      <div class="kind-pick">
        <h3>첫 판 고르기</h3>
        ${kindButtons()}
      </div>
    </section>
  </main>`;
  bindTop(); bindChips(); bindKinds();
}
function playerChips(mark) {
  if (!players.length) return '<p class="muted">아직 아무도 없어요</p>';
  return players.map((p) => `<button class="chip ${mark && p[mark] != null ? 'done' : ''}" data-uid="${p.uid}">${mark && p[mark] != null ? '✔ ' : ''}${esc(p.name)}</button>`).join('');
}
function bindChips() {
  document.querySelectorAll('.chip[data-uid]').forEach((b) => b.onclick = async () => {
    const p = players.find((x) => x.uid === b.dataset.uid);
    if (p && confirm(`「${p.name}」을(를) 방에서 내보낼까요?`)) await net.deletePlayer(code, p.uid);
  });
}
function kindButtons() {
  const r = room.round; const next = room.kinds[r];
  return `<div class="kinds">${G.ORDER.map((k) => `
    <button class="kind-btn ${k === next ? 'on' : ''}" data-kind="${k}">
      <span class="kb-dice">${'🎲'.repeat(G.KINDS[k].dice)}</span>
      <b>${G.KINDS[k].name}</b>
      <small>${G.KINDS[k].choices[0]}~${G.KINDS[k].choices.at(-1)}번 말</small>
    </button>`).join('')}</div>
    <button class="btn huge" id="startPick">${r + 1}판 예측 시작 ▶</button>`;
}
function bindKinds() {
  let chosen = room.kinds[room.round];
  document.querySelectorAll('.kind-btn').forEach((b) => b.onclick = () => {
    chosen = b.dataset.kind;
    document.querySelectorAll('.kind-btn').forEach((x) => x.classList.toggle('on', x === b));
  });
  document.getElementById('startPick').onclick = async () => {
    if (!players.length && !confirm('아직 들어온 학생이 없어요. 그래도 시작할까요?')) return;
    const kinds = [...room.kinds]; kinds[room.round] = chosen;
    await net.updateRoom(code, { phase: 'pick', kinds, race: null });
  };
}
function showJoinOverlay() {
  const d = document.createElement('div'); d.className = 'overlay';
  d.innerHTML = `<div class="join-card big">${'<div class="qr">' + qrSVG(kidURL()) + '</div>'}<div class="join-info"><div class="join-label">접속코드</div><div class="join-code">${code}</div><div class="join-url">${esc(kidURL().replace(/^https?:\/\//, ''))}</div><p class="join-help">아무 곳이나 누르면 닫혀요</p></div></div>`;
  d.onclick = () => d.remove(); document.body.appendChild(d);
}

// ───────── 예측 받기 ─────────
function drawPick() {
  const k = G.KINDS[kindOf()]; const key = pickKey();
  const done = players.filter((p) => p[key] != null).length;
  if (view === 'pick') { // 학생 목록만 바꾼다
    document.getElementById('chips').innerHTML = playerChips(key); bindChips();
    document.getElementById('pickCount').textContent = `${done} / ${players.length}`;
    document.getElementById('pickBar').style.width = (players.length ? done / players.length * 100 : 0) + '%';
    document.querySelector('.tt-count').textContent = `👦👧 ${players.length}명`;
    return;
  }
  view = 'pick';
  $app.innerHTML = `${topBar(`${room.round + 1}판 · ${k.name}`)}
  <main class="pick">
    <section class="pick-main">
      <div class="round-badge">${room.round + 1}판</div>
      <h1 class="pick-title">${'🎲'.repeat(k.dice)} ${k.name}</h1>
      <p class="pick-desc">주사위 ${k.dice}개를 굴려 ${k.dice === 2 && k.op === '×' ? '두 눈을 곱한' : '눈을 모두 더한'} 값의 말이 한 칸 앞으로!<br>
        결승선은 <b>${k.length}칸</b>. 어떤 번호의 말이 가장 먼저 도착할까요?</p>
      <div class="horse-row">${k.choices.filter((_, i) => i % Math.ceil(k.choices.length / 8) === 0).slice(0, 8).map((v) => horseSVG(v, { cls: 'run' })).join('')}</div>
      <p class="pick-ask">각자 디벗에서 <b>응원할 말 번호</b>를 하나 골라요.<br><small>마감하면 바꿀 수 없어요!</small></p>
    </section>
    <section class="lobby-side">
      <h2>고른 친구 <b id="pickCount">${done} / ${players.length}</b></h2>
      <div class="progress"><i id="pickBar" style="width:${players.length ? done / players.length * 100 : 0}%"></i></div>
      <div class="chips" id="chips">${playerChips(key)}</div>
      <button class="btn huge" id="close">마감하고 출발! 🏁</button>
      <button class="btn small ghost" id="back">← 판 종류 다시 고르기</button>
    </section>
  </main>`;
  bindTop(); bindChips();
  document.getElementById('back').onclick = () => net.updateRoom(code, { phase: 'lobby' });
  document.getElementById('close').onclick = async () => {
    const left = players.filter((p) => p[key] == null).length;
    const horses = [...new Set(players.map((p) => p[key]).filter((v) => v != null))];
    if (!horses.length) { alert('아직 아무도 말을 고르지 않았어요.'); return; }
    if (left && !confirm(`아직 ${left}명이 고르지 않았어요. 마감할까요?`)) return;
    const race = G.newRace(kindOf(), horses);
    await net.updateRoom(code, { phase: 'race', race: packRace(race) });
  };
}

// ───────── 경주 ─────────
let racer = null; // { race, timer, ... } 이 화면에서 도는 경주
function packRace(r) {
  return { kind: r.kind, horses: r.horses, pos: r.pos, at: r.at, rolls: r.rolls, counts: r.counts, last: r.last, winner: r.winner };
}
function unpack(o) {
  const r = G.newRace(o.kind, o.horses.map(Number));
  for (const k of Object.keys(o.pos || {})) { r.pos[k] = o.pos[k]; r.at[k] = (o.at || {})[k] || 0; }
  r.rolls = o.rolls || 0; r.counts = { ...(o.counts || {}) }; r.last = o.last || null; r.winner = o.winner ?? null;
  return r;
}
function ownersOf(v, round = room.round) {
  return players.filter((p) => p['p' + round] === v).map((p) => p.name);
}
function ownersText(v, round) {
  const o = ownersOf(v, round);
  if (!o.length) return '';
  return o.length <= 3 ? o.map(esc).join(', ') : `${o.slice(0, 2).map(esc).join(', ')} 외 ${o.length - 2}명`;
}

function drawRace() {
  if (view === 'race' && racer) return;
  view = 'race';
  const race = unpack(room.race);
  const k = G.KINDS[race.kind];
  const n = race.horses.length;
  $app.innerHTML = `${topBar(`${room.round + 1}판 · ${k.name}`)}
  <main class="race">
    <section class="race-head">
      <div class="dice-box" id="dice">${(race.last?.faces || Array(k.dice).fill(1)).map(dieSVG).join('')}</div>
      <div class="dice-eq" id="eq">${race.last ? eqText(race.kind, race.last.faces) : '준비~'}</div>
      <div class="caster" id="caster">곧 출발해요! 응원할 준비 됐나요?</div>
      <div class="race-ctl">
        <button class="btn small ghost" id="fast">${fast ? '⏩ 빠르게' : '▶ 보통'}</button>
        <button class="btn small ghost" id="pause">⏸ 잠깐</button>
      </div>
    </section>
    <section class="track" id="track" style="--lanes:${n};--len:${k.length}">
      ${race.horses.map((v, i) => `
        <div class="lane ${i % 2 ? 'odd' : ''}" data-v="${v}">
          <div class="lane-label"><b style="background:${coat(v)[0]}">${v}</b><span>${ownersText(v)}</span></div>
          <div class="lane-run">
            ${Array.from({ length: k.length }, (_, j) => `<i class="cell" style="left:${(j + 1) / (k.length + 1) * 100}%"></i>`).join('')}
            <div class="finish"></div>
            <div class="runner" id="h${v}" style="left:${race.pos[v] / (k.length + 1) * 100}%">${horseSVG(v)}</div>
          </div>
        </div>`).join('')}
    </section>
  </main>`;
  bindTop();
  document.getElementById('fast').onclick = (e) => { fast = !fast; localStorage.setItem('dk-fast', fast ? '1' : '0'); e.target.textContent = fast ? '⏩ 빠르게' : '▶ 보통'; };
  const pauseBtn = document.getElementById('pause');
  pauseBtn.onclick = () => { racer.paused = !racer.paused; pauseBtn.textContent = racer.paused ? '▶ 계속' : '⏸ 잠깐'; if (!racer.paused) tick(); };
  racer = { race, paused: false, misses: 0, lastPub: 0, pubTimer: null, leader: null };
  setTimeout(() => { if (!race.winner) { say('출발~! 🏁'); tick(); } else finishRace(); }, 1500);
}
const eqText = (kind, f) => `${f.join(kind === 'prod' ? ' × ' : ' + ')} = <b>${G.valueOf(kind, f)}</b>`;

function say(text, cls = '') {
  const c = document.getElementById('caster'); if (!c) return;
  c.className = 'caster ' + cls; c.innerHTML = text;
  c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
}

const CHEERS = ['{n}번 말 앞으로! 와~', '{n}번 말 한 칸 쑥!', '달려라 {n}번 말!', '{n}번 말 힘내라~!', '{n}번 말 다그닥 다그닥!', '{n}번 말이 나왔어요!'];
const pickCheer = (n) => CHEERS[Math.floor(Math.random() * CHEERS.length)].replace('{n}', n);

function tick() {
  if (!racer || racer.paused || view !== 'race') return;
  const { race } = racer; const k = G.KINDS[race.kind];
  if (race.winner != null) return;
  // 주사위가 데굴데굴 구르는 모습
  const box = document.getElementById('dice'); const eq = document.getElementById('eq');
  const quick = racer.misses >= 8; // 한참 아무도 못 움직이면 빨리 굴린다
  const spin = quick ? 0 : (fast ? 2 : 4);
  let s = 0;
  const roll = () => {
    if (!racer || view !== 'race') return;
    if (s < spin) {
      box.innerHTML = G.rollFaces(race.kind).map(dieSVG).join(''); box.classList.add('shake'); sfx.roll(); s++;
      return setTimeout(roll, 60);
    }
    box.classList.remove('shake');
    const faces = G.rollFaces(race.kind);
    const res = G.step(race, faces);
    box.innerHTML = faces.map(dieSVG).join('');
    eq.innerHTML = eqText(race.kind, faces);
    if (res.moved) {
      racer.misses = 0;
      const el = document.getElementById('h' + res.value);
      el.style.left = (race.pos[res.value] / (k.length + 1) * 100) + '%';
      el.classList.add('go'); setTimeout(() => el.classList.remove('go'), 700);
      document.querySelector(`.lane[data-v="${res.value}"]`)?.classList.add('flash');
      setTimeout(() => document.querySelector(`.lane[data-v="${res.value}"]`)?.classList.remove('flash'), 600);
      sfx.step();
      const lead = G.placing(race)[0].value;
      const left = k.length - race.pos[res.value];
      if (res.finished) say(`🏆 ${res.value}번 말 우승!!`, 'win');
      else if (left === 1) say(`${res.value}번 말, 결승선이 코앞이에요!`, 'hot');
      else if (lead === res.value && racer.leader !== lead && race.pos[lead] > 1) say(`${res.value}번 말이 선두로 나섰어요!`, 'hot');
      else say(pickCheer(res.value));
      racer.leader = lead;
    } else {
      racer.misses += 1; sfx.miss();
      if (!quick) say(G.possible(race.kind, res.value) ? `${res.value}! 이 번호를 고른 친구는 없네요` : `${res.value}…?`, 'dim');
      else if (racer.misses === 8) say('주사위를 빨리 굴려 볼게요 슝슝~', 'dim');
    }
    publish();
    if (res.finished) return setTimeout(finishRace, 600);
    const wait = res.moved ? (fast ? 550 : 1000) : (quick ? 40 : (fast ? 200 : 450));
    setTimeout(tick, wait);
  };
  roll();
}

// 학생 화면도 진행을 볼 수 있게 서버에 조금씩(1초에 한 번쯤) 적는다
function publish(now) {
  if (!racer) return;
  const doIt = () => { racer.lastPub = Date.now(); racer.pubTimer = null; net.updateRoom(code, { race: packRace(racer.race) }).catch(() => {}); };
  if (now) { clearTimeout(racer.pubTimer); return doIt(); }
  if (racer.pubTimer) return;
  racer.pubTimer = setTimeout(doIt, Math.max(0, 1000 - (Date.now() - racer.lastPub)));
}

async function finishRace() {
  const { race } = racer;
  clearTimeout(racer.pubTimer);
  sfx.win();
  document.getElementById('h' + race.winner)?.classList.add('winner');
  confetti();
  const summary = G.summarize(race);
  const results = [...(room.results || [null, null, null])];
  results[room.round] = summary;
  await new Promise((r) => setTimeout(r, 2600));
  await net.updateRoom(code, { race: packRace(race), results, scores: computeScores(results), phase: 'result' });
  racer = null;
}

function computeScores(results) {
  const out = {};
  for (const p of players) {
    const picks = [0, 1, 2].map((r) => (p['p' + r] ?? null));
    const sc = G.scoreOf(results, picks);
    out[p.uid] = { name: p.name, total: sc.total, bestCount: sc.bestCount, chance: sc.chance, per: sc.per };
  }
  return out;
}

async function restartRound() {
  if (!confirm(`${room.round + 1}판을 처음부터 다시 할까요? (학생들이 다시 골라요)`)) return;
  racer = null; view = '';
  const results = [...room.results]; results[room.round] = null;
  for (const p of players) await net.setPlayer(code, p.uid, { [pickKey()]: null }).catch(() => {});
  await net.updateRoom(code, { phase: 'lobby', race: null, results, scores: computeScores(results) });
}

// ───────── 결과표 ─────────
function drawResult() {
  if (view === 'result-' + resultTab) { return; }
  view = 'result-' + resultTab;
  const res = room.results[room.round]; if (!res) return;
  const k = G.KINDS[res.kind];
  const last = room.round >= G.ROUNDS - 1;
  $app.innerHTML = `${topBar(`${room.round + 1}판 결과 · ${k.name}`)}
  <main class="result">
    <div class="tabs">
      <button class="tab ${resultTab === 'round' ? 'on' : ''}" data-t="round">이번 판 등수</button>
      <button class="tab ${resultTab === 'chart' ? 'on' : ''}" data-t="chart">어떤 값이 몇 번?</button>
      <button class="tab ${resultTab === 'total' ? 'on' : ''}" data-t="total">누적 점수</button>
      <span class="grow"></span>
      ${last ? '<button class="btn" id="next">🏆 예측왕·가능성왕 발표</button>' : `<button class="btn" id="next">${room.round + 2}판으로 ▶</button>`}
    </div>
    <section class="result-body">${resultTab === 'round' ? roundTable(res) : resultTab === 'chart' ? chart(res) : totalTable()}</section>
  </main>`;
  bindTop();
  document.querySelectorAll('.tab').forEach((t) => t.onclick = () => { resultTab = t.dataset.t; drawResult(); });
  document.getElementById('next').onclick = async () => {
    resultTab = 'round';
    if (last) return goFinal();
    await net.updateRoom(code, { phase: 'lobby', round: room.round + 1, race: null });
  };
}

function roundTable(res) {
  const winner = res.winner;
  const rows = res.places.map((p) => {
    const imp = !G.possible(res.kind, p.value);
    return `<tr class="${p.place === 1 ? 'gold' : ''} ${imp ? 'imp' : ''}">
      <td class="pl">${p.place === 1 ? '🥇' : p.place === 2 ? '🥈' : p.place === 3 ? '🥉' : p.place + '등'}</td>
      <td class="hs">${horseSVG(p.value, { cls: 'mini' })}</td>
      <td class="nm"><b>${p.value}번 말</b> <small>${p.pos}칸 · 나올 방법 ${G.ways(res.kind)[p.value] || 0}가지</small>${imp ? '<div class="imp-note">곱으로는 나올 수 없는 수예요!</div>' : ''}</td>
      <td class="ow">${ownersOf(p.value).map(esc).join(', ') || '-'}</td>
      <td class="pt">${p.points}점</td></tr>`;
  }).join('');
  return `<div class="round-wrap">
    <div class="podium">${horseSVG(winner, { cls: 'run big' })}<div class="pod-t"><b>${winner}번 말 우승!</b><span>주사위를 ${res.rolls}번 굴렸어요</span></div></div>
    <table class="rank"><tbody>${rows}</tbody></table></div>`;
}

function chart(res) {
  const kind = res.kind; const vals = G.possibleValues(kind);
  const w = G.ways(kind); const T = G.total(kind);
  const maxC = Math.max(1, ...vals.map((v) => res.counts[v] || 0), ...vals.map((v) => res.rolls * w[v] / T));
  const onTrack = new Set(res.places.map((p) => p.value));
  const best = G.bestValues(kind);
  const bars = vals.map((v) => {
    const c = res.counts[v] || 0; const exp = res.rolls * w[v] / T;
    return `<div class="bar ${onTrack.has(v) ? 'on' : ''} ${best.includes(v) ? 'best' : ''}">
      <div class="bar-area"><div class="bar-fill" style="height:${c / maxC * 100}%;${onTrack.has(v) ? `background:${coat(v)[0]};border-color:${coat(v)[1]}` : ''}"><span>${c}</span></div>
        <div class="bar-exp" style="bottom:${exp / maxC * 100}%"></div></div>
      <div class="bar-v">${v}</div><div class="bar-w">${w[v]}</div></div>`;
  }).join('');
  const impPicked = res.places.filter((p) => !G.possible(kind, p.value)).map((p) => p.value);
  return `<div class="chart-wrap">
    <div class="chart" style="--n:${vals.length}">${bars}</div>
    <div class="chart-legend">
      <span><i class="lg-bar"></i> 이번 판에 실제로 나온 횟수 (모두 ${res.rolls}번)</span>
      <span><i class="lg-exp"></i> ${res.rolls}번 굴리면 보통 나오는 횟수</span>
      <span class="lg-w">아래 작은 수 = 나올 수 있는 방법 수 (모두 ${T}가지)</span>
    </div>
    <p class="chart-note">가장 잘 나오는 값은 <b>${best.join(', ')}</b> (${G.fraction(kind, best[0])})
      ${kind === 'prod' ? `· 곱으로 나올 수 있는 수는 1~36 중 <b>${vals.length}개</b>뿐이에요.${impPicked.length ? ` (${impPicked.join(', ')}은(는) 나올 수 없어요)` : ''}` : ''}</p>
  </div>`;
}

function rankedPlayers() {
  const sc = room.scores || {};
  const list = players.map((p) => ({ ...p, score: sc[p.uid] || { total: 0, bestCount: 0, chance: 0, per: [] } }));
  list.sort((a, b) => (b.score.total - a.score.total) || (b.score.chance - a.score.chance) || a.name.localeCompare(b.name, 'ko'));
  let place = 0; let prev = null;
  list.forEach((p, i) => { if (!prev || prev.score.total !== p.score.total) place = i + 1; p.place = place; prev = p; });
  return list;
}

function totalTable() {
  const list = rankedPlayers();
  const rounds = [0, 1, 2].filter((r) => room.results[r]);
  const half = Math.ceil(list.length / 2);
  const table = (part) => `<table class="rank total"><thead><tr><th></th><th>이름</th>${rounds.map((r) => `<th>${r + 1}판<small>${G.KINDS[room.results[r].kind].short}</small></th>`).join('')}<th>합계</th></tr></thead><tbody>
    ${part.map((p) => `<tr class="${p.place === 1 ? 'gold' : ''}"><td class="pl">${p.place}</td><td class="nm">${esc(p.name)}</td>
      ${rounds.map((r) => { const x = p.score.per[r]; return `<td class="sm">${x && x.value != null ? `<span class="pv ${x.best ? 'best' : ''} ${x.possible === false ? 'imp' : ''}">${x.value}</span> ${x.points}` : '-'}</td>`; }).join('')}
      <td class="pt">${p.score.total}</td></tr>`).join('')}</tbody></table>`;
  return `<div class="total-wrap">${table(list.slice(0, half))}${list.length > 1 ? table(list.slice(half)) : ''}</div>
    <p class="chart-note"><span class="pv best">7</span> 처럼 테두리가 있는 수 = 그 판에서 가장 잘 나오는 값을 고른 것</p>`;
}

// ───────── 최종 발표 ─────────
async function goFinal() {
  await net.updateRoom(code, { phase: 'final' });
}
function drawFinal() {
  if (view === 'final') return;
  view = 'final';
  const list = rankedPlayers();
  const aw = G.awards(list);
  const names = (arr) => arr.length ? arr.map((p) => esc(p.name)).join(', ') : '-';
  const played = [0, 1, 2].filter((r) => room.results[r]);
  $app.innerHTML = `${topBar('최종 발표')}
  <main class="final">
    <section class="award-row">
      <div class="award gold-card hidden" id="aw1">
        <div class="aw-icon">👑</div><div class="aw-title">예측왕</div>
        <div class="aw-name">${names(aw.predict)}</div>
        <div class="aw-why">${aw.predict[0] ? `총점 ${aw.predict[0].score.total}점` : ''}</div>
      </div>
      <div class="award blue-card hidden" id="aw2">
        <div class="aw-icon">🎯</div><div class="aw-title">가능성왕</div>
        <div class="aw-name">${names(aw.chance)}</div>
        <div class="aw-why">${aw.chance[0] ? `가장 잘 나오는 값을 ${aw.chance[0].score.bestCount}번 골랐어요` : ''}</div>
      </div>
    </section>
    <section class="final-bottom">
      <div class="learn">
        <h3>오늘 알게 된 것</h3>
        ${played.map((r) => { const kd = room.results[r].kind; const b = G.bestValues(kd); return `<p><b>${G.KINDS[kd].name}</b>: 가장 잘 나오는 값은 <b class="big">${b.join(', ')}</b> <small>(${G.fraction(kd, b[0])})</small></p>`; }).join('')}
        <p class="muted">가능성이 높아도 꼭 이기는 건 아니에요. 그래도 여러 번 하면 가능성이 높은 값이 더 자주 나와요!</p>
      </div>
      <div class="top10"><h3>누적 점수</h3>
        <ol>${list.slice(0, 10).map((p) => `<li><span class="pl">${p.place}</span><span class="nm">${esc(p.name)}</span><span class="pt">${p.score.total}점</span></li>`).join('')}</ol>
      </div>
    </section>
    <div class="final-ctl"><button class="btn" id="reveal">발표하기 🥁</button> <button class="btn ghost" id="again">새 방으로 다시 하기</button></div>
  </main>`;
  bindTop();
  let step = 0;
  document.getElementById('reveal').onclick = (e) => {
    step++;
    if (step === 1) { document.getElementById('aw1').classList.remove('hidden'); sfx.fanfare(); confetti(); e.target.textContent = '다음 발표 🥁'; }
    if (step === 2) { document.getElementById('aw2').classList.remove('hidden'); sfx.fanfare(); confetti(); e.target.remove(); }
  };
  document.getElementById('again').onclick = () => { if (confirm('새 방을 만들까요? 학생들은 새 코드로 다시 들어와야 해요.')) { localStorage.removeItem(SAVE); unsubRoom?.(); unsubPlayers?.(); room = null; players = []; drawHome(); } };
}

function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff', '#ff9f45'];
  for (let i = 0; i < 90; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%'; p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.8 + 's'; p.style.animationDuration = 2 + Math.random() * 1.5 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 4500);
}
