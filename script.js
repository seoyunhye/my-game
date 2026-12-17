// Teachable Machine 모델

const MODEL_URL =
  "https://teachablemachine.withgoogle.com/models/eSqf1ehuX/";

const STORAGE_KEY = "myGameRecords";


// 종목별 디자인 컬러

const sports = {
  Baseball: {
    name: "야구",
    color: "#074CA1",
    icon: "⚾"
  },
  Basketball: {
    name: "농구",
    color: "#D92332",
    icon: "🏀"
  },
  Volleyball: {
    name: "배구",
    color: "#ED781F",
    icon: "🏐"
  },
  Football: {
    name: "축구",
    color: "#168447",
    icon: "⚽"
  },
  Other: {
    name: "기타",
    color: "#77736C",
    icon: "📷"
  }
};


// 기본 설정

const $ = id => document.getElementById(id);

const esc = v => String(v ?? "").replace(
  /[&<>"']/g,
  c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c])
);

const dateKey = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

let records = [];
let currentPhoto = "";
let currentAI = null;
let editingId = null;
let filter = "All";
let modelPromise;
let version = 0;
let analyzing = false;
let toastTimer;

let calendarDate = new Date();
let selectedDate = dateKey(new Date());

calendarDate.setDate(1);


// 기존 기록 불러오기

try {
  const data = JSON.parse(
    localStorage.getItem(STORAGE_KEY) || "[]"
  );

  if (Array.isArray(data)) {
    records = data;
  }

} catch (e) {
  console.error(e);
  alert("기존 기록을 읽지 못했습니다. 저장 전에 백업을 확인하세요.");
}


const sportOf = r => sports[r.sport] || sports.Other;

const sorted = () => [...records].sort(
  (a, b) =>
    String(b.date).localeCompare(String(a.date)) ||
    String(b.id).localeCompare(String(a.id))
);

const photoOK = p =>
  typeof p === "string" &&
  /^data:image\/(jpeg|png|webp|gif);base64,/i.test(p);


// 안내 메시지

function toast(msg) {
  $("toast").textContent = msg;
  $("toast").style.display = "block";

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    $("toast").style.display = "none";
  }, 2600);
}


// LocalStorage 저장

function persist(next) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(next)
    );

    records = next;

    return true;

  } catch (e) {
    toast("저장 공간이 부족하거나 저장이 차단되었습니다.");
    return false;
  }
}


// 페이지 이동

function showPage(page) {

  document.querySelectorAll(".page").forEach(el => {
    el.classList.toggle("active", el.id === page);
  });

  document.querySelectorAll("nav button").forEach(el => {
    el.classList.toggle(
      "selected",
      el.dataset.page === page
    );
  });

  renderAll();

  window.scrollTo(0, 0);
}

document.querySelectorAll("[data-page]").forEach(el => {
  el.addEventListener("click", e => {
    e.preventDefault();
    showPage(el.dataset.page);
  });
});


// 경기 결과 계산

function result() {

  if ($("sport").value === "Other") {
    return "NONE";
  }

  if (
    $("myScore").value === "" ||
    $("opponentScore").value === ""
  ) {
    return "NONE";
  }

  const a = Number($("myScore").value);
  const b = Number($("opponentScore").value);

  return a > b ? "WIN" : a < b ? "LOSS" : "DRAW";
}


// 종목별 입력창 변경

function updateForm() {

  const other = $("sport").value === "Other";
  const vol = $("sport").value === "Volleyball";

  $("matchFields").hidden = other;

  [
    "myTeam",
    "opponent",
    "myScore",
    "opponentScore"
  ].forEach(id => {
    $(id).required = !other;
  });

  ["myScore", "opponentScore"].forEach(id => {

    if (vol) {
      $(id).max = 3;
    } else {
      $(id).removeAttribute("max");
    }

  });

  $("scoreLabel").textContent =
    vol ? "세트 스코어" : "경기 점수";

  $("resultText").textContent =
    result() === "NONE"
      ? ""
      : `경기 결과 / ${result()}`;
}

["sport", "myScore", "opponentScore"].forEach(id => {
  $(id).addEventListener("input", updateForm);
});


// 사진 미리보기

function setPreview() {

  const ok = photoOK(currentPhoto);

  $("preview").hidden = !ok;
  $("uploadHint").hidden = ok;

  if (ok) {
    $("preview").src = currentPhoto;
  } else {
    $("preview").removeAttribute("src");
  }
}


