// class-test.mjs — 가짜 서버(?mock)로 세 판을 끝까지: TV 탭 하나 + 학생 탭 넷
//   node tools/serve.mjs 8140   (다른 창에서)
//   node tools/cdp.mjs tools/class-test.mjs
// 화면은 작업/캡처/ 에 찍는다.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT || join(ROOT, '작업', '캡처');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
// REAL=1: 진짜 Firestore 로(학생 탭은 서로 다른 기기처럼 따로 로그인)
const REAL = !!process.env.REAL;
const M = REAL ? '' : 'mock';
export const options = { width: 1366, height: 768 };

const PICKS = [
  { name: '하늘', v: [7, 6, 10] },
  { name: '바다', v: [7, 7, 11] },
  { name: '민준', v: [2, 12, 3] },
  { name: '서윤', v: [12, 5, 18] },
];

export default async function (tv) {
  const fails = [];
  const ok = (c, what) => { console.log((c ? '  ✔ ' : '  ✘ ') + what); if (!c) fails.push(what); };
  const click = (t, sel) => t.eval(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const front = (t) => t.send('Page.bringToFront');
  const shot = async (t, f) => { await front(t); await t.sleep(300); await t.shot(join(OUT, f)); };

  await tv.goto(BASE + 'tv.html?' + M);
  await tv.eval(`localStorage.clear(); localStorage.setItem('dk-fast','1'); localStorage.setItem('dk-sound','0'); location.reload()`);
  await tv.sleep(800);
  await tv.waitFor(`!!document.querySelector('#make')`);
  await shot(tv, '01-tv-home.png');
  await click(tv, '#make');
  await tv.waitFor(`!!document.querySelector('.join-code')`);
  const code = await tv.eval(`document.querySelector('.join-code').textContent`);
  ok(/^\d{4}$/.test(code), '방 코드 4자리: ' + code);
  ok(await tv.eval(`!!document.querySelector('.qr svg')`), 'QR이 그려짐');

  const kids = [];
  for (let i = 0; i < PICKS.length; i++) {
    const k = await tv.newPage({ isolated: REAL });
    await k.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await k.goto(BASE + `index.html?${M}&room=${code}&uid=k${i}`);
    await k.waitFor(`!!document.querySelector('#name')`);
    await k.eval(`document.querySelector('#name').value = ${JSON.stringify(PICKS[i].name)}; document.querySelector('#go').click()`);
    kids.push(k);
  }
  await kids[0].waitFor(`!!document.querySelector('.k-center')`);
  await shot(kids[0], '02-kid-wait.png');
  await tv.waitFor(`document.querySelectorAll('.chip').length === 4`);
  ok(true, '학생 4명이 대기실에 보임');
  await shot(tv, '03-tv-lobby.png');

  for (let r = 0; r < 3; r++) {
    await front(tv);
    await tv.waitFor(`!!document.querySelector('#startPick')`);
    await click(tv, '#startPick');
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i]; const v = PICKS[i].v[r];
      await k.waitFor(`!!document.querySelector('.k-num[data-v="${v}"]')`);
      await k.eval(`document.querySelector('.k-num[data-v="${v}"]').click()`);
      await k.waitFor(`!!document.querySelector('.k-mine')`);
    }
    if (r === 1) await shot(kids[2], '05-kid-pick-prod.png');
    await front(tv);
    await tv.waitFor(`document.querySelectorAll('.chip.done').length === 4`);
    if (r === 0) await shot(tv, '04-tv-pick.png');
    await click(tv, '#close');
    if (REAL && r === 0) {
      await tv.waitFor(`!!document.querySelector('.track')`);
      const res = await kids[0].eval(`(async () => { const n = await (await import(new URL('js/net.js', location.href).href)).backend(); const u = await n.signIn(); try { await n.setPlayer('${code}', u, { p0: 2 }); return 'written'; } catch (e) { return 'denied'; } })()`);
      ok(res === 'denied', '마감 뒤에 말 번호를 바꾸려 하면 서버가 거절 (' + res + ')');
      const res2 = await kids[0].eval(`(async () => { const n = await (await import(new URL('js/net.js', location.href).href)).backend(); try { await n.updateRoom('${code}', { phase: 'final' }); return 'written'; } catch (e) { return 'denied'; } })()`);
      ok(res2 === 'denied', '학생은 방 문서를 못 고침 (' + res2 + ')');
    }
    await tv.waitFor(`!!document.querySelector('.track')`);
    const lanes = await tv.eval(`document.querySelectorAll('.lane').length`);
    const expect = new Set(PICKS.map((p) => p.v[r])).size;
    ok(lanes === expect, `${r + 1}판: 고른 말만 트랙에 (${lanes}/${expect})`);
    await tv.sleep(7000);
    await shot(tv, `06-tv-race-${r + 1}.png`);
    if (r === 0) await shot(kids[0], '07-kid-race.png');
    await front(tv);
    await tv.waitFor(`!!document.querySelector('.tabs')`, 240000);
    ok(true, `${r + 1}판 경주가 끝나 결과표가 나옴`);
    await shot(tv, `08-tv-result-${r + 1}.png`);
    if (r === 1) {
      ok(await tv.eval(`!!document.querySelector('.imp-note')`), '곱 판: 7을 고른 말에 「나올 수 없는 수」 표시');
      const p7 = await tv.eval(`[...document.querySelectorAll('.rank tr')].find(tr => tr.textContent.includes('7번 말')).querySelector('.pt').textContent`);
      ok(p7 === '0점', '곱 판: 7은 0점 (' + p7 + ')');
      await shot(kids[1], '09-kid-result-imp.png');
    }
    await front(tv);
    await click(tv, '.tab[data-t="chart"]');
    await tv.sleep(400);
    await shot(tv, `10-tv-chart-${r + 1}.png`);
    await click(tv, '.tab[data-t="total"]');
    await tv.sleep(400);
    if (r === 2) await shot(tv, '11-tv-total.png');
    await shot(kids[0], `12-kid-result-${r + 1}.png`);
    await front(tv);
    await click(tv, '#next');
  }
  await tv.waitFor(`!!document.querySelector('#reveal')`);
  await click(tv, '#reveal'); await tv.sleep(300); await click(tv, '#reveal');
  await tv.sleep(1200);
  await shot(tv, '13-tv-final.png');
  const names = await tv.eval(`[...document.querySelectorAll('.aw-name')].map(e => e.textContent)`);
  ok(names.every((n) => n && n !== '-'), '예측왕·가능성왕 이름: ' + names.join(' / '));
  for (let i = 0; i < kids.length; i++) await kids[i].waitFor(`!!document.querySelector('.k-big')`);
  await shot(kids[0], '14-kid-final.png');
  await shot(kids[1], '15-kid-final-2.png');
  console.log(fails.length ? `✘ ${fails.length}개 실패` : '모두 통과');
}
