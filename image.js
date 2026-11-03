// 이미지 모듈: 파일에서 불러오거나 붙여넣은 이미지를 카드에 띄워두고 저장합니다.
// 카드 DOM 생성과 layout.js와의 연동(순서 변경/보관/삭제)은 notes.js와 같은 방식이며,
// 이미지는 data URL로 chrome.storage.local에 저장합니다(manifest의 unlimitedStorage 필요).
(function () {
  const TITLE_DEFAULT = "이미지";

  function buildCard(id) {
    const el = document.createElement("div");
    el.className = "module-block card card-image";
    el.dataset.module = id;
    el.tabIndex = 0;
    el.innerHTML = `
      <button
        type="button"
        class="module-drag-handle"
        aria-label="이미지 모듈 순서 변경"
        title="드래그해서 순서 변경"
      >⠿</button>
      <button
        type="button"
        class="module-minimize"
        aria-label="이미지 보관"
        title="보관 (오른쪽 아래 + 메뉴에서 다시 열기)"
      >–</button>
      <button
        type="button"
        class="module-hide"
        aria-label="이미지 삭제"
        title="이미지 삭제"
      >×</button>
      <div class="card-body">
        <div class="card-head">
          <h2 class="image-title" contenteditable="true" spellcheck="false"></h2>
          <div class="card-head-actions">
            <span class="card-sub image-status"></span>
            <button type="button" class="ghost-btn image-open">열기</button>
            <button type="button" class="ghost-btn image-download" hidden>저장</button>
          </div>
        </div>
        <input type="file" class="image-file" accept="image/*" hidden />
        <button type="button" class="image-drop">
          <span class="image-drop-icon" aria-hidden="true">🖼️</span>
          클릭해서 이미지 열기<br />또는 붙여넣기 · 끌어놓기
        </button>
        <img class="image-view" alt="" hidden />
      </div>
    `;
    bindCard(el, id);
    return el;
  }

  function bindCard(el, id) {
    const titleEl = el.querySelector(".image-title");
    const statusEl = el.querySelector(".image-status");
    const fileInput = el.querySelector(".image-file");
    const dropEl = el.querySelector(".image-drop");
    const img = el.querySelector(".image-view");
    const downloadBtn = el.querySelector(".image-download");
    let dataUrl = "";

    function render() {
      img.hidden = !dataUrl;
      dropEl.hidden = !!dataUrl;
      downloadBtn.hidden = !dataUrl;
      el.classList.toggle("has-image", !!dataUrl);
      if (dataUrl) img.src = dataUrl;
      img.alt = titleEl.textContent;
    }

    async function save() {
      const ok = await Store.set(id, {
        title: titleEl.textContent.trim() || TITLE_DEFAULT,
        dataUrl,
      });
      statusEl.textContent = ok ? "" : "저장 실패 · 새로고침 후 다시 시도하세요";
    }

    function setFile(file) {
      if (!file || !file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        dataUrl = reader.result;
        render();
        save();
      });
      reader.readAsDataURL(file);
    }

    function imageFileFrom(dataTransfer) {
      return Array.from(dataTransfer?.files || []).find((f) =>
        f.type.startsWith("image/")
      );
    }

    const openPicker = () => fileInput.click();
    el.querySelector(".image-open").addEventListener("click", openPicker);
    dropEl.addEventListener("click", openPicker);
    fileInput.addEventListener("change", () => {
      setFile(fileInput.files[0]);
      fileInput.value = "";
    });

    // 카드(또는 제목)에 포커스가 있을 때만 받습니다. 텍스트 붙여넣기는 제목 편집에 맡깁니다.
    el.addEventListener("paste", (e) => {
      const file = imageFileFrom(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      setFile(file);
    });

    // 파일 드래그만 처리해서 layout.js의 모듈 순서 드래그와 겹치지 않게 합니다.
    el.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      el.classList.add("image-drag-over");
    });
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget)) el.classList.remove("image-drag-over");
    });
    el.addEventListener("drop", (e) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove("image-drag-over");
      setFile(imageFileFrom(e.dataTransfer));
    });

    downloadBtn.addEventListener("click", () => {
      const ext = dataUrl
        .slice(dataUrl.indexOf("/") + 1, dataUrl.indexOf(";"))
        .replace("jpeg", "jpg")
        .replace("svg+xml", "svg");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${titleEl.textContent.trim() || TITLE_DEFAULT}.${ext}`;
      a.click();
    });

    // Ctrl/Cmd+S: 이미지 파일 다운로드. 한글 입력 상태에서도 잡히도록 e.code를 봅니다.
    el.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.code !== "KeyS") return;
      e.preventDefault();
      if (dataUrl) downloadBtn.click();
    });

    titleEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        titleEl.blur();
      }
    });

    titleEl.addEventListener("blur", () => {
      if (!titleEl.textContent.trim()) titleEl.textContent = TITLE_DEFAULT;
      img.alt = titleEl.textContent;
      save();
    });

    (async function init() {
      const data = await Store.get(id, { title: TITLE_DEFAULT, dataUrl: "" });
      titleEl.textContent = data.title || TITLE_DEFAULT;
      dataUrl = data.dataUrl || "";
      render();
    })();
  }

  window.ImageModule = {
    createCard: buildCard,
  };
})();
