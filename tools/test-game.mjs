// 규칙 시험: node tools/test-game.mjs
import * as G from '../js/game.js';

let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log('✘', msg); } else console.log('✔', msg); };

const s = G.ways('sum');
ok(s[7] === 6 && s[2] === 1 && s[12] === 1, '합: 7은 6가지, 2·12는 1가지');
ok(Object.values(s).reduce((a, b) => a + b, 0) === 36, '합: 전체 36');
const p = G.ways('prod');
ok(p[6] === 4 && p[12] === 4 && p[7] === 0 && p[1] === 1, '곱: 6·12는 4가지, 7은 0가지');
ok(G.possibleValues('prod').length === 18, '곱: 나올 수 있는 값 18개');
ok(JSON.stringify(G.bestValues('prod')) === '[6,12]', '곱: 가장 잘 나오는 값 6, 12');
const t = G.ways('tri');
ok(t[10] === 27 && t[11] === 27 && t[3] === 1, '세 주사위: 10·11은 27가지');
ok(Object.values(t).reduce((a, b) => a + b, 0) === 216, '세 주사위: 전체 216');

// 경주: 7, 2, 12 말. 7이 먼저 끝까지 가게 굴린다.
const race = G.newRace('sum', [7, 12, 2]);
G.step(race, [1, 1]); // 2
G.step(race, [6, 6]); // 12
G.step(race, [3, 4]); // 7
G.step(race, [1, 1]); // 2 → 2가 2칸, 12 1칸, 7 1칸
let r;
for (let i = 0; i < 7; i++) r = G.step(race, [3, 4]);
ok(r.finished && race.winner === 7, '7이 8칸에 닿아 우승');
const pl = G.placing(race);
ok(pl[0].value === 7 && pl[0].points === 10, '1등 7, 10점');
ok(pl[1].value === 2 && pl[1].points === 8, '2등 2(2칸)');
ok(pl[2].value === 12 && pl[2].points === 6, '3등 12');
const after = G.step(race, [6, 6]);
ok(!after.moved && race.pos[12] === 1, '우승 뒤에는 말이 안 움직임');

// 곱 판: 7을 고르면 0점
const pr = G.newRace('prod', [6, 7]);
for (let i = 0; i < 6; i++) G.step(pr, [2, 3]);
const pp = G.placing(pr);
ok(pp.find((x) => x.value === 7).points === 0, '곱 7은 0점');
ok(pp.find((x) => x.value === 6).points === 10, '곱 6 우승 10점');

// 같은 칸이면 먼저 닿은 말이 앞
const tie = G.newRace('sum', [5, 9, 3]);
G.step(tie, [4, 5]); G.step(tie, [1, 4]);
const tp = G.placing(tie);
ok(tp[0].value === 9 && tp[1].value === 5, '같은 칸이면 먼저 닿은 9가 앞');
ok(tp[2].value === 3 && tp[2].points === 1 && tp[2].place === 3, '못 간 말은 1점');

// 누적 점수와 상
const results = [G.summarize(race), G.summarize(pr), null];
const a = { name: '가', score: G.scoreOf(results, [7, 6]) };
const b = { name: '나', score: G.scoreOf(results, [2, 7]) };
ok(a.score.total === 20 && a.score.bestCount === 2, '가: 20점, 최고 값 2번');
ok(b.score.total === 8 && b.score.bestCount === 0, '나: 8점');
const aw = G.awards([a, b]);
ok(aw.predict[0].name === '가' && aw.chance[0].name === '가', '예측왕·가능성왕 가');

// 무작위 경주가 언제나 끝나는지
for (const kind of G.ORDER) {
  let maxRolls = 0;
  for (let n = 0; n < 300; n++) {
    const picks = G.possibleValues(kind).sort(() => Math.random() - 0.5).slice(0, 1 + (n % 6));
    const rc = G.newRace(kind, picks);
    while (!rc.winner) G.step(rc, G.rollFaces(kind));
    maxRolls = Math.max(maxRolls, rc.rolls);
  }
  console.log(`  ${kind}: 300판 중 가장 긴 판 ${maxRolls}번 굴림`);
}

console.log(fail ? `✘ ${fail}개 실패` : '모두 통과');
process.exit(fail ? 1 : 0);