// 입력창 초기화

function resetForm() {

  version++;
  analyzing = false;
  editingId = null;
  currentPhoto = "";
  currentAI = null;

  $("recordForm").reset();

  $("gameDate").value = dateKey(new Date());

  $("formTitle").textContent = "TICKET OFFICE";
  $("saveButton").textContent = "티켓 발급하기 ↗";
  $("saveButton").disabled = false;

  $("cancelEdit").hidden = true;

  $("aiStatus").textContent =
    "사진을 올리면 AI가 종목을 분석합니다.";

  $("predictionList").innerHTML = "";

  setPreview();
  updateForm();
}


// AI 모델 불러오기

function loadModel() {

  if (!modelPromise) {

    modelPromise = tmImage.load(
      MODEL_URL + "model.json",
      MODEL_URL + "metadata.json"
    ).catch(e => {
      modelPromise = null;
      throw e;
    });

  }

  return modelPromise;
}


// 이미지 읽기

function readImage(file) {

  return new Promise((resolve, reject) => {

    const reader = new FileReader();

    reader.onerror = reject;

    reader.onload = () => {

      const img = new Image();

      img.onerror = reject;

      img.onload = () => resolve(img);

      img.src = reader.result;
    };

    reader.readAsDataURL(file);
  });
}


// AI 사진 분석

