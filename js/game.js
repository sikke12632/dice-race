// 주사위 경마의 규칙: 판 종류, 나올 수 있는 방법 수, 주사위 굴리기, 순위와 점수.
// 화면·서버와 상관없는 순수한 계산만 둔다(node 로도 시험한다).

export const KINDS = {
  sum: {
    id: 'sum', name: '두 주사위의 합', short: '합', dice: 2, op: '+', length: 8,
    choices: range(2, 12), cols: 4,
  },
  prod: {
    id: 'prod', name: '두 주사위의 곱', short: '곱', dice: 2, op: '×', length: 6,
    choices: range(1, 36), cols: 6,
  },
  tri: {
    id: 'tri', name: '세 주사위의 합', short: '세 주사위', dice: 3, op: '+', length: 6,
    choices: range(3, 18), cols: 4,
  },
};
export const ORDER = ['sum', 'prod', 'tri'];
export const ROUNDS = 3;

// 등수 점수: 1등 10, 2등 8, 3등 6, 4등 5, 5등 4, 6등 3, 그 밖에 한 칸이라도 간 말 2,
// 한 칸도 못 갔지만 나올 수는 있는 값 1, 나올 수 없는 값 0.
export const PLACE_POINTS = [10, 8, 6, 5, 4, 3];
export const MOVED_POINTS = 2;
export const STILL_POINTS = 1;

export function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

export function valueOf(kind, faces) {
  return kind === 'prod' ? faces[0] * faces[1] : faces.reduce((s, f) => s + f, 0);
}

// 값마다 나올 수 있는 방법 수(모든 눈의 짝을 센다). 전체는 36 또는 216.
const waysCache = {};
export function ways(kind) {
  if (waysCache[kind]) return waysCache[kind];
  const k = KINDS[kind];
  const w = {};
  for (const v of k.choices) w[v] = 0;
  const walk = (faces) => {
    if (faces.length === k.dice) { const v = valueOf(kind, faces); w[v] = (w[v] || 0) + 1; return; }
    for (let f = 1; f <= 6; f++) walk([...faces, f]);
  };
  walk([]);
  return (waysCache[kind] = w);
}
export function total(kind) { return KINDS[kind].dice === 3 ? 216 : 36; }
export function possible(kind, v) { return (ways(kind)[v] || 0) > 0; }
export function possibleValues(kind) { return KINDS[kind].choices.filter((v) => possible(kind, v)); }
export function bestValues(kind) {
  const w = ways(kind); const max = Math.max(...Object.values(w));
  return KINDS[kind].choices.filter((v) => w[v] === max);
}

export function rollFaces(kind, rnd = Math.random) {
  const faces = [];
  for (let i = 0; i < KINDS[kind].dice; i++) faces.push(1 + Math.floor(rnd() * 6));
  return faces;
}

// 경주 상태: horses 는 트랙에 나온 값(학생들이 고른 값)들.
// pos[v] 칸 수, at[v] 그 칸에 처음 닿은 굴림 번호(같은 칸이면 먼저 닿은 말이 앞선다).
export function newRace(kind, horses) {
  const pos = {}; const at = {};
  for (const v of horses) { pos[v] = 0; at[v] = 0; }
  return { kind, horses: [...horses].sort((a, b) => a - b), pos, at, rolls: 0, counts: {}, last: null, winner: null };
}

// 한 번 굴린 결과를 반영한다. 돌려주는 값: { value, moved(말이 움직였나), finished }
export function step(race, faces) {
  const value = valueOf(race.kind, faces);
  race.rolls += 1;
  race.counts[value] = (race.counts[value] || 0) + 1;
  race.last = { faces, value };
  let moved = false;
  if (race.winner == null && value in race.pos) {
    race.pos[value] += 1; race.at[value] = race.rolls; moved = true;
    if (race.pos[value] >= KINDS[race.kind].length) race.winner = value;
  }
  return { value, moved, finished: race.winner != null };
}

// 말(값)들의 순위. 같은 순위는 한 칸도 못 간 말끼리만 생긴다.
export function placing(race) {
  const order = [...race.horses].sort((a, b) =>
    (race.pos[b] - race.pos[a]) || (race.at[a] - race.at[b]) || (a - b));
  const out = []; let place = 0;
  order.forEach((v, i) => {
    const prev = order[i - 1];
    const tie = i > 0 && race.pos[v] === 0 && race.pos[prev] === 0;
    if (!tie) place = i + 1;
    out.push({ value: v, place, pos: race.pos[v], points: horsePoints(race.kind, v, place, race.pos[v]) });
  });
  return out;
}

export function horsePoints(kind, v, place, pos) {
  if (!possible(kind, v)) return 0;
  if (pos === 0) return STILL_POINTS;
  return place <= PLACE_POINTS.length ? PLACE_POINTS[place - 1] : MOVED_POINTS;
}

// 한 판의 결과표(방 문서에 그대로 저장한다)
export function summarize(race) {
  return {
    kind: race.kind, rolls: race.rolls, counts: { ...race.counts }, winner: race.winner,
    places: placing(race),
  };
}

// 학생 한 명의 누적 성적. results[r] 는 summarize 결과, picks[r] 는 그 판에 고른 값.
export function scoreOf(results, picks) {
  let totalPts = 0; let bestCount = 0; let chance = 0; const per = [];
  results.forEach((res, r) => {
    if (!res) { per.push(null); return; }
    const v = picks[r];
    if (v == null) { per.push({ value: null, points: 0, place: null }); return; }
    const row = res.places.find((p) => p.value === v);
    const points = row ? row.points : 0;
    totalPts += points;
    const w = ways(res.kind); const max = Math.max(...Object.values(w));
    if (w[v] === max) bestCount += 1;
    chance += (w[v] || 0) / max;
    per.push({ value: v, points, place: row ? row.place : null, best: w[v] === max, possible: possible(res.kind, v) });
  });
  return { total: totalPts, bestCount, chance: Math.round(chance * 100) / 100, per };
}

// 예측왕: 총점 1등(같으면 가능성 지수가 큰 쪽, 그래도 같으면 함께 수상).
// 가능성왕: 가장 잘 나오는 값을 고른 횟수 1등(같으면 가능성 지수, 그래도 같으면 함께).
// 가능성 지수 = 판마다 (고른 값의 방법 수 ÷ 가장 많은 방법 수) 를 더한 값.
export function awards(players) {
  const pick = (key1, key2) => {
    const list = players.filter((p) => p.score && (p.score[key1] > 0 || p.score[key2] > 0));
    if (!list.length) return [];
    const top = list.reduce((m, p) => Math.max(m, p.score[key1]), -1);
    const a = list.filter((p) => p.score[key1] === top);
    const top2 = a.reduce((m, p) => Math.max(m, p.score[key2]), -1);
    return a.filter((p) => p.score[key2] === top2);
  };
  return { predict: pick('total', 'chance'), chance: pick('bestCount', 'chance') };
}

export function fraction(kind, v) {
  const w = ways(kind)[v] || 0; return `${w}/${total(kind)}`;
}
