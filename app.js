(() => {
  "use strict";

  const STORAGE_KEY = "night_wishes_v2";
  const COOLDOWN_MS = 30000; // 30-second anti-spam cooldown

  const GIFT_VIDEOS = [
    "videos/gift-01.mp4",
    "videos/gift-02.mp4",
    "videos/gift-03.mp4",
    "videos/gift-04.mp4",
    "videos/gift-05.mp4",
    "videos/gift-06.mp4",
    "videos/gift-07.mp4"
  ];

  const MODE_COPY = {
    christmas: {
      date: "25 December",
      titleHTML: "ฝากคำอวยพร<br />ใต้แสงดาวคืนคริสต์มาส",
      subtitle:
        "เขียนความปรารถนาดีทิ้งไว้ในคืนนี้ ไม่มีใครเห็นว่าใครอวยพรอะไรไป เฉพาะคุณเท่านั้นที่จะเปิดดูการ์ดของตัวเองบนต้นไม้ได้",
      placeholder: "ขอให้คืนคริสต์มาสนี้อบอุ่นและใจดีกับทุกคน...",
      submitLabel: "ส่งคำอวยพรคริสต์มาส",
      occasionLabel: "คำอวยพรวันคริสต์มาส"
    },
    newyear: {
      date: "1 January 2027",
      titleHTML: "ฝากคำอวยพร<br />ต้อนรับเช้าวันปีใหม่",
      subtitle:
        "ส่งต่อความหวังดีสำหรับปีที่กำลังมาถึง ทุกคำอวยพรถูกเก็บไว้เป็นความลับ และมีของขวัญพิเศษรอคุณอยู่หลังกดส่ง",
      placeholder: "ขอให้ปีใหม่ที่จะมาถึงเต็มไปด้วยสุขภาพที่ดีและรอยยิ้ม...",
      submitLabel: "ส่งคำอวยพรปีใหม่",
      occasionLabel: "คำอวยพรวันปีใหม่"
    }
  };

  // Lucky Wheel slices — always lands on a miss slice (type: "miss")!
  const WHEEL_SLICES = [
    { label: "100 บาท", type: "prize", color: "#8C3A2B", text: "#FFE8BE" },
    { label: "ไม่ได้รางวัล", type: "miss", color: "#26211D", text: "#E6DDD0" },
    { label: "20 บาท", type: "prize", color: "#6E542B", text: "#FFF0CE" },
    { label: "อดนะจ๊ะ", type: "miss", color: "#1E1A17", text: "#CFC5B6" },
    { label: "50 บาท", type: "prize", color: "#8C3A2B", text: "#FFE8BE" },
    { label: "ไว้ปีหน้านะ", type: "miss", color: "#26211D", text: "#E6DDD0" },
    { label: "10 บาท", type: "prize", color: "#6E542B", text: "#FFF0CE" },
    { label: "เกือบได้แล้ว!", type: "miss", color: "#1E1A17", text: "#CFC5B6" }
  ];

  const FUNNY_MISS_MESSAGES = [
    "เกือบแตะ 100 บาทแล้วเชียว... แต่อดนะจ๊ะ ฮาๆ",
    "ปีหน้าค่อยลองใหม่นะ คืนนี้ขอให้ความสุขคุ้มกว่าเงินร้อยแล้วกัน!",
    "วงล้อบอกว่า มิตรภาพประเมินค่าเป็นบาทไม่ได้ (เลยไม่ได้เงินครับ)",
    "เสียใจด้วยนะ รางวัลเงินสดหนีไปฉลองคริสต์มาสก่อนแล้ว",
    "หมุนกี่รอบก็เหมือนเดิมนะจ๊ะ แต่กดหมุนต่อได้เผื่อฟลุก (ซึ่งไม่มี)"
  ];

  // Initialize Supabase client only if configured
  const hasSupabaseConfig =
    Boolean(window.SUPABASE_URL) &&
    Boolean(window.SUPABASE_ANON_KEY) &&
    window.supabase &&
    typeof window.supabase.createClient === "function";

  const supabaseClient = hasSupabaseConfig
    ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY)
    : null;

  // Local State (keeps user's OWN wish privately so they can zoom in on their card)
  function defaultState() {
    return {
      localChristmasCount: 14,
      localNewyearCount: 10,
      myWish: null, // { mode, senderName, message, createdAt }
      cooldownUntil: 0,
      lastVideoIndex: -1,
      tags: generateInitialTags(14, 10)
    };
  }

  function generateInitialTags(christmasTotal, newyearTotal) {
    const tags = [];
    for (let i = 0; i < christmasTotal; i++) {
      tags.push({ mode: "christmas", seed: i * 17 + 3 });
    }
    for (let i = 0; i < newyearTotal; i++) {
      tags.push({ mode: "newyear", seed: (i + christmasTotal) * 23 + 7 });
    }
    return tags.sort((a, b) => (a.seed % 11) - (b.seed % 11) || a.seed - b.seed);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return { ...defaultState(), ...parsed };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage failures
    }
  }

  let state = loadState();
  let remoteCounts = null; // { total, christmasCount, newyearCount } from Supabase
  let currentMode = "christmas";
  let cooldownTimer = null;

  // Deterministic pseudo-random helper
  function pseudo(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  // Anchor points for other people's wish tags on the pine tree
  const TAG_ANCHORS = [
    { x: 202, y: 158 }, { x: 256, y: 162 }, { x: 228, y: 176 },
    { x: 168, y: 214 }, { x: 210, y: 228 }, { x: 252, y: 220 }, { x: 292, y: 224 },
    { x: 186, y: 248 }, { x: 274, y: 246 },
    { x: 138, y: 292 }, { x: 178, y: 306 }, { x: 258, y: 308 }, { x: 300, y: 296 }, { x: 326, y: 314 },
    { x: 154, y: 332 }, { x: 196, y: 338 }, { x: 282, y: 336 }, { x: 318, y: 336 },
    { x: 112, y: 374 }, { x: 148, y: 388 }, { x: 188, y: 378 }, { x: 228, y: 386 }, { x: 268, y: 378 }, { x: 308, y: 388 }, { x: 344, y: 376 },
    { x: 128, y: 414 }, { x: 168, y: 418 }, { x: 208, y: 416 }, { x: 248, y: 420 }, { x: 288, y: 416 }, { x: 328, y: 414 }
  ];

  // Reserved prominent center-mid spot for the USER's OWN glowing wish card
  const MY_CARD_ANCHOR = { x: 230, y: 288 };

  const LIGHT_POSITIONS = [
    { x: 180, y: 159 }, { x: 208, y: 169 }, { x: 236, y: 170 }, { x: 264, y: 166 }, { x: 284, y: 157 },
    { x: 150, y: 236 }, { x: 178, y: 247 }, { x: 206, y: 252 }, { x: 236, y: 253 }, { x: 266, y: 249 }, { x: 294, y: 241 }, { x: 316, y: 233 },
    { x: 118, y: 318 }, { x: 148, y: 330 }, { x: 180, y: 338 }, { x: 214, y: 342 }, { x: 248, y: 342 }, { x: 282, y: 337 }, { x: 314, y: 329 }, { x: 342, y: 318 },
    { x: 94, y: 402 }, { x: 126, y: 415 }, { x: 160, y: 424 }, { x: 196, y: 429 }, { x: 232, y: 430 }, { x: 268, y: 428 }, { x: 304, y: 423 }, { x: 338, y: 414 }, { x: 366, y: 402 }
  ];

  // DOM References
  const htmlEl = document.documentElement;
  const pageWish = document.getElementById("page-wish");
  const pageGift = document.getElementById("page-gift");
  const pageTree = document.getElementById("page-tree");

  const brandHomeBtn = document.getElementById("brand-home-btn");
  const stepDots = Array.from(document.querySelectorAll(".step-dot"));
  const tabChristmas = document.getElementById("tab-christmas");
  const tabNewYear = document.getElementById("tab-newyear");

  const heroDate = document.getElementById("hero-date");
  const heroTitle = document.getElementById("hero-title");
  const heroSubtitle = document.getElementById("hero-subtitle");

  const wishForm = document.getElementById("wish-form");
  const senderInput = document.getElementById("sender-name");
  const messageInput = document.getElementById("wish-message");
  const charCount = document.getElementById("char-count");
  const formError = document.getElementById("form-error");
  const submitBtn = document.getElementById("submit-btn");
  const submitLabel = submitBtn.querySelector(".submit-label");
  const cooldownNotice = document.getElementById("cooldown-notice");
  const cooldownSecondsEl = document.getElementById("cooldown-seconds");
  const peekTreeBtn = document.getElementById("peek-tree-btn");

  const giftVideo = document.getElementById("gift-video");
  const videoUnmuteBtn = document.getElementById("video-unmute-btn");
  const videoErrorNote = document.getElementById("video-error-note");
  const giftActions = document.getElementById("gift-actions");
  const replayVideoBtn = document.getElementById("replay-video-btn");
  const continueTreeBtn = document.getElementById("continue-tree-btn");
  const skipVideoBtn = document.getElementById("skip-video-btn");

  const fairyLightsLayer = document.getElementById("fairy-lights-layer");
  const wishTagsLayer = document.getElementById("wish-tags-layer");
  const myWishTagLayer = document.getElementById("my-wish-tag-layer");
  const totalCountEl = document.getElementById("total-count");
  const christmasCountEl = document.getElementById("christmas-count");
  const newyearCountEl = document.getElementById("newyear-count");
  const dbStatusNote = document.getElementById("db-status-note");
  const openMyCardBtn = document.getElementById("open-my-card-btn");
  const backToWishBtn = document.getElementById("back-to-wish-btn");

  const cardModal = document.getElementById("card-modal");
  const cardModalBackdrop = document.getElementById("card-modal-backdrop");
  const modalOccasion = document.getElementById("modal-occasion");
  const modalMessage = document.getElementById("modal-message");
  const modalSender = document.getElementById("modal-sender");
  const closeModalBtn = document.getElementById("close-modal-btn");

  const wheelCanvas = document.getElementById("wheel-canvas");
  const wheelPointer = document.getElementById("wheel-pointer");
  const wheelCenterBtn = document.getElementById("wheel-center-btn");
  const spinWheelBtn = document.getElementById("spin-wheel-btn");
  const wheelResult = document.getElementById("wheel-result");
  const wheelResultTitle = document.getElementById("wheel-result-title");
  const wheelResultText = document.getElementById("wheel-result-text");

  const wheelModal = document.getElementById("wheel-modal");
  const wheelModalBackdrop = document.getElementById("wheel-modal-backdrop");
  const wheelModalTag = document.getElementById("wheel-modal-tag");
  const wheelModalTitle = document.getElementById("wheel-modal-title");
  const wheelModalMessage = document.getElementById("wheel-modal-message");
  const wheelModalRetryBtn = document.getElementById("wheel-modal-retry-btn");
  const wheelModalCloseBtn = document.getElementById("wheel-modal-close-btn");

  // =========================================================
  // Page Navigation
  // =========================================================
  function showPage(pageName) {
    const pages = { wish: pageWish, gift: pageGift, tree: pageTree };
    Object.entries(pages).forEach(([key, el]) => {
      const active = key === pageName;
      el.hidden = !active;
      if (active) {
        // Re-trigger smooth fade animation
        el.style.animation = "none";
        void el.offsetWidth;
        el.style.animation = "";
      }
    });

    stepDots.forEach((dot) => {
      dot.classList.toggle("is-active", dot.dataset.step === pageName);
    });

    if (pageName !== "gift") {
      giftVideo.pause();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });

    if (pageName === "tree") {
      refreshCountsFromDatabase();
      renderFairyLights();
      renderWishTags();
      renderMyWishCard();
      drawWheel();
    }
  }

  brandHomeBtn.addEventListener("click", () => showPage("wish"));
  peekTreeBtn.addEventListener("click", () => showPage("tree"));
  backToWishBtn.addEventListener("click", () => showPage("wish"));
  continueTreeBtn.addEventListener("click", () => showPage("tree"));
  skipVideoBtn.addEventListener("click", () => showPage("tree"));

  stepDots.forEach((dot) => {
    if (dot.dataset.step === "wish" || dot.dataset.step === "tree") {
      dot.addEventListener("click", () => showPage(dot.dataset.step));
    }
  });

  // =========================================================
  // Mode Switch (Christmas / New Year)
  // =========================================================
  function setMode(mode) {
    if (mode !== "christmas" && mode !== "newyear") return;
    currentMode = mode;
    htmlEl.setAttribute("data-mode", mode);

    const isChristmas = mode === "christmas";
    tabChristmas.classList.toggle("is-active", isChristmas);
    tabChristmas.setAttribute("aria-selected", String(isChristmas));
    tabNewYear.classList.toggle("is-active", !isChristmas);
    tabNewYear.setAttribute("aria-selected", String(!isChristmas));

    const copy = MODE_COPY[mode];
    heroDate.textContent = copy.date;
    heroTitle.innerHTML = copy.titleHTML;
    heroSubtitle.textContent = copy.subtitle;
    messageInput.placeholder = copy.placeholder;
    updateCooldownUI();
    renderFairyLights();
  }

  tabChristmas.addEventListener("click", () => setMode("christmas"));
  tabNewYear.addEventListener("click", () => setMode("newyear"));

  // =========================================================
  // 30-Second Anti-Spam Cooldown
  // =========================================================
  function getCooldownRemainingSec() {
    const diff = state.cooldownUntil - Date.now();
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  function updateCooldownUI() {
    const remaining = getCooldownRemainingSec();
    if (remaining > 0) {
      submitBtn.disabled = true;
      submitLabel.textContent = `รออีก ${remaining} วินาที`;
      cooldownSecondsEl.textContent = String(remaining);
      cooldownNotice.hidden = false;
      backToWishBtn.textContent = `อวยพรใหม่ได้ใน ${remaining} วิ`;
    } else {
      submitBtn.disabled = false;
      submitLabel.textContent = MODE_COPY[currentMode].submitLabel;
      cooldownNotice.hidden = true;
      backToWishBtn.textContent = "เขียนคำอวยพรอีกครั้ง";
      if (cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
    }
  }

  function startCooldown() {
    state.cooldownUntil = Date.now() + COOLDOWN_MS;
    saveState();
    updateCooldownUI();
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(updateCooldownUI, 500);
  }

  if (getCooldownRemainingSec() > 0) {
    cooldownTimer = setInterval(updateCooldownUI, 500);
  }

  // =========================================================
  // Supabase Database Sync (Private by Design)
  // =========================================================
  async function saveWishToSupabase(wish) {
    if (!supabaseClient) return false;
    try {
      const { error } = await supabaseClient.from("wishes").insert({
        mode: wish.mode,
        sender_name: wish.senderName,
        message: wish.message
      });
      if (error) {
        console.warn("Supabase insert failed:", error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn("Supabase insert error:", err);
      return false;
    }
  }

  async function refreshCountsFromDatabase() {
    if (!supabaseClient) {
      updateCountersUI();
      return;
    }
    try {
      const { data, error } = await supabaseClient.rpc("get_wish_counts");
      if (!error && data && data.length > 0) {
        const row = data[0];
        remoteCounts = {
          total: Number(row.total) || 0,
          christmasCount: Number(row.christmas_count) || 0,
          newyearCount: Number(row.newyear_count) || 0
        };
        dbStatusNote.textContent =
          "เชื่อมฐานข้อมูลแล้ว • คำอวยพรของคนอื่นถูกเก็บเป็นความลับ เปิดดูได้เฉพาะการ์ดของคุณเอง";
      }
    } catch (err) {
      console.warn("Supabase count fetch failed:", err);
    }
    updateCountersUI();
  }

  function updateCountersUI() {
    const ch = remoteCounts ? remoteCounts.christmasCount : state.localChristmasCount;
    const ny = remoteCounts ? remoteCounts.newyearCount : state.localNewyearCount;
    const total = remoteCounts ? remoteCounts.total : ch + ny;

    totalCountEl.textContent = total.toLocaleString("th-TH");
    christmasCountEl.textContent = ch.toLocaleString("th-TH");
    newyearCountEl.textContent = ny.toLocaleString("th-TH");
  }

  // =========================================================
  // Form Submission -> Gift Video Page
  // =========================================================
  messageInput.addEventListener("input", () => {
    charCount.textContent = `${messageInput.value.length} / 280`;
    if (!formError.hidden && messageInput.value.trim().length > 0) {
      formError.hidden = true;
    }
  });

  wishForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (getCooldownRemainingSec() > 0) return;

    const message = messageInput.value.trim();
    const senderName = senderInput.value.trim();

    if (!message) {
      formError.hidden = false;
      messageInput.focus();
      return;
    }

    formError.hidden = true;

    const newWish = {
      mode: currentMode,
      senderName,
      message,
      createdAt: new Date().toISOString()
    };

    // Save locally so only THIS user can zoom & read their own card
    state.myWish = newWish;
    if (currentMode === "christmas") state.localChristmasCount += 1;
    else state.localNewyearCount += 1;
    state.tags.push({ mode: currentMode, seed: Date.now() % 10000 });
    startCooldown();
    saveState();

    // Reset form inputs
    wishForm.reset();
    charCount.textContent = "0 / 280";

    // Switch to Page 2 and trigger video IMMEDIATELY within the user click gesture
    // (doing this before any `await` allows browsers to autoplay cleanly!)
    showPage("gift");
    startRandomGiftVideo();

    // Sync to Supabase in the background (non-blocking)
    saveWishToSupabase(newWish)
      .then(() => refreshCountsFromDatabase())
      .catch((err) => console.warn("Background sync warning:", err));
  });

  // =========================================================
  // Random Gift Video Logic (Page 2) — Immediate Autoplay
  // =========================================================
  let videoRetryCount = 0;

  function pickRandomVideoIndex() {
    if (GIFT_VIDEOS.length <= 1) return 0;
    let idx = Math.floor(Math.random() * GIFT_VIDEOS.length);
    if (idx === state.lastVideoIndex) {
      idx = (idx + 1 + Math.floor(Math.random() * (GIFT_VIDEOS.length - 1))) % GIFT_VIDEOS.length;
    }
    state.lastVideoIndex = idx;
    saveState();
    return idx;
  }

  function attemptAutoplay() {
    // Stage 1: Try playing WITH sound (works directly from submit click gesture)
    giftVideo.muted = false;
    const playPromise = giftVideo.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          videoUnmuteBtn.hidden = true;
        })
        .catch(() => {
          // Stage 2: Strict autoplay policy blocked sound -> play muted immediately & show Unmute pill
          giftVideo.muted = true;
          videoUnmuteBtn.hidden = false;
          giftVideo.play().catch(() => {});
        });
    }
  }

  function startRandomGiftVideo() {
    videoRetryCount = 0;
    videoErrorNote.hidden = true;
    giftActions.hidden = true;
    videoUnmuteBtn.hidden = true;

    const idx = pickRandomVideoIndex();
    giftVideo.src = GIFT_VIDEOS[idx];
    giftVideo.currentTime = 0;
    giftVideo.load();
    attemptAutoplay();
  }

  videoUnmuteBtn.addEventListener("click", () => {
    giftVideo.muted = false;
    videoUnmuteBtn.hidden = true;
    giftVideo.play().catch(() => {});
  });

  giftVideo.addEventListener("volumechange", () => {
    if (!giftVideo.muted) {
      videoUnmuteBtn.hidden = true;
    }
  });

  giftVideo.addEventListener("error", () => {
    // If a clip fails to load/decode on a device, automatically try another random clip
    if (videoRetryCount < 2 && !pageGift.hidden) {
      videoRetryCount += 1;
      videoErrorNote.hidden = false;
      const idx = pickRandomVideoIndex();
      giftVideo.src = GIFT_VIDEOS[idx];
      giftVideo.load();
      attemptAutoplay();
    } else if (!pageGift.hidden) {
      videoErrorNote.textContent = "ไม่สามารถเล่นคลิปได้ในเบราว์เซอร์นี้ กดไปต่อเพื่อดูต้นคริสต์มาสได้เลยครับ";
      videoErrorNote.hidden = false;
      giftActions.hidden = false;
    }
  });

  giftVideo.addEventListener("canplay", () => {
    videoErrorNote.hidden = true;
  });

  giftVideo.addEventListener("ended", () => {
    giftActions.hidden = false;
  });

  replayVideoBtn.addEventListener("click", () => {
    giftActions.hidden = true;
    giftVideo.currentTime = 0;
    attemptAutoplay();
  });

  // =========================================================
  // Christmas Tree Lights, Private Tags & Highlighted Own Card
  // =========================================================
  function renderFairyLights() {
    const ns = "http://www.w3.org/2000/svg";
    fairyLightsLayer.innerHTML = "";

    LIGHT_POSITIONS.forEach((pt, idx) => {
      let color = "#F6D88B";
      if (currentMode === "christmas") {
        color = idx % 5 === 0 ? "#E07A65" : idx % 3 === 0 ? "#FFE9AF" : "#E8B968";
      } else {
        color = idx % 4 === 0 ? "#DDE6F2" : idx % 2 === 0 ? "#F7E2AA" : "#FFEFC9";
      }

      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", pt.x);
      circle.setAttribute("cy", pt.y);
      circle.setAttribute("r", idx % 3 === 0 ? "3.8" : "3");
      circle.setAttribute("fill", color);
      circle.classList.add("fairy-light");
      circle.style.setProperty("--twinkle-dur", `${(3 + (idx % 5) * 0.7).toFixed(1)}s`);
      circle.style.setProperty("--twinkle-delay", `${((idx * 0.37) % 3.5).toFixed(2)}s`);
      fairyLightsLayer.appendChild(circle);

      const halo = document.createElementNS(ns, "circle");
      halo.setAttribute("cx", pt.x);
      halo.setAttribute("cy", pt.y);
      halo.setAttribute("r", "8.5");
      halo.setAttribute("fill", color);
      halo.setAttribute("opacity", "0.14");
      fairyLightsLayer.appendChild(halo);
    });
  }

  function renderWishTags() {
    const ns = "http://www.w3.org/2000/svg";
    wishTagsLayer.innerHTML = "";
    const visibleTags = state.tags.slice(-TAG_ANCHORS.length);

    visibleTags.forEach((tag, idx) => {
      const anchor = TAG_ANCHORS[idx % TAG_ANCHORS.length];
      const jitterX = (pseudo(tag.seed + idx) - 0.5) * 10;
      const jitterY = (pseudo(tag.seed + idx + 9) - 0.5) * 8;
      const x = anchor.x + jitterX;
      const y = anchor.y + jitterY;
      const tilt = (pseudo(tag.seed + 5) - 0.5) * 14;

      const pos = document.createElementNS(ns, "g");
      pos.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);

      const g = document.createElementNS(ns, "g");
      g.classList.add("wish-tag");
      g.style.setProperty("--base-tilt", `${tilt.toFixed(1)}deg`);
      g.style.setProperty("--sway-dur", `${(4.8 + pseudo(tag.seed) * 2.8).toFixed(2)}s`);
      g.style.setProperty("--sway-delay", `${(-pseudo(tag.seed + 2) * 4).toFixed(2)}s`);

      const string = document.createElementNS(ns, "line");
      string.setAttribute("x1", "0");
      string.setAttribute("y1", "0");
      string.setAttribute("x2", "0");
      string.setAttribute("y2", "8");
      string.setAttribute("stroke", "rgba(235, 224, 204, 0.45)");
      string.setAttribute("stroke-width", "1");
      g.appendChild(string);

      const fill = tag.mode === "christmas" ? "#DDD2BF" : "#D9CEB7";
      const ribbon = tag.mode === "christmas" ? "#A64D3E" : "#B8934E";

      const card = document.createElementNS(ns, "rect");
      card.setAttribute("x", "-6.5");
      card.setAttribute("y", "7");
      card.setAttribute("width", "13");
      card.setAttribute("height", "18");
      card.setAttribute("rx", "2");
      card.setAttribute("fill", fill);
      card.setAttribute("opacity", "0.78");
      card.setAttribute("stroke", "rgba(20, 16, 12, 0.35)");
      card.setAttribute("stroke-width", "0.7");
      g.appendChild(card);

      const cap = document.createElementNS(ns, "rect");
      cap.setAttribute("x", "-6.5");
      cap.setAttribute("y", "7");
      cap.setAttribute("width", "13");
      cap.setAttribute("height", "4");
      cap.setAttribute("rx", "1.4");
      cap.setAttribute("fill", ribbon);
      cap.setAttribute("opacity", "0.85");
      g.appendChild(cap);

      // Abstract unreadable lines
      [14, 17.5, 21].forEach((ly, li) => {
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", "-3.8");
        line.setAttribute("y1", String(ly));
        line.setAttribute("x2", li === 2 ? "1.2" : "3.8");
        line.setAttribute("y2", String(ly));
        line.setAttribute("stroke", "rgba(65, 50, 38, 0.28)");
        line.setAttribute("stroke-width", "1.1");
        line.setAttribute("stroke-linecap", "round");
        g.appendChild(line);
      });

      pos.appendChild(g);
      wishTagsLayer.appendChild(pos);
    });
  }

  // Render the USER's OWN glowing, clickable card on the tree
  function renderMyWishCard() {
    myWishTagLayer.innerHTML = "";
    if (!state.myWish) {
      openMyCardBtn.hidden = true;
      return;
    }
    openMyCardBtn.hidden = false;

    const ns = "http://www.w3.org/2000/svg";
    const pos = document.createElementNS(ns, "g");
    pos.setAttribute("transform", `translate(${MY_CARD_ANCHOR.x}, ${MY_CARD_ANCHOR.y})`);

    const btn = document.createElementNS(ns, "g");
    btn.classList.add("my-wish-card-btn");
    btn.setAttribute("role", "button");
    btn.setAttribute("tabindex", "0");
    btn.setAttribute("aria-label", "เปิดดูการ์ดคำอวยพรของคุณ");

    // Soft glowing golden halo
    const halo = document.createElementNS(ns, "circle");
    halo.setAttribute("cx", "0");
    halo.setAttribute("cy", "26");
    halo.setAttribute("r", "34");
    halo.setAttribute("fill", "url(#myCardHalo)");
    halo.classList.add("my-card-halo");
    btn.appendChild(halo);

    // String
    const string = document.createElementNS(ns, "line");
    string.setAttribute("x1", "0");
    string.setAttribute("y1", "0");
    string.setAttribute("x2", "0");
    string.setAttribute("y2", "11");
    string.setAttribute("stroke", "#F4D187");
    string.setAttribute("stroke-width", "1.6");
    btn.appendChild(string);

    const inner = document.createElementNS(ns, "g");
    inner.classList.add("my-card-inner");

    // Larger prominent card
    const card = document.createElementNS(ns, "rect");
    card.setAttribute("x", "-15");
    card.setAttribute("y", "10");
    card.setAttribute("width", "30");
    card.setAttribute("height", "38");
    card.setAttribute("rx", "4.5");
    card.setAttribute("fill", "#F5ECDD");
    card.setAttribute("stroke", "#F4D187");
    card.setAttribute("stroke-width", "2.2");
    inner.appendChild(card);

    // Ribbon cap
    const ribbonColor = state.myWish.mode === "christmas" ? "#C45A47" : "#D8B26A";
    const cap = document.createElementNS(ns, "rect");
    cap.setAttribute("x", "-15");
    cap.setAttribute("y", "10");
    cap.setAttribute("width", "30");
    cap.setAttribute("height", "8");
    cap.setAttribute("rx", "3.2");
    cap.setAttribute("fill", ribbonColor);
    inner.appendChild(cap);

    // Tiny star seal
    const star = document.createElementNS(ns, "circle");
    star.setAttribute("cx", "0");
    star.setAttribute("cy", "14");
    star.setAttribute("r", "2.2");
    star.setAttribute("fill", "#FFF7E2");
    inner.appendChild(star);

    // Stylish lines representing personal wish
    [24, 30, 36].forEach((ly, li) => {
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", "-8.5");
      line.setAttribute("y1", String(ly));
      line.setAttribute("x2", li === 2 ? "2.5" : "8.5");
      line.setAttribute("y2", String(ly));
      line.setAttribute("stroke", "rgba(65, 48, 34, 0.45)");
      line.setAttribute("stroke-width", "1.7");
      line.setAttribute("stroke-linecap", "round");
      inner.appendChild(line);
    });

    // Clear "ของคุณ" badge pill underneath
    const badge = document.createElementNS(ns, "rect");
    badge.setAttribute("x", "-23");
    badge.setAttribute("y", "52");
    badge.setAttribute("width", "46");
    badge.setAttribute("height", "16");
    badge.setAttribute("rx", "8");
    badge.classList.add("my-card-badge-bg");
    inner.appendChild(badge);

    const badgeText = document.createElementNS(ns, "text");
    badgeText.setAttribute("x", "0");
    badgeText.setAttribute("y", "63.2");
    badgeText.setAttribute("text-anchor", "middle");
    badgeText.classList.add("my-card-badge-text");
    badgeText.textContent = "ของคุณ";
    inner.appendChild(badgeText);

    btn.appendChild(inner);
    btn.addEventListener("click", openMyCardModal);
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMyCardModal();
      }
    });

    pos.appendChild(btn);
    myWishTagLayer.appendChild(pos);
  }

  // Zoom-in Modal for User's Own Wish
  function openMyCardModal() {
    if (!state.myWish) return;
    modalOccasion.textContent = MODE_COPY[state.myWish.mode].occasionLabel;
    modalMessage.textContent = state.myWish.message;
    modalSender.textContent = state.myWish.senderName
      ? `— ${state.myWish.senderName}`
      : "— จากใจ (ไม่ระบุชื่อ)";
    cardModal.hidden = false;
    closeModalBtn.focus();
  }

  function closeMyCardModal() {
    cardModal.hidden = true;
  }

  openMyCardBtn.addEventListener("click", openMyCardModal);
  closeModalBtn.addEventListener("click", closeMyCardModal);
  cardModalBackdrop.addEventListener("click", closeMyCardModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!cardModal.hidden) closeMyCardModal();
      if (!wheelModal.hidden) closeWheelModal();
    }
  });

  function openWheelModal(sliceLabel, message, isFakeout) {
    wheelModalTag.textContent = isFakeout ? "โอ๊ะ! เดี๋ยวก่อนนะ..." : "ผลการสุ่มวงล้อ";
    wheelModalTitle.textContent = sliceLabel;
    wheelModalMessage.textContent = message;
    wheelModal.hidden = false;
    wheelModalRetryBtn.focus();
  }

  function closeWheelModal() {
    wheelModal.hidden = true;
  }

  wheelModalCloseBtn.addEventListener("click", closeWheelModal);
  wheelModalBackdrop.addEventListener("click", closeWheelModal);
  wheelModalRetryBtn.addEventListener("click", () => {
    closeWheelModal();
    spinWheel();
  });

  // =========================================================
  // LUCKY WHEEL (Always rigged to land on a "miss" slice!)
  // =========================================================
  const wCtx = wheelCanvas.getContext("2d");
  const sliceCount = WHEEL_SLICES.length;
  const sliceAngle = (Math.PI * 2) / sliceCount;
  let currentRotation = 0; // radians
  let isSpinning = false;
  let lastTickSlice = -1;

  function drawWheel() {
    const size = wheelCanvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 4;

    wCtx.clearRect(0, 0, size, size);
    wCtx.save();
    wCtx.translate(cx, cy);
    wCtx.rotate(currentRotation);

    WHEEL_SLICES.forEach((slice, i) => {
      const start = i * sliceAngle - Math.PI / 2;
      const end = start + sliceAngle;

      // Slice wedge
      wCtx.beginPath();
      wCtx.moveTo(0, 0);
      wCtx.arc(0, 0, radius, start, end);
      wCtx.closePath();
      wCtx.fillStyle = slice.color;
      wCtx.fill();

      // Divider gold line
      wCtx.lineWidth = 2;
      wCtx.strokeStyle = "rgba(229, 184, 105, 0.35)";
      wCtx.stroke();

      // Label text
      wCtx.save();
      wCtx.rotate(start + sliceAngle / 2);
      wCtx.textAlign = "right";
      wCtx.textBaseline = "middle";
      wCtx.fillStyle = slice.text;
      wCtx.font = slice.type === "prize"
        ? "600 19px 'IBM Plex Sans Thai', sans-serif"
        : "500 15.5px 'IBM Plex Sans Thai', sans-serif";
      wCtx.fillText(slice.label, radius - 22, 0);
      wCtx.restore();
    });

    // Outer subtle peg dots
    for (let i = 0; i < sliceCount; i++) {
      const a = i * sliceAngle - Math.PI / 2;
      wCtx.beginPath();
      wCtx.arc(Math.cos(a) * (radius - 6), Math.sin(a) * (radius - 6), 4, 0, Math.PI * 2);
      wCtx.fillStyle = "#F4D187";
      wCtx.fill();
    }

    wCtx.restore();
  }

  let spinCount = 0;

  function triggerPointerTick() {
    wheelPointer.classList.remove("is-tick");
    void wheelPointer.offsetWidth;
    wheelPointer.classList.add("is-tick");
  }

  function finishWheelSpin(landedSlice, fakeoutPrizeLabel) {
    isSpinning = false;
    spinWheelBtn.disabled = false;
    wheelCenterBtn.disabled = false;
    spinWheelBtn.textContent = "หมุนใหม่อีกครั้ง";

    const fakeoutMessages = [
      `เห้ยยย เมื่อกี้หยุดที่ ${fakeoutPrizeLabel} แล้วแท้ๆ แต่ลมคริสต์มาสพัดหมุนกลับเฉยเลย ฮาๆ`,
      `เกือบได้ ${fakeoutPrizeLabel} ไปกินขนมแล้วเชียว... แต่อยู่ดีๆ วงล้อก็เปลี่ยนใจถอยกลับซะงั้น!`,
      `ใจเต้นเลยใช่ไหม เมื่อกี้ชี้ที่ ${fakeoutPrizeLabel} แล้วนะ... เสียใจด้วย โดนแกงแล้วจ้า 😂`
    ];

    const message = fakeoutPrizeLabel
      ? fakeoutMessages[Math.floor(Math.random() * fakeoutMessages.length)]
      : FUNNY_MISS_MESSAGES[Math.floor(Math.random() * FUNNY_MISS_MESSAGES.length)];

    wheelResultTitle.textContent = landedSlice.label;
    wheelResultText.textContent = message;
    wheelResult.hidden = false;

    openWheelModal(landedSlice.label, message, Boolean(fakeoutPrizeLabel));
  }

  function spinWheel() {
    if (isSpinning) return;
    isSpinning = true;
    spinCount += 1;
    spinWheelBtn.disabled = true;
    wheelCenterBtn.disabled = true;
    wheelResult.hidden = true;
    closeWheelModal();

    // First spin & ~65% of spins do the cheeky fake-out (stops on a money prize, then creeps back to miss!)
    const doFakeout = spinCount === 1 || Math.random() < 0.65;

    const missIndices = WHEEL_SLICES
      .map((s, idx) => (s.type === "miss" ? idx : -1))
      .filter((idx) => idx >= 0);

    const targetMissIndex = missIndices[Math.floor(Math.random() * missIndices.length)];
    // Adjacent prize slice right before the target miss slice (index - 1)
    const prizeIndex = (targetMissIndex - 1 + sliceCount) % sliceCount;

    const missBias = (Math.random() - 0.5) * 0.45;
    const finalCenterAngle = targetMissIndex * sliceAngle + sliceAngle / 2 + missBias * sliceAngle;
    const prizeCenterAngle = prizeIndex * sliceAngle + sliceAngle * 0.52;

    const stopAngle = doFakeout ? prizeCenterAngle : finalCenterAngle;
    const targetMod = (Math.PI * 2 - (stopAngle % (Math.PI * 2))) % (Math.PI * 2);
    const currentMod = ((currentRotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const deltaToTarget = (targetMod - currentMod + Math.PI * 2) % (Math.PI * 2);

    const extraSpins = (5 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    const startRotation = currentRotation;
    const mainDelta = extraSpins + deltaToTarget;
    const mainDuration = 4100;
    const startTime = performance.now();

    function easeOutQuart(t) {
      return 1 - Math.pow(1 - t, 4);
    }

    function easeInOutBackSoft(t) {
      const c1 = 1.4;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    function updateTick() {
      const normalized = ((Math.PI * 2 - (currentRotation % (Math.PI * 2))) % (Math.PI * 2));
      const passingSlice = Math.floor(normalized / sliceAngle);
      if (passingSlice !== lastTickSlice) {
        lastTickSlice = passingSlice;
        triggerPointerTick();
      }
    }

    function runFakeoutRollback() {
      // Brief pause on the prize slice so the user thinks they won!
      setTimeout(() => {
        const rollbackStart = currentRotation;
        const rollbackTargetMod = (Math.PI * 2 - (finalCenterAngle % (Math.PI * 2))) % (Math.PI * 2);
        const curMod = ((rollbackStart % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        // Move backwards (clockwise / negative rotation) into the adjacent miss slice
        let rollbackDelta = rollbackTargetMod - curMod;
        if (rollbackDelta > 0) rollbackDelta -= Math.PI * 2;

        const rollbackDuration = 820;
        const rbStartTime = performance.now();

        function rollbackFrame(now) {
          const t = Math.min((now - rbStartTime) / rollbackDuration, 1);
          currentRotation = rollbackStart + rollbackDelta * easeInOutBackSoft(t);
          drawWheel();
          updateTick();

          if (t < 1) {
            requestAnimationFrame(rollbackFrame);
          } else {
            finishWheelSpin(WHEEL_SLICES[targetMissIndex], WHEEL_SLICES[prizeIndex].label);
          }
        }

        requestAnimationFrame(rollbackFrame);
      }, 650);
    }

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / mainDuration, 1);
      currentRotation = startRotation + mainDelta * easeOutQuart(t);
      drawWheel();
      updateTick();

      if (t < 1) {
        requestAnimationFrame(frame);
      } else if (doFakeout) {
        runFakeoutRollback();
      } else {
        finishWheelSpin(WHEEL_SLICES[targetMissIndex], null);
      }
    }

    requestAnimationFrame(frame);
  }

  spinWheelBtn.addEventListener("click", spinWheel);
  wheelCenterBtn.addEventListener("click", spinWheel);

  // =========================================================
  // Soft Falling Dot Snow (Claude-inspired minimal dark sky)
  // =========================================================
  const snowCanvas = document.getElementById("snow-canvas");
  const sCtx = snowCanvas.getContext("2d");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 0;
  let height = 0;
  let flakes = [];

  function resizeSnow() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    snowCanvas.width = Math.floor(width * dpr);
    snowCanvas.height = Math.floor(height * dpr);
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = Math.min(Math.max(Math.floor((width * height) / 14500), 42), 110);
    if (flakes.length < targetCount) {
      for (let i = flakes.length; i < targetCount; i++) {
        flakes.push(createFlake(true));
      }
    } else if (flakes.length > targetCount) {
      flakes = flakes.slice(0, targetCount);
    }
  }

  function createFlake(randomY = false) {
    const depth = Math.random();
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -10,
      r: 0.9 + depth * 2.2,
      speedY: 0.25 + depth * 0.65,
      driftPhase: Math.random() * Math.PI * 2,
      driftSpeed: 0.004 + Math.random() * 0.008,
      driftAmp: 0.18 + depth * 0.35,
      alpha: 0.16 + depth * 0.44,
      warmTint: Math.random() < 0.16
    };
  }

  function drawSnow() {
    sCtx.clearRect(0, 0, width, height);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (!prefersReducedMotion) {
        f.y += f.speedY;
        f.driftPhase += f.driftSpeed;
        f.x += Math.sin(f.driftPhase) * f.driftAmp;
        if (f.y > height + 8) flakes[i] = createFlake(false);
        else if (f.x > width + 8) f.x = -6;
        else if (f.x < -8) f.x = width + 6;
      }
      sCtx.beginPath();
      sCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sCtx.fillStyle = f.warmTint
        ? `rgba(240, 215, 165, ${f.alpha * 0.8})`
        : `rgba(242, 237, 228, ${f.alpha})`;
      sCtx.fill();
    }
    if (!prefersReducedMotion) requestAnimationFrame(drawSnow);
  }

  window.addEventListener("resize", () => {
    resizeSnow();
    if (prefersReducedMotion) drawSnow();
  });

  // Boot
  setMode("christmas");
  updateCooldownUI();
  updateCountersUI();
  renderFairyLights();
  renderWishTags();
  renderMyWishCard();
  drawWheel();
  resizeSnow();
  drawSnow();
  refreshCountsFromDatabase();
})();
