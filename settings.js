// 드래그앤드롭(모듈/바로가기 순서 변경) 기능을 껐다 켤 수 있는 전역 토글
(function () {
  const DND_ENABLED_KEY = "dndEnabled";
  const input = document.getElementById("dnd-toggle-input");

  async function getDndEnabled() {
    return await Store.get(DND_ENABLED_KEY, true);
  }

  function applyBodyClass(enabled) {
    document.body.classList.toggle("dnd-disabled", !enabled);
  }

  window.DndSettings = {
    getEnabled: getDndEnabled,
  };

  input.addEventListener("change", async () => {
    const enabled = input.checked;
    applyBodyClass(enabled);
    await Store.set(DND_ENABLED_KEY, enabled);
    document.dispatchEvent(
      new CustomEvent("dnd-setting-changed", { detail: { enabled } })
    );
  });

  (async function init() {
    const enabled = await getDndEnabled();
    input.checked = enabled;
    applyBodyClass(enabled);
  })();
})();

// 기기 간 동기화 켜기·끄기 (storage.js의 SYNC_ENABLED_KEY, 기기별 설정)
(function () {
  const input = document.getElementById("sync-toggle-input");
  const consent = document.getElementById("sync-consent-modal");

  // 켤 때 받아오기/올리기는 storage.js가 페이지 로드 시 하므로 새로고침합니다.
  input.addEventListener("change", async () => {
    if (await Store.set(SYNC_ENABLED_KEY, input.checked)) location.reload();
    else input.checked = !input.checked;
  });

  // 처음 한 번만 묻습니다. "사용 안 함"도 답으로 저장해 다시 묻지 않습니다.
  document.getElementById("sync-consent-accept").addEventListener("click", async () => {
    if (await Store.set(SYNC_ENABLED_KEY, true)) location.reload();
  });
  document.getElementById("sync-consent-decline").addEventListener("click", async () => {
    await Store.set(SYNC_ENABLED_KEY, false);
    consent.hidden = true;
  });

  (async function init() {
    const enabled = await Store.get(SYNC_ENABLED_KEY, null);
    input.checked = enabled === true;
    consent.hidden = enabled !== null;
  })();
})();