$("photoInput").addEventListener("change", async () => {

  const file = $("photoInput").files[0];

  if (!file) return;

  const token = ++version;

  analyzing = true;
  currentAI = null;
  currentPhoto = "";

  setPreview();

  $("saveButton").disabled = true;
  $("predictionList").innerHTML = "";

  $("aiStatus").textContent =
    "AI SCANNING… 사진 분석 중";

  try {

    const img = await readImage(file);

    if (token !== version) return;


    // 이미지 크기 압축

    const canvas = document.createElement("canvas");

    const scale = Math.min(
      1,
      900 / Math.max(img.width, img.height)
    );

    canvas.width = Math.max(
      1,
      Math.round(img.width * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(img.height * scale)
    );

    canvas.getContext("2d").drawImage(
      img,
      0,
      0,
      canvas.width,
      canvas.height
    );

    currentPhoto = canvas.toDataURL("image/jpeg", 0.65);

    setPreview();


    // AI 모델 예측

    const model = await loadModel();

    const predictions = (
      await model.predict(img)
    ).sort((a, b) => b.probability - a.probability);

    if (token !== version) return;

    const top = predictions[0];

    currentAI = {
      label: top.className,
      confidence: top.probability
    };


    // 인식한 종목 자동 선택

    if (sports[top.className]) {
      $("sport").value = top.className;
    }

    updateForm();

    $("aiStatus").textContent =
      `AI RESULT / ${sports[top.className]?.name || top.className}
      ${Math.round(top.probability * 100)}%` +
      (top.probability < 0.8
        ? " · 종목을 직접 확인하세요."
        : "");


    // 종목별 인식 확률 표시

    $("predictionList").innerHTML =
      predictions.map(p => `

        <div class="prediction">

          ${esc(sports[p.className]?.name || p.className)}
          · ${Math.round(p.probability * 100)}%

          <div class="bar-track">
            <i style="
              --sport: ${sports[p.className]?.color || "#77736C"};
              width: ${p.probability * 100}%;
            "></i>
          </div>

        </div>

      `).join("");

  } catch (e) {

    if (token === version) {
      $("aiStatus").textContent =
        "사진 또는 AI 분석을 불러오지 못했습니다. 종목을 직접 선택할 수 있습니다.";
    }

    console.error(e);

  } finally {

    if (token === version) {
      analyzing = false;
      $("saveButton").disabled = false;
    }

  }

});


// 티켓 발급 및 수정

$("recordForm").addEventListener("submit", e => {

  e.preventDefault();

  if (analyzing) return;

  const sport = $("sport").value;
  const other = sport === "Other";

  const a = Number($("myScore").value);
  const b = Number($("opponentScore").value);


  // 배구 세트 점수 검사

  if (
    !other &&
    sport === "Volleyball" &&
    !(Math.max(a, b) === 3 && Math.min(a, b) < 3)
  ) {
    toast("배구는 한 팀이 3세트를 획득해야 합니다.");
    return;
  }


  // 농구 무승부 검사

  if (sport === "Basketball" && a === b) {
    toast("농구는 무승부로 종료되지 않습니다.");
    return;
  }


  // 기록 객체 생성

  const r = {

    id: editingId || String(Date.now()),

    sport: sport,

    date: $("gameDate").value,

    stadium: $("stadium").value.trim(),

    myTeam: other ? "" : $("myTeam").value.trim(),

    opponent: other ? "" : $("opponent").value.trim(),

    myScore: other ? "" : $("myScore").value,

    opponentScore: other ? "" : $("opponentScore").value,

    result: result(),

    memo: $("memo").value,

    photo: currentPhoto,

    ai: currentAI

  };


  // 필수 정보 검사

  if (
    !r.stadium ||
    (!other && (!r.myTeam || !r.opponent))
  ) {
    toast("경기장과 팀 이름을 입력하세요.");
    return;
  }


  // 새 기록 또는 수정 기록 저장

  const next = editingId
    ? records.map(x => x.id === editingId ? r : x)
    : [...records, r];

  if (persist(next)) {

    toast(
      editingId
        ? "티켓을 수정했습니다."
        : "새로운 티켓이 발급되었습니다!"
    );

    resetForm();
    showPage("archive");

  }

});


// 수정 취소

$("cancelEdit").addEventListener("click", () => {
  resetForm();
  showPage("archive");
});


// 티켓 번호 생성

function ticketNo(r) {

  return String(
    records.findIndex(x => x.id === r.id) + 1
  ).padStart(3, "0");

}


// 티켓 디자인 출력

function renderCards(id, list) {

  $(id).innerHTML = list.length

    ? list.map(r => {

      const s = sportOf(r);

      return `

        <article
          class="ticket"
          tabindex="0"
          role="button"
          data-id="${esc(r.id)}"
          style="--sport: ${s.color}"
        >

          ${photoOK(r.photo) ? `
            <img
              class="ticket-photo"
              src="${esc(r.photo)}"
              alt="직관 사진"
            >
          ` : ""}

          <div class="ticket-body">

            <div class="ticket-top">
              <span>MY GAME.</span>
              <span>${s.icon} ${esc(r.sport.toUpperCase())}</span>
            </div>

            <p class="ticket-meta">
              MATCH DAY / ${esc(r.date)}
            </p>

            <h3>
              ${r.sport === "Other"
                ? "MY SPECIAL MOMENT"
                : `${esc(r.myTeam)} VS ${esc(r.opponent)}`}
            </h3>

            <div class="score">

              ${r.sport === "Other"
                ? "—"
                : `${esc(r.myScore)} : ${esc(r.opponentScore)}`}

              ${r.result && r.result !== "NONE"
                ? `<span class="stamp">${esc(r.result)}</span>`
                : ""}

            </div>

            <p class="ticket-meta">
              ${esc(r.stadium)}
            </p>

            <div class="barcode" aria-hidden="true"></div>

          </div>


          <div class="ticket-stub">

            <div>
              ${esc(r.sport.toUpperCase())} TICKET
              <small>THE MATCHDAY JOURNAL</small>
            </div>

            <div>
              NO. ${ticketNo(r)}
              <small>ADMIT ONE</small>
            </div>

          </div>

        </article>

      `;

    }).join("")

    : '<div class="empty">아직 티켓이 없습니다.</div>';


  // 티켓 클릭 이벤트

  $(id).querySelectorAll(".ticket").forEach(el => {

    const open = () => openDetail(el.dataset.id);

    el.addEventListener("click", open);

    el.addEventListener("keydown", e => {

      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }

    });

  });

}


// 티켓 상세보기

