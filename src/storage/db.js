import { pickRoundCloseTarget } from './rounds.js';

const DB_NAME = 'poker-trainer';
const DB_VERSION = 1;
const STORE = 'hands';

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('tag', 'tag', { unique: false });
        store.createIndex('opponentType', 'opponentType', { unique: false });
        store.createIndex('month', 'month', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开 IndexedDB 失败'));
  });
}

export async function saveHand(hand) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(hand);
    tx.oncomplete = () => {
      db.close();
      resolve(hand);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('保存手牌失败'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('保存手牌被中止'));
    };
  });
}

export async function setHandCorrected(id, corrected) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    let found = false;
    const req = store.get(id);
    req.onsuccess = () => {
      if (!req.result) return;
      found = true;
      store.put({ ...req.result, corrected: !!corrected });
    };
    tx.oncomplete = () => {
      db.close();
      resolve(found);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('更新已纠正标记失败'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('更新已纠正标记被中止'));
    };
  });
}

export async function closeRound(roundIndex) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.getAll();
    let updated = false;
    req.onsuccess = () => {
      const rows = Array.isArray(req.result) ? req.result : [];
      const target = pickRoundCloseTarget(rows, roundIndex);
      if (!target) return;
      store.put({
        ...target,
        roundClosed: true,
        roundClosedAt: new Date().toISOString(),
      });
      updated = true;
    };
    tx.oncomplete = () => {
      db.close();
      resolve(updated);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('结束轮次失败'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('结束轮次被中止'));
    };
  });
}

export async function getAllHands() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => {
      const rows = (Array.isArray(req.result) ? req.result : []).map((row) => ({
        ...row,
        corrected: !!row.corrected,
      }));
      rows.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
      db.close();
      resolve(rows);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('读取手牌失败'));
    };
  });
}
