// chrome.storage.local을 promise 기반으로 감싼 유틸리티
// 확장 프로그램을 새로고침한 직후 등, 이미 열려 있던 새 탭 페이지의 컨텍스트가
// 무효화(invalidated)된 상태에서 저장을 시도하면 chrome.storage 호출이 조용히
// 실패하거나 즉시 throw할 수 있습니다. 이 경우를 잡아서 최소한 콘솔에 남기고,
// set/remove는 성공 여부(boolean)를 반환해 호출 쪽에서 실패를 알 수 있게 합니다.
//
// 기기 간 동기화: local이 원본이고, SYNC_KEYS와 메모(notes:*)만 chrome.storage.sync에
// 미러링합니다. 이미지(image:*)와 뉴스 AI 키·캐시는 용량/보안 때문에 기기별로만 둡니다.
// shortcut: 동시 편집은 마지막 쓰기가 이기고, 8KB(sync 항목당 한도)를 넘는 항목은 이 기기에만
// 남습니다. 큰 메모까지 동기화해야 하면 청크 분할로 확장하세요.
const SYNC_KEYS = new Set([
  "moduleConfig",
  "shortcuts",
  "todos",
  "habits",
  "dndEnabled",
  "news_pref_topics",
]);
// 아직 sync에 올리지 못한 키 표시. 탭이 debounce 도중 닫혀도 다음 새 탭에서 이어서 올리고,
// 그동안 sync의 낡은 값이 이 기기의 새 값을 덮어쓰지 않게 막습니다.
const SYNC_PENDING_PREFIX = "syncPending:";
const SYNC_DELAY_MS = 2000; // sync 쓰기 한도(분당 120회) 아래로 묶어 보냅니다.
// 동기화 켜기·끄기는 기기별 설정이라 이 키 자체는 동기화하지 않습니다.
// 꺼져 있는 동안의 변경도 syncPending 표시는 남겨, 다시 켜면 이 기기 값이 올라갑니다.
const SYNC_ENABLED_KEY = "syncEnabled";
let syncOn = false;

function isSyncKey(key) {
  return SYNC_KEYS.has(key) || key.startsWith("notes:");
}

const syncTimers = {};

function queueSync(key) {
  if (!syncOn) return;
  clearTimeout(syncTimers[key]);
  syncTimers[key] = setTimeout(() => flushSync(key), SYNC_DELAY_MS);
}

async function flushSync(key) {
  delete syncTimers[key];
  try {
    const { [key]: value } = await chrome.storage.local.get(key);
    if (value === undefined) await chrome.storage.sync.remove(key);
    else await chrome.storage.sync.set({ [key]: value });
    if (!syncTimers[key]) await chrome.storage.local.remove(SYNC_PENDING_PREFIX + key);
  } catch (err) {
    console.warn("동기화 실패 · 이 기기에만 저장됨:", key, err);
    // 낡은 사본이 다른 기기로 퍼지지 않게 sync에서 지웁니다. 표시는 남겨 다음 새 탭에서 다시 시도합니다.
    chrome.storage.sync.remove(key).catch(() => {});
  }
}

// 새 탭을 열 때 sync → local로 받아옵니다. Store의 모든 호출이 이 작업을 기다립니다.
// 처음 동기화하는 기기에서는 덮어쓰게 되는 local 값을 syncBackup에 남기고,
// sync에 없는 local 값은 올립니다.
const syncReady = (async () => {
  try {
    const local = await chrome.storage.local.get(null);
    // 사용자가 동의 창이나 스위치로 켜기 전(키 없음)에는 아무것도 주고받지 않습니다.
    syncOn = local[SYNC_ENABLED_KEY] === true;
    if (!syncOn) return;
    const remote = await chrome.storage.sync.get(null);
    const first = !local.syncInitialized;
    const markers = Object.keys(local).filter((key) => key.startsWith(SYNC_PENDING_PREFIX));
    // 첫 동기화에서는 동의 전에 쌓인 표시를 무시합니다: sync 값을 받고 local 값은 백업하는 게 규칙.
    const pending = new Set(first ? [] : markers.map((key) => key.slice(SYNC_PENDING_PREFIX.length)));
    const toLocal = {};
    const backup = {};
    for (const [key, value] of Object.entries(remote)) {
      if (!isSyncKey(key) || pending.has(key)) continue;
      if (JSON.stringify(local[key]) === JSON.stringify(value)) continue;
      if (first && local[key] !== undefined) backup[key] = local[key];
      toLocal[key] = value;
    }
    const push = [...pending];
    if (first) {
      if (markers.length) await chrome.storage.local.remove(markers);
      push.push(...Object.keys(local).filter((key) => isSyncKey(key) && !(key in remote)));
      toLocal.syncInitialized = true;
      if (Object.keys(backup).length) toLocal.syncBackup = backup;
      push.forEach((key) => (toLocal[SYNC_PENDING_PREFIX + key] = true));
    }
    if (Object.keys(toLocal).length) await chrome.storage.local.set(toLocal);
    push.forEach(queueSync);
  } catch (err) {
    console.error("동기화 불러오기 실패:", err);
  }
})();

// 다른 기기에서 바뀐 값을 local에 반영합니다(local 리스너를 쓰는 모듈은 바로 갱신됨).
// sync에서 지워진 값은 반영하지 않습니다: 동기화 실패로 지운 경우에도 데이터를 잃지 않도록.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync" || !syncOn) return;
  const toLocal = {};
  for (const [key, { newValue }] of Object.entries(changes)) {
    if (isSyncKey(key) && newValue !== undefined && !syncTimers[key]) toLocal[key] = newValue;
  }
  if (Object.keys(toLocal).length) {
    chrome.storage.local.set(toLocal).catch((err) => console.error("동기화 반영 실패:", err));
  }
});

const Store = {
  async get(key, fallback) {
    await syncReady;
    try {
      return await new Promise((resolve, reject) => {
        chrome.storage.local.get([key], (result) => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
            return;
          }
          resolve(result[key] === undefined ? fallback : result[key]);
        });
      });
    } catch (err) {
      console.error("Store.get 실패:", key, err);
      return fallback;
    }
  },
  async set(key, value) {
    await syncReady;
    try {
      const items = { [key]: value };
      if (isSyncKey(key)) items[SYNC_PENDING_PREFIX + key] = true;
      await new Promise((resolve, reject) => {
        chrome.storage.local.set(items, () => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
            return;
          }
          resolve();
        });
      });
      if (isSyncKey(key)) queueSync(key);
      return true;
    } catch (err) {
      console.error("Store.set 실패:", key, err);
      return false;
    }
  },
  async remove(key) {
    await syncReady;
    try {
      await new Promise((resolve, reject) => {
        chrome.storage.local.remove([key], () => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
            return;
          }
          resolve();
        });
      });
      if (isSyncKey(key)) {
        await chrome.storage.local.set({ [SYNC_PENDING_PREFIX + key]: true });
        queueSync(key);
      }
      return true;
    } catch (err) {
      console.error("Store.remove 실패:", key, err);
      return false;
    }
  },
};