function openDetail(id) {

  const r = records.find(
    x => String(x.id) === String(id)
  );

  if (!r) return;

  const s = sportOf(r);

  const confidence = Number(r.ai?.confidence);

  $("detailContent").innerHTML = `

    <p class="eyebrow">
      ${s.icon} ${esc(r.sport)} / TICKET ${ticketNo(r)}
    </p>

    <h2>
      ${r.sport === "Other"
        ? "MY SPECIAL MOMENT"
        : `${esc(r.myTeam)} VS ${esc(r.opponent)}`}
    </h2>

    <p class="score">
      ${r.sport === "Other"
        ? "—"
        : `${esc(r.myScore)} : ${esc(r.opponentScore)}`}
    </p>

    <p>
      ${esc(r.date)} ·
      ${esc(r.stadium)} ·
      ${esc(r.result === "NONE" ? "" : r.result)}
    </p>

    ${photoOK(r.photo) ? `
      <img
        class="detail-photo"
        src="${esc(r.photo)}"
        alt="직관 사진"
      >
    ` : ""}

    <h3>MY MATCHDAY STORY</h3>

    <p class="memo">
      ${esc(r.memo || "기록된 후기가 없습니다.")}
    </p>

    ${r.ai ? `
      <p class="ticket-meta">
        AI 분석:
        ${esc(sports[r.ai.label]?.name || r.ai.label)}

        ${Number.isFinite(confidence)
          ? Math.round(
              confidence <= 1
                ? confidence * 100
                : confidence
            ) + "%"
          : ""}
      </p>
    ` : ""}

    <button id="editTicket">수정</button>
    <button id="deleteTicket">삭제</button>

  `;

  $("detailDialog").showModal();


  // 기록 수정

  $("editTicket").onclick = () => {

    $("detailDialog").close();

    resetForm();

    editingId = r.id;
    currentPhoto = r.photo || "";
    currentAI = r.ai || null;

    const map = {
      sport: "sport",
      gameDate: "date",
      stadium: "stadium",
      myTeam: "myTeam",
      opponent: "opponent",
      myScore: "myScore",
      opponentScore: "opponentScore",
      memo: "memo"
    };

    Object.entries(map).forEach(([id, key]) => {
      $(id).value = r[key] ?? "";
    });

    setPreview();
    updateForm();

    $("formTitle").textContent = "EDIT TICKET";

    $("saveButton").textContent = "수정 저장";

    $("cancelEdit").hidden = false;

    $("aiStatus").textContent =
      "기존 사진 유지 · 새 사진 선택 가능";

    showPage("add");

  };


  // 기록 삭제

  $("deleteTicket").onclick = () => {

    if (
      confirm("이 티켓을 삭제할까요?") &&
      persist(records.filter(x => x.id !== r.id))
    ) {

      $("detailDialog").close();

      renderAll();

      toast("티켓을 삭제했습니다.");

    }

  };

}

$("closeDetail").onclick = () => {
  $("detailDialog").close();
};


// 검색 및 필터

function renderArchive() {

  const q = $("searchInput").value
    .trim()
    .toLowerCase();

  const list = sorted().filter(r =>

    (filter === "All" || r.sport === filter) &&

    [
      r.myTeam,
      r.opponent,
      r.stadium,
      r.memo,
      sportOf(r).name
    ].some(v =>
      String(v || "").toLowerCase().includes(q)
    )

  );

  renderCards("recordList", list);

}


// 종목별 필터 버튼 생성

$("filters").innerHTML = [

  ["All", "전체"],

  ...Object.entries(sports).map(
    ([k, v]) => [k, v.name]
  )

].map(([k, v]) => `

  <button data-filter="${k}">
    ${v}
  </button>

`).join("");


$("filters").querySelectorAll("button").forEach(b => {

  b.onclick = () => {

    filter = b.dataset.filter;

    renderArchive();
    updateFilters();

  };

});


function updateFilters() {

  $("filters").querySelectorAll("button").forEach(b => {

    b.classList.toggle(
      "selected",
      b.dataset.filter === filter
    );

  });

}

$("searchInput").addEventListener(
  "input",
  renderArchive
);


// 승률 및 통계 계산

function stats() {

  const wins = records.filter(
    r => r.sport !== "Other" && r.result === "WIN"
  ).length;

  const loss = records.filter(
    r => r.sport !== "Other" && r.result === "LOSS"
  ).length;

  const draw = records.filter(
    r => r.sport !== "Other" && r.result === "DRAW"
  ).length;

  return {

    wins,

    loss,

    draw,

    rate: wins + loss
      ? Math.round(wins / (wins + loss) * 100)
      : 0

  };

}


// 매거진 숫자 디자인

function numbers(items) {

  return items.map(([n, label, ko]) => `

    <div class="number">

      <small>${label}</small>

      <strong>${n}</strong>

      <small>${ko}</small>

    </div>

  `).join("");

}


// 통계 페이지 출력

