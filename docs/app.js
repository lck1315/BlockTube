(() => {
  "use strict";

  const STORAGE_KEYS = {
    SETTINGS: "blocktube_web_settings_v2",
    FAVORITES: "blocktube_web_favorites_v1",
    HISTORY: "blocktube_web_history_v1",
  };

  const DEFAULT_PIPED_APIS = [
    "https://api.piped.private.coffee",
    "https://pipedapi.leptons.xyz",
    "https://pipedapi.nosebs.ru",
  ];

  const TOPICS = [
    { id: "TRENDING", label: "전체", code: "HOT", desc: "지금 가장 화제인 인기 급상승 영상", query: "한국 인기 급상승 동영상" },
    { id: "MUSIC", label: "음악", code: "MUS", desc: "광고 없는 음악 · 플레이리스트 감상", query: "인기 음악 플레이리스트 공식 MV" },
    { id: "POLITICS", label: "정치", code: "POL", desc: "국내외 정치 뉴스 및 시사 분석", query: "정치 뉴스 시사 분석" },
    { id: "ECONOMY", label: "경제", code: "ECO", desc: "경제 동향, 증시, 재테크 이슈", query: "경제 뉴스 증시 재테크" },
    { id: "SCIENCE", label: "과학", code: "SCI", desc: "우주, 물리, 자연, 최신 과학 해설", query: "과학 다큐 우주 신기술 해설" },
    { id: "TECH", label: "테크", code: "TEC", desc: "IT 기기, AI, 가젯 리뷰", query: "IT 테크 신제품 AI 리뷰" },
    { id: "GAMING", label: "게임", code: "GAM", desc: "콘솔, 인디, 레트로 게임 소식", query: "게임 리뷰 신작 레트로 게임" },
    { id: "DOCUMENTARY", label: "다큐", code: "DOC", desc: "역사, 세계, 교양 다큐멘터리", query: "다큐멘터리 역사 교양 지식" },
  ];

  const MUSIC_GENRES = [
    { id: "ALL", label: "인기 음악", query: "한국 인기 음악 플레이리스트 공식 MV" },
    { id: "KPOP", label: "K-POP", query: "최신 KPOP 인기곡 플레이리스트" },
    { id: "LOFI", label: "로파이·집중", query: "lofi hip hop study beats playlist" },
    { id: "JAZZ", label: "재즈·카페", query: "카페 재즈 플레이리스트 부드러운 음악" },
    { id: "BALLAD", label: "발라드", query: "감성 발라드 모음 플레이리스트" },
    { id: "CLASSIC", label: "클래식·피아노", query: "클래식 피아노 명곡 모음" },
  ];

  const TRENDING_DIVERSE_QUERIES = [
    "오늘 최신 인기 영상",
    "최신 예능 하이라이트",
    "실시간 화제 뉴스",
    "최신 IT 테크 리뷰",
    "인기 음악 플레이리스트",
    "최신 과학 다큐멘터리",
    "한국 브이로그 추천",
    "최신 게임 리뷰",
    "경제 재테크 최신",
    "여행 맛집 추천 영상",
  ];

  const FEED_SUFFIXES = ["최신", "추천", "화제", "인기", "모음", "핵심", "하이라이트", "리뷰", "이슈"];

  const defaultSettings = {
    accent: "SIGNAL_ORANGE",
    fontScale: "NORMAL",
    defaultTopic: "TRENDING",
    defaultRate: 1.0,
    preferNativeStream: true,
    audioOnly: false,
    backgroundPlay: true,
    customPipedApi: "",
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  const state = {
    settings: { ...defaultSettings, ...loadJson(STORAGE_KEYS.SETTINGS, {}) },
    favorites: loadJson(STORAGE_KEYS.FAVORITES, []),
    history: loadJson(STORAGE_KEYS.HISTORY, []),
    activeTopic: "TRENDING",
    activeMusicGenre: "ALL",
    libraryMode: "NONE",
    searchQuery: null,
    feedVideos: [],
    selectedVideo: null,
    relatedVideos: [],
    isMinimized: false,
    useNativeStream: false,
    audioOnly: false,
    repeatOne: false,
    playbackRate: 1.0,
    feedToken: 0,
    videoToken: 0,
    feedMoreStep: 0,
    trendingRefreshIdx: 0,
    relatedMoreStep: 0,
    isLoadingMore: false,
    sleepRemainingSec: null,
    sleepInterval: null,
    osdTimer: null,
    suggestTimer: null,
    activeSettingsTab: "playback",
  };

  state.activeTopic = state.settings.defaultTopic || "TRENDING";
  state.playbackRate = Number(state.settings.defaultRate) || 1.0;
  state.useNativeStream = !!state.settings.preferNativeStream;
  state.audioOnly = !!state.settings.audioOnly;

  const el = {
    btnSidebarToggle: document.getElementById("btn-sidebar-toggle"),
    brandHome: document.getElementById("brand-home"),
    sleepBadge: document.getElementById("sleep-badge"),
    btnRefresh: document.getElementById("btn-refresh"),
    btnSettings: document.getElementById("btn-settings"),
    searchForm: document.getElementById("search-form"),
    searchInput: document.getElementById("search-input"),
    btnSearchClear: document.getElementById("btn-search-clear"),
    searchSuggestions: document.getElementById("search-suggestions"),
    ytSidebar: document.getElementById("yt-sidebar"),
    chipBarWrap: document.getElementById("chip-bar-wrap"),
    topicNav: document.getElementById("topic-nav"),
    musicBar: document.getElementById("music-bar"),
    musicGenreList: document.getElementById("music-genre-list"),
    contextBar: document.getElementById("context-bar"),
    contextLabel: document.getElementById("context-label"),
    btnContextBack: document.getElementById("btn-context-back"),
    feedView: document.getElementById("feed-view"),
    feedStatus: document.getElementById("feed-status"),
    feedGrid: document.getElementById("feed-grid"),
    btnLoadMore: document.getElementById("btn-load-more"),
    watchView: document.getElementById("watch-view"),
    ytIframe: document.getElementById("yt-iframe"),
    nativeVideo: document.getElementById("native-video"),
    audioOnlyStage: document.getElementById("audio-only-stage"),
    audioAlbumArt: document.getElementById("audio-album-art"),
    nativeAudio: document.getElementById("native-audio"),
    playerLoading: document.getElementById("player-loading"),
    btnModeToggle: document.getElementById("btn-mode-toggle"),
    btnAudioOnly: document.getElementById("btn-audio-only"),
    btnRepeat: document.getElementById("btn-repeat"),
    btnSpeed: document.getElementById("btn-speed"),
    btnCopyLink: document.getElementById("btn-copy-link"),
    btnMinimize: document.getElementById("btn-minimize"),
    watchTitle: document.getElementById("watch-title"),
    watchChannelBlock: document.getElementById("watch-channel-block"),
    watchChannelAvatar: document.getElementById("watch-channel-avatar"),
    watchChannel: document.getElementById("watch-channel"),
    watchMeta: document.getElementById("watch-meta"),
    watchDescBox: document.getElementById("watch-desc-box"),
    watchDesc: document.getElementById("watch-desc"),
    btnToggleFav: document.getElementById("btn-toggle-fav"),
    btnToggleDesc: document.getElementById("btn-toggle-desc"),
    relatedList: document.getElementById("related-list"),
    btnMoreRelated: document.getElementById("btn-more-related"),
    miniBar: document.getElementById("mini-bar"),
    miniThumb: document.getElementById("mini-thumb"),
    miniTitle: document.getElementById("mini-title"),
    miniChannel: document.getElementById("mini-channel"),
    btnMiniRestore: document.getElementById("btn-mini-restore"),
    btnMiniClose: document.getElementById("btn-mini-close"),
    osdBadge: document.getElementById("osd-badge"),
    mobNavHome: document.getElementById("mob-nav-home"),
    mobNavMusic: document.getElementById("mob-nav-music"),
    mobNavSearch: document.getElementById("mob-nav-search"),
    mobNavFav: document.getElementById("mob-nav-fav"),
    mobNavHist: document.getElementById("mob-nav-hist"),
    settingsModal: document.getElementById("settings-modal"),
    btnSettingsClose: document.getElementById("btn-settings-close"),
    settingsBody: document.getElementById("settings-body"),
  };

  function showOsd(msg) {
    el.osdBadge.textContent = msg;
    el.osdBadge.classList.remove("hidden");
    clearTimeout(state.osdTimer);
    state.osdTimer = setTimeout(() => el.osdBadge.classList.add("hidden"), 1700);
  }

  function applyTheme() {
    document.body.dataset.accent = state.settings.accent || "SIGNAL_ORANGE";
    document.body.dataset.font = state.settings.fontScale || "NORMAL";
  }

  function saveSettings() {
    saveJson(STORAGE_KEYS.SETTINGS, state.settings);
    applyTheme();
  }

  function formatDuration(sec) {
    const s = Number(sec);
    if (!Number.isFinite(s) || s <= 0) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = Math.floor(s % 60);
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function formatKoreanViews(n) {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return "";
    if (num >= 100_000_000) return `조회수 ${(num / 100_000_000).toFixed(1)}억회`;
    if (num >= 10_000) {
      const v = num / 10_000;
      return v >= 10 ? `조회수 ${Math.floor(v)}만회` : `조회수 ${v.toFixed(1)}만회`;
    }
    if (num >= 1000) return `조회수 ${(num / 1000).toFixed(1)}천회`;
    return `조회수 ${num}회`;
  }

  function extractVideoId(input) {
    if (!input) return null;
    const trimmed = input.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    try {
      const u = new URL(trimmed);
      if (u.hostname.includes("youtu.be")) {
        const seg = u.pathname.replace("/", "").slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
      }
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    } catch {
      const m = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
    return null;
  }

  function getApiBases() {
    const list = [];
    if (state.settings.customPipedApi && state.settings.customPipedApi.trim()) {
      list.push(state.settings.customPipedApi.trim().replace(/\/+$/, ""));
    }
    for (const base of DEFAULT_PIPED_APIS) {
      if (!list.includes(base)) list.push(base);
    }
    return list;
  }

  async function fetchPipedJson(path) {
    for (const base of getApiBases()) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      try {
        const res = await fetch(`${base}${path}`, { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) return await res.json();
      } catch {
        clearTimeout(timer);
      }
    }
    return null;
  }

  function ytThumbUrl(videoId) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }

  function resolveAvatarUrl(rawUrl) {
    if (!rawUrl) return "";
    // proxy.piped.* 가 502를 반환하는 경우가 많아 원본 yt3.ggpht.com URL로 복원
    try {
      const u = new URL(rawUrl);
      const hostParam = u.searchParams.get("host");
      if (hostParam && hostParam.includes("ggpht.com")) {
        return `https://${hostParam}${u.pathname}`;
      }
      if (u.hostname.includes("proxy.piped.")) return "";
    } catch {
      return "";
    }
    return rawUrl;
  }

  function normalizePipedItem(item) {
    if (!item) return null;
    const rawUrl = item.url || "";
    const videoId = extractVideoId(rawUrl.startsWith("http") ? rawUrl : `https://youtube.com${rawUrl}`);
    if (!videoId) return null;
    return {
      videoId,
      title: item.title || "제목 없음",
      channelName: item.uploaderName || "YouTube",
      channelAvatarUrl: resolveAvatarUrl(item.uploaderAvatar || ""),
      viewCountText: item.views >= 0 ? formatKoreanViews(item.views) : "",
      publishedTimeText: item.uploadedDate || "",
      durationText: formatDuration(item.duration),
      thumbnailUrl: ytThumbUrl(videoId),
    };
  }

  async function apiFetchTrending() {
    const data = await fetchPipedJson("/trending?region=KR");
    if (Array.isArray(data)) return data.map(normalizePipedItem).filter(Boolean);
    return apiFetchSearch("한국 인기 급상승 동영상");
  }

  async function apiFetchSearch(query) {
    const q = encodeURIComponent(query.trim());
    const data = await fetchPipedJson(`/search?q=${q}&filter=videos`);
    const arr = Array.isArray(data) ? data : data?.items;
    if (Array.isArray(arr)) {
      return arr
        .filter((it) => !it.type || it.type === "stream")
        .map(normalizePipedItem)
        .filter(Boolean);
    }
    return [];
  }

  async function apiFetchSuggestions(query) {
    const q = encodeURIComponent(query.trim());
    if (!q) return [];
    const data = await fetchPipedJson(`/suggestions?query=${q}`);
    return Array.isArray(data) ? data.slice(0, 8) : [];
  }

  async function apiFetchStreamDetail(videoId) {
    const data = await fetchPipedJson(`/streams/${videoId}`);
    if (!data || data.error) return null;
    const related = Array.isArray(data.relatedStreams)
      ? data.relatedStreams.map(normalizePipedItem).filter(Boolean)
      : [];

    const videoStreams = (data.videoStreams || []).filter((s) => !s.videoOnly && s.url);
    const mp4Muxed = videoStreams
      .filter((s) => (s.mimeType || "").includes("mp4"))
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    const bestMuxed = mp4Muxed[0] || videoStreams[0] || null;

    const audioStreams = (data.audioStreams || []).filter((s) => s.url);
    const mp4Audio = audioStreams
      .filter((s) => (s.mimeType || "").includes("mp4"))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const bestAudio = mp4Audio[0] || audioStreams[0] || null;

    return {
      title: data.title || "",
      channelName: data.uploader || "",
      channelAvatarUrl: resolveAvatarUrl(data.uploaderAvatar || ""),
      viewCountText: formatKoreanViews(data.views),
      publishedTimeText: (data.uploadDate || "").slice(0, 10).replaceAll("-", "."),
      description: data.description || "",
      relatedVideos: related,
      hlsUrl: data.hls || null,
      muxedUrl: bestMuxed?.url || null,
      audioUrl: bestAudio?.url || null,
    };
  }

  // =========================================================================
  // 네비게이션 & 카드 렌더링
  // =========================================================================

  function buildTopicNav() {
    el.topicNav.innerHTML = "";
    for (const t of TOPICS) {
      const btn = document.createElement("button");
      btn.className = "pill-btn";
      btn.dataset.topic = t.id;
      btn.textContent = t.label;
      btn.addEventListener("click", () => loadTopicFeed(t.id));
      el.topicNav.appendChild(btn);
    }

    el.musicGenreList.innerHTML = "";
    for (const g of MUSIC_GENRES) {
      const btn = document.createElement("button");
      btn.className = "chip-btn";
      btn.dataset.genre = g.id;
      btn.textContent = g.label;
      btn.addEventListener("click", () => selectMusicGenre(g.id));
      el.musicGenreList.appendChild(btn);
    }
  }

  function updateNavHighlights() {
    const isFeed = !el.feedView.classList.contains("hidden");
    el.chipBarWrap.classList.toggle("hidden", !isFeed);

    el.topicNav.querySelectorAll("button").forEach((btn) => {
      const active =
        state.libraryMode === "NONE" &&
        !state.searchQuery &&
        state.activeTopic === btn.dataset.topic;
      btn.classList.toggle("active", active);
    });

    el.ytSidebar.querySelectorAll(".sidebar-item").forEach((btn) => {
      const side = btn.dataset.side;
      const active =
        (side === "FAVORITES" && state.libraryMode === "FAVORITES") ||
        (side === "HISTORY" && state.libraryMode === "HISTORY") ||
        (state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic === side);
      btn.classList.toggle("active", active);
    });

    const showMusic =
      isFeed &&
      state.libraryMode === "NONE" &&
      !state.searchQuery &&
      state.activeTopic === "MUSIC";
    el.musicBar.classList.toggle("hidden", !showMusic);

    el.musicGenreList.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", state.activeMusicGenre === btn.dataset.genre);
    });

    el.mobNavHome?.classList.toggle(
      "active",
      isFeed && state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic !== "MUSIC"
    );
    el.mobNavMusic?.classList.toggle(
      "active",
      isFeed && state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic === "MUSIC"
    );
    el.mobNavSearch?.classList.toggle("active", !!state.searchQuery);
    el.mobNavFav?.classList.toggle("active", isFeed && state.libraryMode === "FAVORITES");
    el.mobNavHist?.classList.toggle("active", isFeed && state.libraryMode === "HISTORY");
  }

  function createVideoCardEl(video) {
    const card = document.createElement("article");
    card.className = "video-card";
    const meta = [video.viewCountText, video.publishedTimeText].filter(Boolean).join(" · ") || "YouTube";
    const safeThumb = video.videoId ? ytThumbUrl(video.videoId) : video.thumbnailUrl;
    const safeAvatar = resolveAvatarUrl(video.channelAvatarUrl || "");
    const avatarHtml = safeAvatar
      ? `<img loading="lazy" src="${safeAvatar}" alt="" onerror="this.remove()" />`
      : "▶";

    card.innerHTML = `
      <div class="thumb-wrap">
        <img loading="lazy" src="${safeThumb}" alt="" />
        ${video.durationText ? `<span class="duration-badge">${video.durationText}</span>` : ""}
      </div>
      <div class="card-body">
        <div class="channel-avatar">${avatarHtml}</div>
        <div class="card-text-col">
          <div class="card-title"></div>
          <div class="card-channel" title="채널 영상 검색"></div>
          <div class="card-meta"></div>
        </div>
      </div>
    `;
    card.querySelector(".card-title").textContent = video.title;
    const chEl = card.querySelector(".card-channel");
    chEl.textContent = video.channelName;
    chEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (video.channelName && video.channelName !== "YouTube") {
        el.searchInput.value = video.channelName;
        searchVideos(video.channelName);
      }
    });
    card.querySelector(".card-meta").textContent = meta;
    card.addEventListener("click", () => openVideo(video));
    return card;
  }

  function renderFeedGrid(items, append = false) {
    if (!append) el.feedGrid.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (const v of items) frag.appendChild(createVideoCardEl(v));
    el.feedGrid.appendChild(frag);
  }

  function showFeedMessage(msg) {
    el.feedGrid.innerHTML = "";
    el.feedStatus.textContent = msg;
    el.feedStatus.classList.remove("hidden");
    el.btnLoadMore.classList.add("hidden");
  }

  // =========================================================================
  // 피드 / 검색 / 보관함
  // =========================================================================

  async function loadTopicFeed(topicId) {
    const topic = TOPICS.find((t) => t.id === topicId) || TOPICS[0];
    state.activeTopic = topic.id;
    state.libraryMode = "NONE";
    state.searchQuery = null;
    state.feedMoreStep = 0;
    el.contextBar.classList.add("hidden");
    hideSuggestions();

    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateNavHighlights();

    const token = ++state.feedToken;
    state.feedVideos = [];
    showFeedMessage(`${topic.label} 영상 불러오는 중...`);

    let items = [];
    if (topic.id === "TRENDING") {
      items = await apiFetchTrending();
    } else if (topic.id === "MUSIC") {
      const genre = MUSIC_GENRES.find((g) => g.id === state.activeMusicGenre) || MUSIC_GENRES[0];
      items = await apiFetchSearch(genre.query);
    } else {
      items = await apiFetchSearch(topic.query);
    }

    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage("영상을 불러오지 못했습니다.\n상단 새로고침(↻)을 누르거나 검색창에 유튜브 URL을 입력해 보세요.");
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderFeedGrid(items, false);
  }

  async function selectMusicGenre(genreId) {
    const genre = MUSIC_GENRES.find((g) => g.id === genreId) || MUSIC_GENRES[0];
    state.activeTopic = "MUSIC";
    state.activeMusicGenre = genre.id;
    state.libraryMode = "NONE";
    state.searchQuery = null;
    state.feedMoreStep = 0;
    updateNavHighlights();

    const token = ++state.feedToken;
    showFeedMessage(`🎵 ${genre.label} 불러오는 중...`);
    const items = await apiFetchSearch(genre.query);
    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage("음악 목록을 불러오지 못했습니다.");
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderFeedGrid(items, false);
  }

  async function searchVideos(rawQuery) {
    const q = rawQuery.trim();
    if (!q) return;
    hideSuggestions();

    const directId = extractVideoId(q);
    if (directId) {
      openVideo({
        videoId: directId,
        title: `YouTube 영상 (${directId})`,
        channelName: "YouTube",
        channelAvatarUrl: "",
        viewCountText: "",
        publishedTimeText: "",
        durationText: "",
        thumbnailUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      });
      return;
    }

    state.libraryMode = "NONE";
    state.searchQuery = q;
    state.feedMoreStep = 0;
    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateNavHighlights();

    el.contextLabel.textContent = `검색 결과: "${q}"`;
    el.contextBar.classList.remove("hidden");

    const token = ++state.feedToken;
    showFeedMessage(`"${q}" 검색 중...`);

    const items = await apiFetchSearch(q);
    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage(`"${q}" 검색 결과가 없습니다.`);
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderFeedGrid(items, false);
  }

  async function loadMoreFeed() {
    if (state.isLoadingMore || state.libraryMode !== "NONE") return;
    state.isLoadingMore = true;
    el.btnLoadMore.textContent = "추천 영상 더 불러오는 중...";
    el.btnLoadMore.disabled = true;

    const token = state.feedToken;
    const existing = new Set(state.feedVideos.map((v) => v.videoId));
    let added = [];

    for (let attempt = 0; attempt < 3; attempt++) {
      state.feedMoreStep += 1;
      let query = "";
      if (state.activeTopic === "TRENDING" && !state.searchQuery) {
        query = TRENDING_DIVERSE_QUERIES[(state.feedMoreStep - 1) % TRENDING_DIVERSE_QUERIES.length];
      } else {
        const topic = TOPICS.find((t) => t.id === state.activeTopic) || TOPICS[0];
        const base =
          state.searchQuery ||
          (state.activeTopic === "MUSIC"
            ? (MUSIC_GENRES.find((g) => g.id === state.activeMusicGenre) || MUSIC_GENRES[0]).query
            : topic.query);
        const suffix = FEED_SUFFIXES[(state.feedMoreStep - 1) % FEED_SUFFIXES.length];
        query = `${base} ${suffix}`;
      }

      const items = await apiFetchSearch(query);
      if (token !== state.feedToken) {
        state.isLoadingMore = false;
        el.btnLoadMore.textContent = "영상 더 불러오기";
        el.btnLoadMore.disabled = false;
        return;
      }
      const unique = items.filter((v) => !existing.has(v.videoId));
      if (unique.length) {
        added = unique;
        break;
      }
    }

    state.isLoadingMore = false;
    el.btnLoadMore.textContent = "영상 더 불러오기";
    el.btnLoadMore.disabled = false;

    if (added.length) {
      state.feedVideos.push(...added);
      renderFeedGrid(added, true);
    }
  }

  async function refreshCurrentFeed() {
    if (state.libraryMode !== "NONE") {
      openLibraryMode(state.libraryMode);
      return;
    }
    if (state.searchQuery) {
      searchVideos(state.searchQuery);
      return;
    }
    if (state.activeTopic === "TRENDING") {
      state.trendingRefreshIdx = (state.trendingRefreshIdx + 1) % (TRENDING_DIVERSE_QUERIES.length + 1);
      const token = ++state.feedToken;
      showOsd("🔄 새 추천 영상 업데이트 중...");
      const items =
        state.trendingRefreshIdx === 0
          ? await apiFetchTrending()
          : await apiFetchSearch(TRENDING_DIVERSE_QUERIES[state.trendingRefreshIdx - 1]);
      if (token !== state.feedToken) return;
      if (items.length) {
        state.feedVideos = items;
        el.feedStatus.classList.add("hidden");
        el.btnLoadMore.classList.remove("hidden");
        renderFeedGrid(items, false);
      }
      return;
    }
    loadTopicFeed(state.activeTopic);
  }

  function openLibraryMode(mode) {
    state.libraryMode = mode;
    state.searchQuery = null;
    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateNavHighlights();

    const list = mode === "FAVORITES" ? state.favorites : state.history;
    el.contextLabel.textContent =
      mode === "FAVORITES" ? `⭐ 즐겨찾기 (${list.length}개)` : `🕒 시청 기록 (${list.length}개)`;
    el.contextBar.classList.remove("hidden");
    el.btnLoadMore.classList.add("hidden");

    if (!list.length) {
      showFeedMessage(
        mode === "FAVORITES"
          ? "저장한 즐겨찾기가 없습니다.\n영상 시청 화면에서 ☆ 즐겨찾기를 눌러 추가해 보세요!"
          : "최근 시청 기록이 없습니다."
      );
      return;
    }
    el.feedStatus.classList.add("hidden");
    renderFeedGrid(list, false);
  }

  // =========================================================================
  // 연관 검색어 드롭다운 (YouTube 동일)
  // =========================================================================

  function hideSuggestions() {
    el.searchSuggestions.classList.add("hidden");
    el.searchSuggestions.innerHTML = "";
  }

  function renderSuggestions(list) {
    if (!list.length) {
      hideSuggestions();
      return;
    }
    el.searchSuggestions.innerHTML = "";
    for (const text of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion-item";
      btn.innerHTML = `<span>🔍</span><span></span>`;
      btn.querySelectorAll("span")[1].textContent = text;
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        el.searchInput.value = text;
        el.btnSearchClear.classList.remove("hidden");
        searchVideos(text);
      });
      el.searchSuggestions.appendChild(btn);
    }
    el.searchSuggestions.classList.remove("hidden");
  }

  // =========================================================================
  // 시청 화면 / 플레이어
  // =========================================================================

  function stopAllMedia() {
    el.ytIframe.src = "about:blank";
    el.nativeVideo.pause();
    el.nativeVideo.removeAttribute("src");
    el.nativeVideo.load();
    el.nativeAudio.pause();
    el.nativeAudio.removeAttribute("src");
    el.nativeAudio.load();
  }

  function addToHistory(video) {
    const clean = { ...video };
    delete clean._detail;
    state.history = [clean, ...state.history.filter((v) => v.videoId !== video.videoId)].slice(0, 50);
    saveJson(STORAGE_KEYS.HISTORY, state.history);
  }

  function isFavorite(videoId) {
    return state.favorites.some((v) => v.videoId === videoId);
  }

  function updateFavButton() {
    if (!state.selectedVideo) return;
    const fav = isFavorite(state.selectedVideo.videoId);
    el.btnToggleFav.textContent = fav ? "⭐ 즐겨찾기됨" : "☆ 즐겨찾기";
    el.btnToggleFav.classList.toggle("active", fav);
  }

  function updatePlayerToolbarUI() {
    el.btnModeToggle.textContent = state.useNativeStream ? "🛡 무광고 모드" : "🎬 YT 임베드";
    el.btnModeToggle.classList.toggle("active", state.useNativeStream);
    el.btnAudioOnly.classList.toggle("active", state.audioOnly);
    el.btnRepeat.classList.toggle("active", state.repeatOne);
    el.btnSpeed.textContent = `${state.playbackRate}x`;
  }

  function setWatchChannelAvatar(url) {
    if (url) {
      el.watchChannelAvatar.innerHTML = `<img src="${url}" alt="" onerror="this.remove()" />`;
    } else {
      el.watchChannelAvatar.textContent = "▶";
    }
  }

  function activateAdFreeInvidiousEmbed(videoId) {
    el.nativeVideo.pause();
    el.nativeAudio.pause();
    el.nativeVideo.classList.add("hidden");
    el.audioOnlyStage.classList.add("hidden");
    el.playerLoading.classList.add("hidden");
    el.ytIframe.classList.remove("hidden");
    const loopParam = state.repeatOne ? "&loop=1" : "";
    const listenParam = state.audioOnly ? "&listen=1" : "";
    el.ytIframe.src = `https://yewtu.be/embed/${videoId}?autoplay=1&local=true&quality=dash${loopParam}${listenParam}`;
  }

  function activateEmbedPlayer(videoId) {
    el.nativeVideo.pause();
    el.nativeAudio.pause();
    el.nativeVideo.classList.add("hidden");
    el.audioOnlyStage.classList.add("hidden");
    el.playerLoading.classList.add("hidden");
    el.ytIframe.classList.remove("hidden");
    const loopParams = state.repeatOne ? `&loop=1&playlist=${videoId}` : "";
    el.ytIframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1${loopParams}`;
  }

  function activateNativePlayer(detail, video) {
    el.ytIframe.src = "about:blank";
    el.ytIframe.classList.add("hidden");
    el.playerLoading.classList.add("hidden");

    if (state.audioOnly && detail?.audioUrl) {
      el.nativeVideo.pause();
      el.nativeVideo.classList.add("hidden");
      el.audioOnlyStage.classList.remove("hidden");
      el.audioAlbumArt.src = video.videoId ? ytThumbUrl(video.videoId) : video.thumbnailUrl;
      el.nativeAudio.src = detail.audioUrl;
      el.nativeAudio.playbackRate = state.playbackRate;
      el.nativeAudio.loop = state.repeatOne;
      el.nativeAudio.play().catch(() => {});
      return true;
    }

    const mediaUrl = detail?.muxedUrl || detail?.hlsUrl;
    if (mediaUrl) {
      el.nativeAudio.pause();
      el.audioOnlyStage.classList.add("hidden");
      el.nativeVideo.classList.remove("hidden");
      el.nativeVideo.src = mediaUrl;
      el.nativeVideo.playbackRate = state.playbackRate;
      el.nativeVideo.loop = state.repeatOne;
      el.nativeVideo.play().catch(() => {});
      return true;
    }
    return false;
  }

  async function apiFetchLocalAdFreeStream(videoId, audioOnly) {
    // web_server.py로 실행 중이거나 커스텀 백엔드가 있으면 안드로이드와 동일한 순수 무광고 스트림 추출
    const isLocalOrigin = location.hostname === "localhost" || location.hostname === "127.0.0.1" || /^192\.168\.|^10\.|^172\./.test(location.hostname);
    if (!isLocalOrigin) return null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`/api/stream?v=${encodeURIComponent(videoId)}&audio=${audioOnly ? 1 : 0}`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      const d = await res.json();
      if (!d || d.error) return null;
      return {
        muxedUrl: d.isMuxed ? d.videoUrl : (d.hlsUrl || d.videoUrl),
        hlsUrl: d.hlsUrl || null,
        audioUrl: d.audioUrl || null,
      };
    } catch {
      return null;
    }
  }

  async function openVideo(video) {
    if (state.selectedVideo?.videoId === video.videoId && state.isMinimized) {
      restoreVideo();
      return;
    }

    state.selectedVideo = video;
    state.isMinimized = false;
    state.relatedVideos = [];
    state.relatedMoreStep = 0;
    addToHistory(video);
    hideSuggestions();

    el.feedView.classList.add("hidden");
    el.musicBar.classList.add("hidden");
    el.contextBar.classList.add("hidden");
    el.miniBar.classList.add("hidden");
    el.watchView.classList.remove("hidden");
    updateNavHighlights();
    window.scrollTo({ top: 0, behavior: "instant" });

    el.watchTitle.textContent = video.title;
    el.watchChannel.textContent = video.channelName;
    setWatchChannelAvatar(video.channelAvatarUrl);
    el.watchMeta.textContent = [video.viewCountText, video.publishedTimeText].filter(Boolean).join(" · ");
    el.watchDesc.textContent = "설명을 불러오는 중...";
    el.watchDesc.classList.add("collapsed");
    el.btnToggleDesc.textContent = "...더보기";
    updateFavButton();
    updatePlayerToolbarUI();

    el.miniThumb.src = video.thumbnailUrl;
    el.miniTitle.textContent = video.title;
    el.miniChannel.textContent = video.channelName;
    el.relatedList.innerHTML = "";

    const token = ++state.videoToken;
    el.playerLoading.classList.remove("hidden");

    // 1순위: 로컬 BlockTube 무광고 스트림 서버(안드로이드 동일 방식)
    // 2순위: Piped 공개 스트림 API
    // 3순위: 위 서버가 모두 막힌 정적 GitHub Pages 환경에서는 깨짐 없이 youtube-nocookie 플레이어로 즉시 재생
    const [localStream, detail] = await Promise.all([
      apiFetchLocalAdFreeStream(video.videoId, state.audioOnly),
      apiFetchStreamDetail(video.videoId),
    ]);
    if (token !== state.videoToken) return;

    const mergedDetail = {
      ...(detail || {}),
      muxedUrl: localStream?.muxedUrl || detail?.muxedUrl || null,
      hlsUrl: localStream?.hlsUrl || detail?.hlsUrl || null,
      audioUrl: localStream?.audioUrl || detail?.audioUrl || null,
    };
    state.selectedVideo._detail = mergedDetail;

    if (detail) {
      if (detail.title) {
        el.watchTitle.textContent = detail.title;
        el.miniTitle.textContent = detail.title;
      }
      if (detail.channelName) {
        el.watchChannel.textContent = detail.channelName;
        el.miniChannel.textContent = detail.channelName;
      }
      if (detail.channelAvatarUrl) setWatchChannelAvatar(detail.channelAvatarUrl);
      el.watchMeta.textContent = [detail.viewCountText, detail.publishedTimeText].filter(Boolean).join(" · ");
      el.watchDesc.textContent = detail.description || "설명이 없습니다.";
      state.relatedVideos = detail.relatedVideos || [];
      renderRelatedList(state.relatedVideos, false);
    }

    let playedNative = false;
    if (state.useNativeStream || state.audioOnly) {
      playedNative = activateNativePlayer(mergedDetail, video);
    }
    if (!playedNative) {
      // yewtu.be는 YouTube 403 차단으로 영상이 안 열리므로, 즉시 재생 보장되는 youtube-nocookie로 폴백
      activateEmbedPlayer(video.videoId);
    }

    if (state.relatedVideos.length < 4) {
      const fallback = await apiFetchSearch(video.title.slice(0, 28));
      if (token !== state.videoToken) return;
      const seen = new Set([video.videoId, ...state.relatedVideos.map((v) => v.videoId)]);
      const extra = fallback.filter((v) => !seen.has(v.videoId)).slice(0, 12);
      if (extra.length) {
        state.relatedVideos.push(...extra);
        renderRelatedList(extra, true);
      }
    }
  }

  function renderRelatedList(items, append = false) {
    if (!append) el.relatedList.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (const v of items) {
      const row = document.createElement("div");
      row.className = "related-row";
      const meta = [v.viewCountText, v.publishedTimeText].filter(Boolean).join(" · ");
      const safeThumb = v.videoId ? ytThumbUrl(v.videoId) : v.thumbnailUrl;
      row.innerHTML = `
        <div class="thumb-wrap">
          <img loading="lazy" src="${safeThumb}" alt="" />
          ${v.durationText ? `<span class="duration-badge">${v.durationText}</span>` : ""}
        </div>
        <div class="card-text-col">
          <div class="card-title"></div>
          <div class="card-channel"></div>
          <div class="card-meta"></div>
        </div>
      `;
      row.querySelector(".card-title").textContent = v.title;
      row.querySelector(".card-channel").textContent = v.channelName;
      row.querySelector(".card-meta").textContent = meta;
      row.addEventListener("click", () => openVideo(v));
      frag.appendChild(row);
    }
    el.relatedList.appendChild(frag);
  }

  function minimizeVideo() {
    if (!state.selectedVideo) {
      el.watchView.classList.add("hidden");
      el.feedView.classList.remove("hidden");
      updateNavHighlights();
      return;
    }
    state.isMinimized = true;
    el.watchView.classList.add("hidden");
    el.feedView.classList.remove("hidden");
    updateNavHighlights();
    if (state.settings.backgroundPlay) {
      el.miniBar.classList.remove("hidden");
    } else {
      closeVideo();
    }
  }

  function restoreVideo() {
    if (!state.selectedVideo) return;
    state.isMinimized = false;
    el.miniBar.classList.add("hidden");
    el.feedView.classList.add("hidden");
    el.watchView.classList.remove("hidden");
    updateNavHighlights();
  }

  function closeVideo() {
    stopAllMedia();
    state.selectedVideo = null;
    state.isMinimized = false;
    el.miniBar.classList.add("hidden");
    el.watchView.classList.add("hidden");
    el.feedView.classList.remove("hidden");
    updateNavHighlights();
  }

  function playNextAuto() {
    if (state.repeatOne) return;
    let next = null;
    if (state.activeTopic === "MUSIC" && state.selectedVideo) {
      const idx = state.feedVideos.findIndex((v) => v.videoId === state.selectedVideo.videoId);
      if (idx >= 0 && idx + 1 < state.feedVideos.length) next = state.feedVideos[idx + 1];
    }
    if (!next && state.relatedVideos.length) next = state.relatedVideos[0];
    if (next) {
      showOsd(`⏭ 다음 영상: ${next.title.slice(0, 22)}`);
      openVideo(next);
    }
  }

  // =========================================================================
  // 취침 타이머 & 4개 탭 설정 모달
  // =========================================================================

  function setSleepTimer(minutes) {
    clearInterval(state.sleepInterval);
    if (!minutes) {
      state.sleepRemainingSec = null;
      el.sleepBadge.classList.add("hidden");
      showOsd("🌙 취침 타이머 해제");
      return;
    }
    state.sleepRemainingSec = minutes * 60;
    const renderTick = () => {
      const m = Math.floor(state.sleepRemainingSec / 60);
      const s = state.sleepRemainingSec % 60;
      el.sleepBadge.textContent = `🌙 ${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      el.sleepBadge.classList.remove("hidden");
    };
    renderTick();
    showOsd(`🌙 취침 타이머 ${minutes}분 설정`);
    state.sleepInterval = setInterval(() => {
      state.sleepRemainingSec -= 1;
      if (state.sleepRemainingSec <= 0) {
        clearInterval(state.sleepInterval);
        state.sleepRemainingSec = null;
        el.sleepBadge.classList.add("hidden");
        stopAllMedia();
        showOsd("🌙 취침 타이머 종료 · 재생 정지");
      } else {
        renderTick();
      }
    }, 1000);
  }

  function renderSettingsTab() {
    const tab = state.activeSettingsTab;
    document.querySelectorAll(".settings-tabs button").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });

    if (tab === "playback") {
      el.settingsBody.innerHTML = `
        <div class="setting-box">
          <div class="setting-row">
            <div>
              <div class="setting-title">⚡ 무광고 직접 스트림 우선</div>
              <div class="setting-sub">가능한 영상은 순수 HTML5 스트림으로 재생</div>
            </div>
            <button id="st-native" class="pill-btn ${state.settings.preferNativeStream ? "active" : ""}">${state.settings.preferNativeStream ? "ON" : "OFF"}</button>
          </div>
        </div>
        <div class="setting-box">
          <div class="setting-row">
            <div>
              <div class="setting-title">🎧 오디오 전용 모드</div>
              <div class="setting-sub">영상 없이 소리만 스트리밍해 데이터와 배터리 절약</div>
            </div>
            <button id="st-audio" class="pill-btn ${state.settings.audioOnly ? "active" : ""}">${state.settings.audioOnly ? "ON" : "OFF"}</button>
          </div>
        </div>
        <div class="setting-box">
          <div class="setting-row">
            <div>
              <div class="setting-title">미니 플레이어 유지</div>
              <div class="setting-sub">피드로 돌아가도 하단 미니 플레이어로 재생 유지</div>
            </div>
            <button id="st-bg" class="pill-btn ${state.settings.backgroundPlay ? "active" : ""}">${state.settings.backgroundPlay ? "ON" : "OFF"}</button>
          </div>
        </div>
        <div class="setting-box">
          <div class="setting-title">글자 크기</div>
          <div class="chip-group" id="st-font-group"></div>
        </div>
        <div class="setting-box">
          <div class="setting-title">기본 재생 속도</div>
          <div class="chip-group" id="st-rate-group"></div>
        </div>
      `;
      document.getElementById("st-native").onclick = () => {
        state.settings.preferNativeStream = !state.settings.preferNativeStream;
        state.useNativeStream = state.settings.preferNativeStream;
        saveSettings();
        renderSettingsTab();
      };
      document.getElementById("st-audio").onclick = () => {
        state.settings.audioOnly = !state.settings.audioOnly;
        state.audioOnly = state.settings.audioOnly;
        saveSettings();
        renderSettingsTab();
      };
      document.getElementById("st-bg").onclick = () => {
        state.settings.backgroundPlay = !state.settings.backgroundPlay;
        saveSettings();
        renderSettingsTab();
      };
      const fg = document.getElementById("st-font-group");
      [["NORMAL", "보통"], ["LARGE", "크게"], ["XLARGE", "아주 크게"]].forEach(([val, lbl]) => {
        const b = document.createElement("button");
        b.className = `chip-btn ${state.settings.fontScale === val ? "active" : ""}`;
        b.textContent = lbl;
        b.onclick = () => { state.settings.fontScale = val; saveSettings(); renderSettingsTab(); };
        fg.appendChild(b);
      });
      const rg = document.getElementById("st-rate-group");
      [1.0, 1.25, 1.5, 2.0].forEach((r) => {
        const b = document.createElement("button");
        b.className = `chip-btn ${Number(state.settings.defaultRate) === r ? "active" : ""}`;
        b.textContent = `${r}x`;
        b.onclick = () => { state.settings.defaultRate = r; state.playbackRate = r; saveSettings(); renderSettingsTab(); };
        rg.appendChild(b);
      });
    } else if (tab === "topics") {
      el.settingsBody.innerHTML = `
        <div class="setting-box">
          <div class="setting-title">시작 시 기본 주제</div>
          <div class="chip-group" id="st-default-topic"></div>
        </div>
        <div class="topic-grid" id="st-topic-cards"></div>
      `;
      const dtg = document.getElementById("st-default-topic");
      TOPICS.slice(0, 5).forEach((t) => {
        const b = document.createElement("button");
        b.className = `chip-btn ${state.settings.defaultTopic === t.id ? "active" : ""}`;
        b.textContent = t.label;
        b.onclick = () => { state.settings.defaultTopic = t.id; saveSettings(); renderSettingsTab(); };
        dtg.appendChild(b);
      });
      const grid = document.getElementById("st-topic-cards");
      TOPICS.forEach((t) => {
        const c = document.createElement("div");
        c.className = "setting-box";
        c.style.cursor = "pointer";
        c.innerHTML = `
          <div class="setting-row">
            <span class="setting-title ${state.activeTopic === t.id ? "accent-text" : ""}">${t.label}</span>
            <span class="setting-sub">${t.code}</span>
          </div>
          <div class="setting-sub">${t.desc}</div>
        `;
        c.onclick = () => { el.settingsModal.classList.add("hidden"); loadTopicFeed(t.id); };
        grid.appendChild(c);
      });
    } else if (tab === "controls") {
      el.settingsBody.innerHTML = `
        <div class="setting-box">
          <div class="setting-title">포인트 컬러 테마</div>
          <div class="chip-group" id="st-accent-group"></div>
        </div>
        <div class="setting-box">
          <div class="setting-title accent-text">키보드 단축키</div>
          <div class="keycap-row"><span class="keycap">/ 또는 Cmd+K</span><span class="setting-sub">검색창 바로 포커스</span></div>
          <div class="keycap-row"><span class="keycap">Esc</span><span class="setting-sub">모달 닫기 · 피드로 돌아가기</span></div>
          <div class="keycap-row"><span class="keycap">링크 붙여넣기</span><span class="setting-sub">유튜브 URL 입력 시 즉시 재생</span></div>
        </div>
      `;
      const ag = document.getElementById("st-accent-group");
      [["SIGNAL_ORANGE", "시그널 오렌지"], ["INDIGO", "인디고"]].forEach(([val, lbl]) => {
        const b = document.createElement("button");
        b.className = `chip-btn ${state.settings.accent === val ? "active" : ""}`;
        b.textContent = lbl;
        b.onclick = () => { state.settings.accent = val; saveSettings(); renderSettingsTab(); };
        ag.appendChild(b);
      });
    } else {
      const sleepTxt = state.sleepRemainingSec
        ? `남은 시간 ${Math.floor(state.sleepRemainingSec / 60)}분 ${state.sleepRemainingSec % 60}초`
        : "지정한 시간 뒤 재생을 자동으로 정지합니다";
      el.settingsBody.innerHTML = `
        <div class="setting-box">
          <div class="setting-title">🌙 취침 타이머</div>
          <div class="setting-sub">${sleepTxt}</div>
          <div class="chip-group" id="st-sleep-group"></div>
        </div>
        <div class="setting-box">
          <div class="setting-row">
            <div class="setting-title">⭐ 내 보관함</div>
            <div class="chip-group">
              <button id="st-open-fav" class="chip-btn">⭐ 즐겨찾기</button>
              <button id="st-open-hist" class="chip-btn">🕒 기록</button>
              <button id="st-clear-hist" class="chip-btn">기록 비우기</button>
            </div>
          </div>
        </div>
        <div class="setting-box">
          <div class="setting-title">커스텀 Piped API 주소 (선택)</div>
          <div class="setting-sub">비워두면 기본 공개 서버를 자동 사용합니다</div>
          <div class="setting-row">
            <input id="st-piped-url" class="flat-input" placeholder="https://api.piped.private.coffee" value="${state.settings.customPipedApi || ""}" />
            <button id="st-piped-save" class="accent-btn">저장</button>
          </div>
        </div>
      `;
      const sg = document.getElementById("st-sleep-group");
      [[null, "해제"], [15, "15분"], [30, "30분"], [60, "60분"]].forEach(([mins, lbl]) => {
        const b = document.createElement("button");
        b.className = "chip-btn";
        b.textContent = lbl;
        b.onclick = () => { setSleepTimer(mins); el.settingsModal.classList.add("hidden"); };
        sg.appendChild(b);
      });
      document.getElementById("st-open-fav").onclick = () => { el.settingsModal.classList.add("hidden"); openLibraryMode("FAVORITES"); };
      document.getElementById("st-open-hist").onclick = () => { el.settingsModal.classList.add("hidden"); openLibraryMode("HISTORY"); };
      document.getElementById("st-clear-hist").onclick = () => {
        state.history = [];
        saveJson(STORAGE_KEYS.HISTORY, []);
        showOsd("🕒 시청 기록 삭제 완료");
      };
      document.getElementById("st-piped-save").onclick = () => {
        state.settings.customPipedApi = document.getElementById("st-piped-url").value.trim();
        saveSettings();
        showOsd("API 주소 저장 완료");
      };
    }
  }

  // =========================================================================
  // 이벤트 연결
  // =========================================================================

  el.btnSidebarToggle.addEventListener("click", () => {
    document.body.classList.toggle("sidebar-collapsed");
  });

  el.ytSidebar.querySelectorAll(".sidebar-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const side = btn.dataset.side;
      if (side === "FAVORITES") openLibraryMode("FAVORITES");
      else if (side === "HISTORY") openLibraryMode("HISTORY");
      else loadTopicFeed(side);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  el.brandHome.addEventListener("click", () => {
    loadTopicFeed("TRENDING");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  el.btnRefresh.addEventListener("click", refreshCurrentFeed);
  el.btnContextBack.addEventListener("click", () => loadTopicFeed("TRENDING"));
  el.btnLoadMore.addEventListener("click", loadMoreFeed);

  // 상시 검색창 + 연관 검색어
  el.searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    searchVideos(el.searchInput.value);
  });
  el.searchInput.addEventListener("input", () => {
    const val = el.searchInput.value;
    el.btnSearchClear.classList.toggle("hidden", !val);
    clearTimeout(state.suggestTimer);
    if (!val.trim() || extractVideoId(val)) {
      hideSuggestions();
      return;
    }
    state.suggestTimer = setTimeout(async () => {
      const list = await apiFetchSuggestions(val);
      if (document.activeElement === el.searchInput && el.searchInput.value === val) {
        renderSuggestions(list);
      }
    }, 220);
  });
  el.searchInput.addEventListener("blur", () => setTimeout(hideSuggestions, 150));
  el.btnSearchClear.addEventListener("click", () => {
    el.searchInput.value = "";
    el.btnSearchClear.classList.add("hidden");
    hideSuggestions();
    el.searchInput.focus();
  });

  // 설정 모달
  el.btnSettings.addEventListener("click", () => {
    el.settingsModal.classList.remove("hidden");
    renderSettingsTab();
  });
  el.btnSettingsClose.addEventListener("click", () => el.settingsModal.classList.add("hidden"));
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) el.settingsModal.classList.add("hidden");
  });
  document.querySelectorAll(".settings-tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeSettingsTab = btn.dataset.tab;
      renderSettingsTab();
    });
  });

  // 시청 화면 액션
  el.btnMinimize.addEventListener("click", minimizeVideo);
  el.btnMiniRestore.addEventListener("click", restoreVideo);
  el.btnMiniClose.addEventListener("click", closeVideo);

  el.watchChannelBlock.addEventListener("click", () => {
    const ch = el.watchChannel.textContent.trim();
    if (ch && ch !== "YouTube") {
      el.searchInput.value = ch;
      searchVideos(ch);
    }
  });

  el.btnCopyLink.addEventListener("click", async () => {
    if (!state.selectedVideo) return;
    const shareUrl = `${location.origin}${location.pathname}?v=${state.selectedVideo.videoId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showOsd("🔗 BlockTube 공유 링크 복사 완료");
    } catch {
      showOsd(shareUrl);
    }
  });

  el.btnToggleFav.addEventListener("click", () => {
    if (!state.selectedVideo) return;
    const vid = state.selectedVideo;
    if (isFavorite(vid.videoId)) {
      state.favorites = state.favorites.filter((v) => v.videoId !== vid.videoId);
      showOsd("즐겨찾기 해제");
    } else {
      const clean = { ...vid };
      delete clean._detail;
      state.favorites = [clean, ...state.favorites].slice(0, 100);
      showOsd("⭐ 즐겨찾기 추가");
    }
    saveJson(STORAGE_KEYS.FAVORITES, state.favorites);
    updateFavButton();
  });

  el.watchDescBox.addEventListener("click", () => {
    const collapsed = el.watchDesc.classList.toggle("collapsed");
    el.btnToggleDesc.textContent = collapsed ? "...더보기" : "간략히";
  });

  el.btnModeToggle.addEventListener("click", () => {
    state.useNativeStream = !state.useNativeStream;
    state.audioOnly = false;
    updatePlayerToolbarUI();
    if (!state.selectedVideo) return;
    if (state.useNativeStream) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (ok) showOsd("🛡 무광고 직접 스트림 재생");
      else {
        activateEmbedPlayer(state.selectedVideo.videoId);
        showOsd("정적 웹은 브라우저 보안상 기본 플레이어로 재생됩니다 (완전 무광고: ./run_web.sh 또는 Mac 앱)");
      }
    } else {
      activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 YouTube 임베드 모드");
    }
  });

  el.btnAudioOnly.addEventListener("click", () => {
    state.audioOnly = !state.audioOnly;
    updatePlayerToolbarUI();
    if (!state.selectedVideo) return;
    if (state.audioOnly) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (ok) showOsd("🎧 오디오 전용 무광고 모드");
      else {
        state.audioOnly = false;
        updatePlayerToolbarUI();
        showOsd("오디오 전용 스트림은 ./run_web.sh 또는 Mac 앱에서 지원됩니다");
      }
    } else if (state.useNativeStream) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (!ok) activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 영상 모드 복귀");
    } else {
      activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 영상 모드 복귀");
    }
  });

  el.btnRepeat.addEventListener("click", () => {
    state.repeatOne = !state.repeatOne;
    el.nativeVideo.loop = state.repeatOne;
    el.nativeAudio.loop = state.repeatOne;
    updatePlayerToolbarUI();
    showOsd(state.repeatOne ? "🔁 1곡/영상 반복 ON" : "반복 재생 OFF");
  });

  el.btnSpeed.addEventListener("click", () => {
    const rates = [1.0, 1.25, 1.5, 2.0];
    const idx = rates.indexOf(state.playbackRate);
    state.playbackRate = rates[(idx + 1) % rates.length];
    el.nativeVideo.playbackRate = state.playbackRate;
    el.nativeAudio.playbackRate = state.playbackRate;
    updatePlayerToolbarUI();
    showOsd(`재생 속도 ${state.playbackRate}x`);
  });

  el.btnMoreRelated.addEventListener("click", async () => {
    if (!state.selectedVideo || el.btnMoreRelated.disabled) return;
    state.relatedMoreStep += 1;
    el.btnMoreRelated.textContent = "불러오는 중...";
    el.btnMoreRelated.disabled = true;
    const suffix = FEED_SUFFIXES[(state.relatedMoreStep - 1) % FEED_SUFFIXES.length];
    const more = await apiFetchSearch(`${state.selectedVideo.title.slice(0, 24)} ${suffix}`);
    el.btnMoreRelated.textContent = "관련 영상 더 보기";
    el.btnMoreRelated.disabled = false;
    const seen = new Set([state.selectedVideo.videoId, ...state.relatedVideos.map((v) => v.videoId)]);
    const added = more.filter((v) => !seen.has(v.videoId));
    if (added.length) {
      state.relatedVideos.push(...added);
      renderRelatedList(added, true);
    }
  });

  el.nativeVideo.addEventListener("ended", playNextAuto);
  el.nativeAudio.addEventListener("ended", playNextAuto);

  // 무한 스크롤 (IntersectionObserver + scroll 이중 감지)
  if ("IntersectionObserver" in window) {
    const feedObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          if (!el.feedView.classList.contains("hidden") && state.libraryMode === "NONE" && state.feedVideos.length) {
            loadMoreFeed();
          }
        }
      },
      { rootMargin: "650px 0px" }
    );
    feedObserver.observe(el.btnLoadMore);

    const relObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          if (!el.watchView.classList.contains("hidden") && state.selectedVideo && !el.btnMoreRelated.disabled) {
            el.btnMoreRelated.click();
          }
        }
      },
      { rootMargin: "400px 0px" }
    );
    relObserver.observe(el.btnMoreRelated);
  }

  window.addEventListener(
    "scroll",
    () => {
      if (el.feedView.classList.contains("hidden")) return;
      if (state.libraryMode !== "NONE" || state.isLoadingMore || !state.feedVideos.length) return;
      const scrollBottom = window.innerHeight + window.scrollY;
      if (document.documentElement.scrollHeight - scrollBottom < 650) loadMoreFeed();
    },
    { passive: true }
  );

  // 모바일 하단 2D 5탭 바 (흔들림 방지를 위해 smooth 스크롤 제거 및 즉시 이동)
  el.mobNavHome?.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("TRENDING"); });
  el.mobNavMusic?.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("MUSIC"); });
  el.mobNavSearch?.addEventListener("click", () => {
    window.scrollTo(0, 0);
    el.searchInput.focus({ preventScroll: true });
    el.searchInput.select();
  });
  el.mobNavFav?.addEventListener("click", () => { window.scrollTo(0, 0); openLibraryMode("FAVORITES"); });
  el.mobNavHist?.addEventListener("click", () => { window.scrollTo(0, 0); openLibraryMode("HISTORY"); });

  // 전역 단축키 (YouTube 동일: / 또는 Cmd+K로 검색창 포커스)
  window.addEventListener("keydown", (e) => {
    const typing = document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA";
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (!typing && e.key === "/")) {
      e.preventDefault();
      el.searchInput.focus();
      el.searchInput.select();
      return;
    }
    if (e.key === "Escape") {
      hideSuggestions();
      if (!el.settingsModal.classList.contains("hidden")) el.settingsModal.classList.add("hidden");
      else if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    }
  });

  // 초기 실행 (?v=VIDEO_ID 지원)
  const params = new URLSearchParams(window.location.search);
  const initialVid = extractVideoId(params.get("v") || "");

  applyTheme();
  buildTopicNav();
  loadTopicFeed(state.activeTopic);
  if (initialVid) {
    openVideo({
      videoId: initialVid,
      title: `YouTube 영상 (${initialVid})`,
      channelName: "YouTube",
      channelAvatarUrl: "",
      viewCountText: "",
      publishedTimeText: "",
      durationText: "",
      thumbnailUrl: `https://i.ytimg.com/vi/${initialVid}/hqdefault.jpg`,
    });
  }
})();
