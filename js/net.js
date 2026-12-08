// 서버 연결. 진짜는 Firebase Firestore(학교에서 Realtime Database 는 막혀 있다).
// 주소에 ?mock 을 붙이면 이 브라우저 안에서만 도는 가짜 서버(탭끼리 공유)를 쓴다.
//
// Firestore 모양 (규칙: firestore.rules)
//   dk_rooms/{코드}               owner(TV 기기 uid), phase('lobby'|'pick'|'race'|'result'|'final'),
//                                 round(0~2), kinds[3], race{pos,last,rolls,winner,kind,horses}, results[3], scores{uid:{...}}, at
//   dk_rooms/{코드}/players/{uid}  name, p0, p1, p2(판마다 고른 값), at

import { FIREBASE_CONFIG } from './config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ROOMS = 'dk_rooms';

export const isMock = new URLSearchParams(location.search).has('mock');
export const configured = !!(FIREBASE_CONFIG && FIREBASE_CONFIG.projectId);

async function firebaseBackend() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  // 학교 인터넷이 실시간 연결을 막아도 긴 폴링으로 버티게 한다
  const db = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  const room = (id) => F.doc(db, ROOMS, id);
  const players = (id) => F.collection(db, ROOMS, id, 'players');
  return {
    mock: false,
    async signIn() {
      await auth.authStateReady();
      return auth.currentUser ? auth.currentUser.uid : (await A.signInAnonymously(auth)).user.uid;
    },
    onRoom(id, cb, onErr) { return F.onSnapshot(room(id), (s) => cb(s.exists() ? s.data() : null), onErr); },
    async getRoom(id) { const s = await F.getDoc(room(id)); return s.exists() ? s.data() : null; },
    // 이미 있는 코드면 규칙이 거절한다(남의 방을 덮지 못함)
    createRoom(id, data) { return F.setDoc(room(id), { ...data, at: F.serverTimestamp() }); },
    updateRoom(id, patch) { return F.updateDoc(room(id), patch); },
    onPlayers(id, cb, onErr) {
      return F.onSnapshot(players(id), (s) => cb(s.docs.map((d) => ({ uid: d.id, ...d.data() }))), onErr);
    },
    async getPlayer(id, uid) { const s = await F.getDoc(F.doc(players(id), uid)); return s.exists() ? s.data() : null; },
    setPlayer(id, uid, data) { return F.setDoc(F.doc(players(id), uid), data, { merge: true }); },
    deletePlayer(id, uid) { return F.deleteDoc(F.doc(players(id), uid)); },
    onPlayer(id, uid, cb, onErr) { return F.onSnapshot(F.doc(players(id), uid), (s) => cb(s.exists() ? s.data() : null), onErr); },
    async clearPlayers(id) { const s = await F.getDocs(players(id)); await Promise.all(s.docs.map((d) => F.deleteDoc(d.ref))); },
  };
}

// 가짜 서버: localStorage 에 두고, 다른 탭의 바뀜은 storage 이벤트로 받는다
function mockBackend() {
  const K = 'dkmock:';
  const subs = new Set();
  const get = (p) => JSON.parse(localStorage.getItem(K + p) || 'null');
  const fire = () => subs.forEach((f) => f());
  const put = (p, v) => { if (v == null) localStorage.removeItem(K + p); else localStorage.setItem(K + p, JSON.stringify(v)); fire(); };
  const list = (pre) => Object.keys(localStorage).filter((k) => k.startsWith(K + pre))
    .map((k) => ({ uid: k.slice((K + pre).length), ...JSON.parse(localStorage.getItem(k)) }));
  addEventListener('storage', (e) => { if (!e.key || e.key.startsWith(K)) fire(); });
  const watch = (fn) => { const f = () => fn(); subs.add(f); setTimeout(f); return () => subs.delete(f); };
  const q = new URLSearchParams(location.search);
  let uid = q.get('uid') || sessionStorage.getItem('dkmock-uid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 8); }
  sessionStorage.setItem('dkmock-uid', uid);
  const wait = () => new Promise((r) => setTimeout(r, 30));
  return {
    mock: true,
    async signIn() { return uid; },
    onRoom(id, cb) { let last; return watch(() => { const s = localStorage.getItem(K + 'room:' + id); if (s !== last) { last = s; cb(get('room:' + id)); } }); },
    async getRoom(id) { return get('room:' + id); },
    async createRoom(id, data) {
      await wait();
      // 진짜 서버 규칙과 같게: 12시간 안 된 남의 방은 덮지 못한다
      const old = get('room:' + id);
      if (old && Date.now() - old.at < 12 * 3600e3 && old.owner !== data.owner) throw new Error('exists');
      put('room:' + id, { ...data, at: Date.now() });
    },
    async updateRoom(id, patch) {
      await wait();
      const r = get('room:' + id); if (!r) throw new Error('no room');
      const next = { ...r };
      for (const [k, v] of Object.entries(patch)) {
        if (k.includes('.')) { const [a, b] = k.split('.'); next[a] = { ...(next[a] || {}), [b]: v }; } else next[k] = v;
      }
      put('room:' + id, next);
    },
    onPlayers(id, cb) {
      let last;
      return watch(() => { const rows = list('pl:' + id + ':'); const s = JSON.stringify(rows); if (s !== last) { last = s; cb(rows); } });
    },
    async getPlayer(id, u) { return get('pl:' + id + ':' + u); },
    async setPlayer(id, u, data) { await wait(); put('pl:' + id + ':' + u, { ...(get('pl:' + id + ':' + u) || {}), ...data }); },
    async deletePlayer(id, u) { await wait(); put('pl:' + id + ':' + u, null); },
    onPlayer(id, u, cb) { let last; return watch(() => { const s = localStorage.getItem(K + 'pl:' + id + ':' + u); if (s !== last) { last = s; cb(get('pl:' + id + ':' + u)); } }); },
    async clearPlayers(id) { for (const r of list('pl:' + id + ':')) put('pl:' + id + ':' + r.uid, null); },
  };
}

let backendP;
export function backend() {
  if (!backendP) backendP = isMock || !configured ? Promise.resolve(mockBackend()) : firebaseBackend();
  return backendP;
}