function renderStats() {

  const s = stats();

  $("homeStats").innerHTML = numbers([

    [records.length, "GAMES", "전체 직관"],

    [s.wins, "WINS", "승리"],

    [s.rate + "%", "WIN RATE", "직관 승률"]

  ]);


  $("statSummary").innerHTML = numbers([

    [records.length, "GAMES", "전체 직관"],

    [
      `${s.wins}/${s.loss}/${s.draw}`,
      "W / L / D",
      "승 / 패 / 무"
    ],

    [s.rate + "%", "WIN RATE", "무승부 제외"]

  ]);


  // 종목별 관람 그래프

  $("sportChart").innerHTML =
    Object.entries(sports).map(([k, v]) => {

      const n = records.filter(
        r => r.sport === k
      ).length;

      return `

        <div>

          ${v.icon} ${v.name} · ${n}회

          <div class="bar-track">

            <i style="
              --sport: ${v.color};
              width: ${records.length
                ? n / records.length * 100
                : 0}%;
            "></i>

          </div>

        </div>

      `;

    }).join("");


  // 월별 관람 횟수

  const year = new Date().getFullYear();

  const counts = Array.from(
    { length: 12 },
    (_, i) => records.filter(r =>

      String(r.date).startsWith(
        `${year}-${String(i + 1).padStart(2, "0")}`
      )

    ).length
  );

  const max = Math.max(1, ...counts);

  $("monthTitle").textContent =
    `${year} MONTHLY ATTENDANCE`;

  $("monthChart").innerHTML =
    counts.map((n, i) => `

      <div class="month">

        <b>${n}</b>

        <i style="height: ${n / max * 75}%"></i>

        <span>${i + 1}월</span>

      </div>

    `).join("");

}


// 캘린더 출력

function renderCalendar() {

  const y = calendarDate.getFullYear();
  const m = calendarDate.getMonth();

  const start = new Date(y, m, 1).getDay();

  const days = new Date(y, m + 1, 0).getDate();

  $("calendarTitle").textContent =
    calendarDate.toLocaleDateString(
      "en-US",
      {
        month: "short",
        year: "numeric"
      }
    ).toUpperCase();


  // 요일 표시

  let html = [
    "SUN",
    "MON",
    "TUE",
    "WED",
    "THU",
    "FRI",
    "SAT"
  ].map(d => `

    <div class="weekday">${d}</div>

  `).join("");


  // 날짜 표시

  for (
    let i = 0;
    i < Math.ceil((start + days) / 7) * 7;
    i++
  ) {

    const d = i - start + 1;

    if (d < 1 || d > days) {

      html += '<div class="day"></div>';

      continue;

    }

    const key = dateKey(new Date(y, m, d));

    const list = records.filter(r => r.date === key);


    // 종목별 미니 티켓 표시

    html += `

      <button
        class="day
          ${key === selectedDate ? "selected" : ""}
          ${key === dateKey(new Date()) ? "today" : ""}"
        data-date="${key}"
      >

        ${d}

        ${list.slice(0, 3).map(r => `

          <span
            class="mini-ticket"
            style="--sport: ${sportOf(r).color}"
          >
            ${sportOf(r).icon} ${sportOf(r).name}
          </span>

        `).join("")}

        ${list.length > 3
          ? `+${list.length - 3}`
          : ""}

      </button>

    `;

  }

  $("calendarGrid").innerHTML = html;


  // 날짜 선택 이벤트

  $("calendarGrid").querySelectorAll("button").forEach(b => {

    b.onclick = () => {

      selectedDate = b.dataset.date;

      renderCalendar();

    };

  });


  $("calendarRecordTitle").textContent =
    selectedDate
      ? `${selectedDate} / MATCH DAY`
      : "MATCH DAY";

  renderCards(
    "calendarRecords",
    sorted().filter(r => r.date === selectedDate)
  );

}


// 이전 달 / 다음 달 이동

function changeMonth(n) {

  calendarDate.setMonth(
    calendarDate.getMonth() + n
  );

  selectedDate = dateKey(calendarDate);

  renderCalendar();

}

$("prevMonth").onclick = () => changeMonth(-1);

$("nextMonth").onclick = () => changeMonth(1);


// 전체 화면 갱신

function renderAll() {

  renderStats();

  renderCards(
    "recentRecords",
    sorted().slice(0, 3)
  );

  renderArchive();

  updateFilters();

  renderCalendar();


  // 최근 직관 사진을 매거진 표지에 사용

  const recent = sorted().find(
    r => photoOK(r.photo)
  );

  $("heroPhoto").style.backgroundImage =
    recent ? `url("${recent.photo}")` : "";

  $("heroPhoto").querySelector(".field").hidden =
    !!recent;

}


// 최초 실행

$("editionYear").textContent =
  new Date().getFullYear() + " SEASON";

resetForm();

showPage("home");