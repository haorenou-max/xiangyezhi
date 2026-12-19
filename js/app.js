/* 乡野志 · 应用层：路由 / 渲染 / 收藏 / 搜索 / 主题
   设计系统「山野纸报」：T2 杂志画报编辑流 + G4 极端字号 + G5 破边出血 + G3 纸感叠卡 */
(function () {
  const D = window.YX_DATA;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- 本地存储 ---------------- */
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("yx_" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("yx_" + k, JSON.stringify(v)); } catch (e) {} }
  };
  let stars = LS.get("stars", {});
  let readSet = LS.get("read", {});
  let copyStars = LS.get("copyStars", {});
  let imgStars = LS.get("imgStars", {});
  let matTab = "copy";
  let theme = LS.get("theme", "auto");

  /* ---------------- 图标库（24×24 · 1.85 线宽 · 双色线性：外轮廓 currentColor + 内细节 .ia 强调色） ---------------- */
  const I = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><g class="ia"><path d="M9.5 20v-5.5h5V20"/></g>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><g class="ia"><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></g>',
    fire: '<path d="M12 22c4 0 7-2.7 7-7 0-3.6-2.4-6.2-4-8-.5 2-1.6 3.4-3 4 .3-3-1-6-4-8 0 4-4 6.5-4 11 0 4.3 3 8 8 8z"/><g class="ia"><path d="M12 18.5c1.5 0 2.6-1 2.6-2.6 0-1.4-1-2.4-2.6-3.6-1.6 1.2-2.6 2.2-2.6 3.6 0 1.6 1.1 2.6 2.6 2.6z"/></g>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><g class="ia"><path d="M8 14h3v3H8z"/></g>',
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/><g class="ia"><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/></g>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><g class="ia"><path d="M4 5.5v16"/><path d="M8 8h8M8 12h6"/></g>',
    star: '<path d="m12 3 2.7 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17.3 6.5 20.2l1.1-6.2L3 9.6l6.3-.9z"/>',
    img: '<rect x="3" y="4" width="18" height="16" rx="2"/><g class="ia"><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/></g>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><g class="ia"><path d="M5 15V5a2 2 0 0 1 2-2h10"/></g>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    ext: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><g class="ia"><path d="M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></g>',
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><g class="ia"><path d="M12 7v5l3 2"/></g>',
    pin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><g class="ia"><circle cx="12" cy="10" r="2.5"/></g>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><g class="ia"><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/></g>',
    case: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"/><g class="ia"><path d="M3 12.5h18"/><path d="M10 12.5v2h4v-2"/></g>',
    pano: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="4"/>',
  };
  const svg = (name, size) => `<svg class="ico-svg" width="${size || 20}" height="${size || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ""}</svg>`;

  /* ---------------- 路由 ---------------- */
  const NAV = [
    { group: "内容", items: [
      { href: "#/", key: "pick", label: "精选", ico: "home" },
      { href: "#/all", key: "all", label: "全部动态", ico: "list" },
      { href: "#/hot", key: "hot", label: "热点榜", ico: "fire" },
      { href: "#/cases", key: "cases", label: "案例库", ico: "case" },
      { href: "#/daily", key: "daily", label: "灵感历", ico: "cal" },
      { href: "#/topics", key: "topics", label: "选题地图", ico: "grid" },
      { href: "#/materials", key: "materials", label: "素材库", ico: "book" },
      { href: "#/starred", key: "starred", label: "我的收藏", ico: "star" },
    ]},
  ];
  const TABS = [
    { href: "#/", key: "pick", label: "精选", ico: "home" },
    { href: "#/hot", key: "hot", label: "热点", ico: "fire" },
    { href: "#/cases", key: "cases", label: "案例", ico: "case" },
    { href: "#/daily", key: "daily", label: "灵感历", ico: "cal" },
    { href: "#/topics", key: "topics", label: "选题", ico: "grid" },
    { href: "#/materials", key: "materials", label: "素材库", ico: "book" },
  ];

  function parseHash() {
    const h = (location.hash || "#/").replace(/^#/, "");
    const [path, qs] = h.split("?");
    const q = {};
    (qs || "").split("&").forEach((p) => { if (!p) return; const [k, v] = p.split("="); q[k] = decodeURIComponent(v || ""); });
    return { path: path || "/", q };
  }

  let state = { path: "/", q: {}, cat: "all", allCat: "all", matCat: "all", calId: null, caseType: "all", caseInd: "all", caseId: null };
  let caseStars = LS.get("caseStars", {});
  let caseDone = LS.get("caseDone", {});

  function route() {
    const { path, q } = parseHash();
    const parts = path.split("/").filter(Boolean);
    const seg = parts[0] || "pick";
    state.path = seg; state.q = q;
    if (seg === "topics" && parts[1]) state.topicId = parts[1];
    else state.topicId = null;
    if (seg === "item" && parts[1]) state.itemId = parts[1];
    else state.itemId = null;
    if (seg === "cases" && parts[1]) state.caseId = parts[1];
    else state.caseId = null;
    if (seg === "search") state.searchQ = q.q || "";
    render();
    window.scrollTo(0, 0);
  }

  /* ---------------- 公共片段 ---------------- */
  function starBtn(type, id, size) {
    const map = { item: stars, copy: copyStars, img: imgStars };
    const on = !!map[type][id];
    return `<button type="button" class="iconbtn sm star ${on ? "is-on" : ""}" data-action="star" data-type="${type}" data-id="${id}" aria-label="${on ? "取消收藏" : "收藏"}" title="${on ? "取消收藏" : "收藏"}">${svg("star", size || 17)}</button>`;
  }

  function scoreHtml(score) {
    const cls = score >= 85 ? "hi" : score >= 78 ? "mid" : "";
    return `<span class="score ${cls}" title="经营实用分 ${score}/100"><span class="lb">实用分</span><span class="sep"></span><b>${score}</b></span>`;
  }

  function spark(arr, w, h) {
    const W = w || 36, H = h || 14, min = Math.min(...arr), max = Math.max(...arr);
    const pts = arr.map((v, i) => `${(i / (arr.length - 1) * W).toFixed(1)},${(H - 2 - (v - min) / (max - min || 1) * (H - 4)).toFixed(1)}`).join(" ");
    return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function trendHtml(delta) {
    if (delta < 0) return `<span class="trend down">↓ ${Math.abs(delta)}%</span>`;
    if (delta > 0) return `<span class="trend up">↑ ${delta}%</span>`;
    return `<span class="trend flat">持平</span>`;
  }

  const WD = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const CAT_COVER = { minsu: "minsu_laowu", canyin: "canyin_tucai", nongte: "nongte_shaqiu", shouzuo: "shouzuo_lanyin", wenhua: "wenhua_xiangchou" };
  const L = window.YX_LIVE;
  /* 以真实时钟判定「今天」：不再写死 12-18 */
  function isToday(mmdd) {
    const t = L ? L.today() : { m: new Date().getMonth() + 1, d: new Date().getDate() };
    return String(mmdd) === `${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
  }
  function wdOf(mmdd) {
    if (L) return L.weekday(mmdd);
    const [m, dd] = String(mmdd).split("-").map(Number);
    return WD[new Date(2026, m - 1, dd).getDay()];
  }
  function dateLabel(d) {
    if (L) return L.dateLabel(d);
    const [m, dd] = d.split("-").map(Number);
    return `${m}月${dd}日`;
  }
  function todayText() {
    const t = L ? L.today() : { m: new Date().getMonth() + 1, d: new Date().getDate(), wd: new Date().getDay() };
    return `${t.m}月${t.d}日 ${WD[t.wd]}`;
  }
  function updatedText() {
    if (L && L.state && L.state.updatedAt) {
      const p = L.state.updatedAt.split(" ");
      return (p[0] || "").slice(5) + " " + (p[1] || "").slice(0, 5);
    }
    return "";
  }

  /* 核验 / 信源徽章：只有真实归档条目（_live）才显示 */
  function verifyBadge(it) {
    if (!it || !it._live) return "";
    const v = (L && L.VERIFY) || {};
    const info = v[it._verify];
    if (!info) return "";
    return `<span class="vbadge ${info.cls}" title="${esc(info.tip)}">${esc(info.t)}</span>`;
  }
  function tierBadge(it) {
    if (!it || !it._live) return "";
    const t = (L && L.TIER) || {};
    const info = t[it._tier];
    if (!info) return "";
    return `<span class="tierbadge ${info.cls}" title="${esc(info.tip)}">${esc(info.t)}信源</span>`;
  }
  function groupByDate(items) {
    const groups = [];
    const map = {};
    items.forEach((it) => {
      if (!map[it.date]) { map[it.date] = { date: it.date, items: [] }; groups.push(map[it.date]); }
      map[it.date].items.push(it);
    });
    return groups;
  }
  function pgHead(kicker, title, lead, count) {
    return `<header class="pg-head">
      <span class="pg-kicker"><span class="bar"></span>${kicker}</span>
      <h1 class="pg-title">${title}${count != null ? `<span class="pg-count">${count}</span>` : ""}</h1>
      ${lead ? `<p class="pg-lead">${lead}</p>` : ""}
    </header>`;
  }
  function dayHeadHtml(g, opts) {
    const dnum = String(g.date).split("-")[1] || "";
    const collapse = opts && opts.collapse;
    const extra = opts && opts.extra ? opts.extra : "";
    return `<div class="dayhead">
      <div class="dmain ${collapse ? "daycollapse" : ""}" ${collapse ? 'data-action="toggle-day" role="button" tabindex="0" aria-label="展开或收起当天内容"' : ""}>
        ${collapse ? `<span class="chev">${svg("chev", 16)}</span>` : ""}
        <span class="dnum">${dnum}</span>
        <span class="dmeta">
          <span class="ddate">${isToday(g.date) ? "今天 · " : ""}${dateLabel(g.date)}</span>
          <span class="dtag">${wdOf(g.date)}</span>
        </span>
      </div>
      ${extra}
    </div>`;
  }

  /* ---------------- 精选页 ---------------- */
  function feedCard(it) {
    const isRead = !!readSet[it.id];
    return `<li class="slot">
      <time>${esc(it.time)}</time>
      <span class="tl" aria-hidden="true"></span>
      <article class="item ${isRead ? "is-read" : ""}" data-item-id="${it.id}">
        <header class="item-head">
          <span class="item-src">${esc(it.src)}</span>
          <span class="m-time">· ${esc(it.time)}</span>
          ${verifyBadge(it)}${tierBadge(it)}
          ${it.pick ? '<span class="badge pick"><span class="d"></span>精选</span>' : ""}
          <span class="right">
            ${scoreHtml(it.score)}
            ${starBtn("item", it.id, 17)}
          </span>
        </header>
        <h3><a href="#/item/${it.id}">${esc(it.title)}</a></h3>
        <p class="item-sum">${esc(it.sum)}</p>
        <div class="item-why">推荐理由：${esc(it.why)}</div>
        <div class="tagrow">${it.tags.map((t) => `<a class="tag" href="#/search?q=${encodeURIComponent(t)}"># ${esc(t)}</a>`).join("")}</div>
        <div class="item-actions">
          <button type="button" data-action="open" data-id="${it.id}">阅读全文</button>
          <button type="button" data-action="copy-sum" data-id="${it.id}">复制摘要</button>
          <button type="button" data-action="read" data-id="${it.id}">${isRead ? "标为未读" : "标为已读"}</button>
        </div>
      </article>
    </li>`;
  }

  function hotCard() {
    const rows = D.HOT.slice(0, 5).map((h, i) => {
      const it = D.itemMap[h.id];
      return `<li><a class="hot-row" href="#/item/${it.id}">
        <span class="hot-rank ${i === 0 ? "r1" : i === 1 ? "r2" : i === 2 ? "r3" : "rr"}">${i + 1}</span>
        <span class="t">${esc(it.title)}</span>
        <span class="meta"><span class="heat"><span>热度 </span><b>${h.heat}</b></span>${spark(h.trend)}</span>
      </a></li>`;
    }).join("");
    return `<section class="hotcard" aria-label="当前热点">
      <div class="hot-head">
        <h2 class="hot-title"><span class="live-dot"></span>当前热点</h2>
        <a class="hot-more" href="#/hot">完整榜单 ${svg("arrow", 14)}</a>
      </div>
      <ol class="hot-list">${rows}</ol>
    </section>`;
  }

  function renderHome() {
    const pick = D.ITEMS.filter((it) => it.pick);
    const groups = groupByDate(pick);
    const todayN = pick.filter((it) => isToday(it.date)).length || pick.length;
    const up = updatedText();
    const mast = `<section class="mast" aria-label="今日精选">
      <div class="topline" style="grid-column:1/-1;padding-top:0">
        <span class="mast-meta">${todayText()} <span class="mast-dot"></span> ${up ? `最近更新 <b>${esc(up)}</b>` : "示例数据"}</span>
        <div class="searchbox">
          <span class="si">${svg("search", 16)}</span>
          <input type="search" id="topSearch" placeholder="搜索标题和摘要" aria-label="搜索"/>
          <kbd>/</kbd>
        </div>
      </div>
      <span class="mast-glow" aria-hidden="true"></span>
      <div class="mast-copy">
        <h1 class="mast-title"><span>给乡村小店的</span><mark>经营参考</mark></h1>
        <p class="mast-sub">每天从全网挑出值得看的乡村文旅动态、同行案例、节气方案和能直接用的素材，写给民宿、餐饮、农特产品和手作体验的主理人。</p>
        <div class="mast-stats">
          <a class="stat" href="#/all"><b>${todayN}</b><span>今日精选</span></a>
          <a class="stat" href="#/cases"><b>${D.CASES.length}</b><span>店铺案例</span></a>
          <a class="stat" href="#/daily"><b>${D.CALENDAR.length}</b><span>节气方案</span></a>
          <a class="stat" href="#/materials"><b>${D.IMAGES.length}</b><span>配图素材</span></a>
        </div>
      </div>
      <div class="mast-collage" aria-hidden="true">
        <figure class="mast-ph p1"><img src="assets/web/minsu_laowu.webp" alt=""/></figure>
        <figure class="mast-ph p2"><img src="assets/web/xiangye_daocao.webp" alt=""/></figure>
        <figure class="mast-ph p3"><img src="assets/web/shouzuo_lanyin.webp" alt=""/></figure>
        <span class="mast-stamp">乡野志</span>
      </div>
    </section>`;
    const feed = `<div id="feed">
      ${groups.map((g) => `
        <section class="daygroup" data-day="${g.date}">
          ${dayHeadHtml(g, { collapse: true, extra: `<div class="day-tools"><span class="dcount">${g.items.length} 条</span><button type="button" class="pillbtn" data-action="only-unread" aria-pressed="false"><span class="ring"></span>只看未读</button></div>` })}
          <div class="feedwrap"><ol class="feed">${g.items.map(feedCard).join("")}</ol></div>
        </section>`).join("")}
      ${pick.length === 0 ? `<div class="empty"><b>今天的精选还在路上</b>去「全部动态」看看其他内容。</div>` : ""}
    </div>`;
    return mast + hotCard() + feed;
  }

  /* ---------------- 全部动态 ---------------- */
  function renderAll() {
    const catTabs = [{ key: "all", name: "全部" }].concat(D.CATS.map((c) => ({ key: c.key, name: c.name }))).concat([{ key: "pick", name: "仅精选" }]);
    const items = D.ITEMS.filter((it) => state.allCat === "all" ? true : state.allCat === "pick" ? it.pick : it.cat === state.allCat);
    const groups = groupByDate(items);
    const rows = groups.map((g) => `
      <div class="daygroup">
        ${dayHeadHtml(g, { extra: `<div class="day-tools"><span class="dcount">${g.items.length} 条</span></div>` })}
        <div class="sheet list-plain">
          ${g.items.map((it) => {
            const cat = D.CATS.find((c) => c.key === it.cat);
            return `<div class="list-item">
              <div class="row1">
                <span class="m-time mono">${it.time}</span>
                <span class="src">${esc(it.src)}</span>
                <span>· ${esc(cat ? cat.name : "")}</span>
                ${verifyBadge(it)}
                ${it.pick ? '<span class="badge pick"><span class="d"></span>精选</span>' : ""}
                <span class="right">${scoreHtml(it.score)}${starBtn("item", it.id, 15)}</span>
              </div>
              <h3><a href="#/item/${it.id}">${esc(it.title)}</a></h3>
              <p>${esc(it.sum)}</p>
              <div class="tags">${it.tags.map((t) => `<a class="tag" href="#/search?q=${encodeURIComponent(t)}"># ${esc(t)}</a>`).join("")}</div>
            </div>`;
          }).join("")}
        </div>
      </div>`).join("");
    return `
      ${pgHead("全部动态", "一线在发生", "乡村文旅的经营动态与案例，按业态和标签筛选，找到你能直接用上的那一条。", items.length)}
      <div class="segbar">
        <div class="seg">${catTabs.map((t) => `<a href="javascript:void(0)" data-action="all-cat" data-cat="${t.key}" class="${state.allCat === t.key ? "is-on" : ""}">${t.name}</a>`).join("")}</div>
        <div class="searchbox">
          <span class="si">${svg("search", 16)}</span>
          <input type="search" id="topSearch" placeholder="搜索标题和摘要" aria-label="搜索"/>
          <kbd>/</kbd>
        </div>
      </div>
      ${items.length ? rows : `<div class="empty"><b>这个分类暂时没有内容</b>换个筛选条件试试。</div>`}`;
  }

  /* ---------------- 热点榜 ---------------- */
  function hotUpdatedText() {
    if (L && L.state && L.state.updatedAt) {
      const p = L.state.updatedAt.split(" ");
      return p[0].slice(5).replace("-", "月") + "日 " + (p[1] || "").slice(0, 5) + " 更新";
    }
    const n = new Date();
    return `${n.getMonth() + 1}月${n.getDate()}日 ${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")} 更新`;
  }
  function renderHot() {
    const list = D.HOT.map((h) => Object.assign({}, h, D.itemMap[h.id]));
    const top = list[0], side = list.slice(1, 3), rest = list.slice(3);
    return `
      ${pgHead("实时热度", "乡村经营热点榜", `过去 48 小时，乡村文旅主理人讨论最多的 ${list.length} 件事 · 按讨论热度排序 · ${hotUpdatedText()}`)}
      <div class="hot-hero">
        <article class="hot-top">
          <div>
            <div class="no"><span>NO.</span>01</div>
            <h3><a href="#/item/${top.id}">${esc(top.title)}</a></h3>
            <p class="sum">${esc(top.sum)}</p>
            <div class="foot">
              <a class="tag" href="#/item/${top.id}">${esc(top.src)}</a>
              ${trendHtml(top.delta)}
            </div>
          </div>
          <div class="thumb"><img src="assets/web/${CAT_COVER[top.cat] || "xiangye_cunlu"}.webp" alt="${esc(top.title)}"/></div>
          <div class="foot" style="grid-column:1/-1;margin-top:0">
            <span>${esc(top.sub)}</span>
            ${spark(top.trend, 76, 20)}
            <span class="scorebig"><span class="v">${top.heat}</span><span class="l">热度指数</span></span>
          </div>
        </article>
        <div class="hot-side">
          ${side.map((h, i) => `<article class="mini">
            <div class="no">NO. 0${i + 2}</div>
            <h4><a href="#/item/${h.id}">${esc(h.title)}</a></h4>
            <p>${esc(h.sum)}</p>
            <div class="b"><span>${esc(h.sub)}</span>${spark(h.trend, 46, 16)}<span class="v">${h.heat}</span></div>
          </article>`).join("")}
        </div>
      </div>
      <div class="hot-rest">
        <div class="hot-rest-head"><h2>继续看第 4—${list.length} 位</h2><span>24 小时走势 · 热度指数</span></div>
        <div class="sheet" style="padding:4px 12px">
          ${rest.map((h, i) => `<a class="hot-row2" href="#/item/${h.id}">
            <span class="rn">${String(i + 4).padStart(2, "0")}</span>
            <div><h4>${esc(h.title)}</h4><p>${esc(h.sum)}</p></div>
            <div class="r">${spark(h.trend, 46, 16)}<span class="v">${h.heat}</span><span class="sub">${trendHtml(h.delta)}</span></div>
          </a>`).join("")}
        </div>
      </div>`;
  }

  /* ---------------- 灵感历 ---------------- */
  /* 节点倒计时按真实时钟重算；已过的节点标为「已过」，不再显示负数或写死的天数 */
  function calDays(mmdd) {
    if (L) return L.daysBetween(mmdd);
    return 0;
  }
  function calCountdown(mmdd) {
    const d = calDays(mmdd);
    if (d > 0) return `还有 ${d} 天`;
    if (d === 0) return "就是今天";
    return `已过 ${Math.abs(d)} 天`;
  }
  function calWeekday(mmdd) {
    if (L) return L.weekday(mmdd);
    return "";
  }
  function dialHtml(mmdd) {
    const d = calDays(mmdd);
    const R = 50, C = 2 * Math.PI * R;
    let num, lab, ratio;
    if (d > 0) { num = d; lab = "天后"; ratio = 1 - Math.min(d, 120) / 120; }
    else if (d === 0) { num = 0; lab = "就是今天"; ratio = 1; }
    else { num = Math.abs(d); lab = "天前"; ratio = 1; }
    const off = C * (1 - Math.max(0.02, ratio));
    return `<div class="dial" role="img" aria-label="${calCountdown(mmdd)}">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="dial-track" cx="60" cy="60" r="${R}"/>
        <circle class="dial-fill" cx="60" cy="60" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
      </svg>
      <div class="dial-c"><b>${num}</b><span>${lab}</span></div>
    </div>`;
  }
  /* 默认选中「下一个未过」的节点；全过了就选最后一个 */
  function calDefault() {
    const cal = D.CALENDAR;
    if (L && L.state && L.state.ok) {
      const up = cal.filter((c) => L.daysBetween(c.date) >= 0);
      if (up.length) return up[0].id;
      return cal[cal.length - 1].id;
    }
    return cal[0].id;
  }
  function renderDaily() {
    const cal = D.CALENDAR;
    const cur = cal.find((c) => c.id === state.calId) || cal.find((c) => c.id === calDefault()) || cal[0];
    const months = {};
    cal.forEach((c) => { const m = c.date.slice(0, 2); (months[m] = months[m] || []).push(c); });
    const mName = (m) => {
      const y = L && L.state && L.state.ok ? L.resolveDate(m + "-01").getFullYear() : 2026;
      return y + " 年 " + Number(m) + " 月";
    };
    const side = Object.keys(months).map((m) => `<div class="cal-month"><span>${mName(m)}</span><span>${months[m].length} 个</span></div>` +
      months[m].map((c) => { const d = calDays(c.date); return `<a class="cal-day ${c.id === cur.id ? "is-on" : ""} ${d < 0 ? "is-past" : ""}" href="javascript:void(0)" data-action="cal-pick" data-id="${c.id}">
        <span class="dn">${c.date.slice(3)}</span><span class="dt">${esc(c.festival)} · ${esc(c.theme)}</span>${d < 0 ? '<span class="past">已过</span>' : ""}</a>`; }).join("")).join("");
    return `
      ${pgHead("节气营销日历", "灵感历", "把一年里的节气与节点，提前变成店里的活动、套餐和一条朋友圈。每条都带完整执行方案，拿去就能用。", cal.length)}
      <div class="cal-layout">
        <aside class="cal-side">
          <div class="cal-side-h"><span>节气与节点</span><span style="font-size:12px;color:var(--ink-4);font-weight:400">共 ${cal.length} 个</span></div>
          ${side}
        </aside>
        <div class="cal-main">
          <div class="cal-hero">
            <div>
              <div class="issue"><span>${svg("pin", 15)} ${cur.festival}</span><span>${svg("clock", 15)} ${cur.date.replace("-", " 月 ")} 日 · ${calWeekday(cur.date) || cur.wd}</span></div>
              <h2>${esc(cur.theme)}</h2>
              <p class="sub">${esc(cur.sub)}</p>
              <div class="cal-stats">
                <div class="cal-stat"><b>${cur.how.length}</b><span>个执行步骤</span></div>
                <div class="cal-stat"><b>${esc((cur.price.match(/[0-9]+[—\-~][0-9]+|[0-9]+/) || ["可控"])[0])}</b><span>建议定价（元）</span></div>
                <div class="cal-stat"><b>1</b><span>条可直接发的文案</span></div>
              </div>
            </div>
            ${dialHtml(cur.date)}
          </div>
          <div class="cal-body">
            <div class="cal-block">
              <h3>一句话方案</h3>
              <p class="cal-lead">${esc(cur.lead)}</p>
            </div>
            <div class="cal-block">
              <h3>怎么做 · 分步执行</h3>
              <ol class="cal-ol">${cur.how.map((h) => `<li><b>${esc(h[0])}</b>：${esc(h[1])}</li>`).join("")}</ol>
            </div>
            <div class="cal-block">
              <h3>成本与定价</h3>
              <p class="cal-p"><b>成本：</b>${esc(cur.cost)}<br/><b>建议定价：</b>${esc(cur.price)}</p>
            </div>
            <div class="cal-block">
              <h3>可直接发的文案</h3>
              <div class="detail-quote" style="margin-top:0">
                <p>${esc(cur.copy)}</p>
                <div class="btns"><button type="button" class="btn pri" data-action="copy-text" data-text="${esc(cur.copy)}">${svg("copy", 15)} 复制文案</button></div>
              </div>
            </div>
            <div class="cal-tip"><b>主理人提醒：</b>${esc(cur.tip)}</div>
          </div>
        </div>
      </div>`;
  }

  /* ---------------- 选题地图 ---------------- */
  function renderTopics() {
    const groups = {};
    D.TOPICS.forEach((t) => { (groups[t.group] = groups[t.group] || []).push(t); });
    const descs = { "按业态": "先看自己做的业态，找同类店的做法", "按季节": "按时间和场景找灵感，踩准节点", "按目的": "带着目的找：要引流、要出片、要复购" };
    return `
      ${pgHead("专题聚合", "选题地图", `按业态、季节和经营目的，把站内内容分成 ${D.TOPICS.length} 个选题方向。挑你关心的方向，看同类怎么做。`)}
      ${Object.keys(groups).map((g) => `<section class="topic-sec">
        <div class="topic-sec-h"><h2>${g}</h2><span>${descs[g] || ""}</span></div>
        <div class="tgrid">${groups[g].map((t, i) => {
          const rel = D.ITEMS.filter(t.rule);
          const latest = rel[0];
          return `<a class="tcard hue-${i % 4}" href="#/topics/${t.id}">
            <div class="th"><span class="tic">${t.icon}</span><span class="tn">${esc(t.name)}</span></div>
            <p>${esc(latest ? latest.title : t.desc)}</p>
            <div class="tf"><span>${rel.length} 条动态</span><span>${latest ? latest.date.replace("-", "/") : ""}</span></div>
          </a>`;
        }).join("")}</div>
      </section>`).join("")}`;
  }

  function renderTopic(id) {
    const t = D.TOPICS.find((x) => x.id === id);
    if (!t) return `<div class="empty"><b>没有找到这个专题</b><a href="#/topics" style="color:var(--accent-ink)">返回选题地图</a></div>`;
    const rel = D.ITEMS.filter(t.rule);
    let calRel = D.CALENDAR.filter((c) => (t.group === "按季节" && (t.id === "t-jieqi" || c.cat === "canyin" || c.cat === "shouzuo")) || (t.id === "t-minsu" && c.cat === "minsu") || (t.id === "t-wenhua" && c.cat === "wenhua"));
    if (!calRel.length) calRel = D.CALENDAR.slice(0, 3);
    const cwRel = D.COPYWRITING.filter((w) => t.id === "t-xiaohongshu" ? true : t.id === "t-banshouli" ? (w.id === "w07" || w.id === "w03") : (w.id === "w01" || w.id === "w02" || w.id === "w05"));
    const imgRel = D.IMAGES.filter((im) => t.id === "t-minsu" ? im.tags.includes("民宿") : t.id === "t-canyin" ? im.tags.includes("餐饮") : t.id === "t-nongte" ? im.tags.includes("农特") : t.id === "t-shouzuo" ? im.tags.includes("手作") : t.id === "t-wenhua" ? im.tags.includes("文化") : t.id === "t-jieqi" ? im.tags.some((x) => ["节气", "稻田", "秋日"].includes(x)) : im.tags.length > 0).slice(0, 6);
    return `
      <div style="padding-top:14px"><a class="detail-back" href="#/topics">${svg("back", 16)} 选题地图</a></div>
      <div class="topic-hero">
        <div class="kicker">${esc(t.group)} · 专题</div>
        <h1>${esc(t.name)}</h1>
        <p>${esc(t.desc)}。下面把这些方向里最值得看的案例、能直接用的活动方案和素材整理在一起，慢慢翻。</p>
        <div class="meta"><span><b>${rel.length}</b>条动态</span><span><b>${calRel.length}</b>个节气方案</span><span><b>${cwRel.length}</b>条文案</span><span><b>${imgRel.length}</b>张配图</span></div>
      </div>
      <div class="topic-cols">
        <div class="tcol">
          <h3>这个方向的动态</h3>
          <div class="sheet" style="padding:4px 18px"><ol>${rel.map((it) => `<li><a href="#/item/${it.id}">${esc(it.title)}</a><span class="src">${esc(it.src)} · ${dateLabel(it.date)}</span></li>`).join("") || "<li>暂无对应动态</li>"}</ol></div>
        </div>
        <div class="tcol">
          <h3>能用的节气方案</h3>
          <div class="sheet" style="padding:4px 18px"><ol>${calRel.slice(0, 5).map((c) => `<li><a href="javascript:void(0)" data-action="goto-cal" data-id="${c.id}">${esc(c.festival)} · ${esc(c.theme)}</a><span class="src">${c.date.replace("-", "/")} · ${esc(c.lead)}</span></li>`).join("") || "<li>暂无对应方案</li>"}</ol></div>
          <h3 style="margin-top:18px">能用的文案</h3>
          <div class="sheet" style="padding:4px 18px"><ol>${cwRel.slice(0, 3).map((w) => `<li><a href="#/materials" data-action="goto-copy" data-id="${w.id}">${esc(w.title)}</a><span class="src">${esc(w.type)}</span></li>`).join("") || "<li>暂无对应文案</li>"}</ol></div>
        </div>
      </div>
      <h2 class="sec-h">相关配图素材 <span class="n">${imgRel.length} 张</span></h2>
      <div class="igrid">${imgRel.map((im) => `<div class="icard">
        <div class="ph"><img loading="lazy" src="assets/web/${im.file}.webp" alt="${esc(im.title)}"/>
          <button type="button" class="fav ${imgStars[im.id] ? "is-on" : ""}" data-action="star" data-type="img" data-id="${im.id}" aria-label="收藏">${svg("star", 16)}</button></div>
        <div class="info"><h4>${esc(im.title)}</h4><div class="m"><span>${esc(im.scene)}</span></div></div>
      </div>`).join("")}</div>`;
  }

  /* ---------------- 素材库 ---------------- */
  function renderMaterials() {
    const tabs = `<div class="mine-tabs"><a href="javascript:void(0)" class="${matTab === "copy" ? "is-on" : ""}" data-action="mat-tab" data-tab="copy">文案素材</a><a href="javascript:void(0)" class="${matTab === "img" ? "is-on" : ""}" data-action="mat-tab" data-tab="img">图片素材</a></div>`;
    if (matTab === "copy") {
      const types = ["全部"].concat(Array.from(new Set(D.COPYWRITING.map((w) => w.type))));
      const list = D.COPYWRITING.filter((w) => state.matCat === "all" || w.type === state.matCat);
      return `
        ${pgHead("内容素材", "素材库", "写朋友圈、发小红书、拍短视频缺的那几句话，都在这里。点开看全文，复制就能用。", list.length)}
        ${tabs}
        <div class="segbar" style="margin-bottom:14px"><div class="seg">${types.map((t) => `<a href="javascript:void(0)" data-action="mat-cat" data-cat="${t === "全部" ? "all" : esc(t)}" class="${(state.matCat === "all" && t === "全部") || state.matCat === t ? "is-on" : ""}">${esc(t)}</a>`).join("")}</div></div>
        <div class="mat-layout">
          <div class="mat-grid">
            ${list.map((w) => `<article class="mcard" id="cw-${w.id}">
              <div class="mtype">${svg("book", 15)} ${esc(w.type)} · ${esc(w.tone)}</div>
              <h4>${esc(w.title)}</h4>
              <p class="mbody">${esc(w.body)}</p>
              <div class="mact">
                <button type="button" data-action="copy-open" data-id="${w.id}">${svg("ext", 14)} 展开全文与复制</button>
                <button type="button" data-action="star" data-type="copy" data-id="${w.id}" style="color:${copyStars[w.id] ? "var(--amber)" : "var(--ink-4)"}">${svg("star", 15)} ${copyStars[w.id] ? "已收藏" : "收藏"}</button>
              </div>
            </article>`).join("")}
          </div>
          <aside class="mat-panel">
            <div class="mat-panel-h"><h3>文案速存</h3><span>点一下复制</span></div>
            <div class="mat-panel-b">
              <div class="detail-quote">
                <div class="k">今天最好用的一句</div>
                <p>「${esc(D.CALENDAR[0].copy)}」</p>
                <div class="btns"><button type="button" class="btn" data-action="copy-text" data-text="${esc(D.CALENDAR[0].copy)}">${svg("copy", 15)} 复制</button></div>
              </div>
              <p class="hint">更多句式：把「欢迎光临」换成「今天院子里……」，把「很好吃」换成「这锅汤熬了四个小时」。具体的细节，比形容词更能打动人。</p>
              <div class="detail-quote">
                <div class="k">万能开头</div>
                <p style="font-size:14px">「今天山里下雨，没什么客人，正好……」<br/>「来了三位老客，是从……特意过来的。」</p>
                <div class="btns"><button type="button" class="btn" data-action="copy-text" data-text="今天山里下雨，没什么客人，正好把柴火灶生起来。">${svg("copy", 15)} 复制</button></div>
              </div>
            </div>
          </aside>
        </div>`;
    }
    const cats = ["全部"].concat(Array.from(new Set(D.IMAGES.map((i) => i.tags[0]))));
    const list = D.IMAGES.filter((im) => state.matCat === "all" || im.tags[0] === state.matCat);
    const favCount = Object.keys(imgStars).filter((k) => imgStars[k]).length;
    return `
      ${pgHead("视觉素材", "配图素材", `${D.IMAGES.length} 张乡村场景配图，按用途和氛围分好类。配图说明可直接当文案用。`, list.length)}
      ${tabs}
      <div class="segbar" style="margin-bottom:14px"><div class="seg">${cats.map((c) => `<a href="javascript:void(0)" data-action="mat-cat" data-cat="${c === "全部" ? "all" : esc(c)}" class="${(state.matCat === "all" && c === "全部") || state.matCat === c ? "is-on" : ""}">${esc(c)}</a>`).join("")}</div></div>
      <div class="igrid">
        ${list.map((im) => `<article class="icard">
          <div class="ph">
            <img loading="lazy" src="assets/web/${im.file}.webp" alt="${esc(im.title)}"/>
            <span class="cat">${esc(im.tags[0])}</span>
            <button type="button" class="fav ${imgStars[im.id] ? "is-on" : ""}" data-action="star" data-type="img" data-id="${im.id}" aria-label="${imgStars[im.id] ? "取消收藏" : "收藏"}">${svg("star", 16)}</button>
          </div>
          <div class="info">
            <h4>${esc(im.title)}</h4>
            <div class="m"><span>${esc(im.scene)}</span><button type="button" data-action="copy-text" data-text="${esc(im.title)}｜配图场景：${esc(im.scene)}" title="复制配图说明">复制说明</button></div>
          </div>
        </article>`).join("")}
      </div>
      <p class="small" style="margin-top:16px">已收藏 ${favCount} 张配图 · 素材为示例图，上线时替换为自有实拍即可。</p>`;
  }

  /* ---------------- 我的收藏 ---------------- */
  function renderStarred() {
    const itemList = D.ITEMS.filter((it) => stars[it.id]);
    const copyList = D.COPYWRITING.filter((w) => copyStars[w.id]);
    const imgList = D.IMAGES.filter((im) => imgStars[im.id]);
    const cList = D.CASES.filter((c) => caseStars[c.id]);
    const total = itemList.length + copyList.length + imgList.length + cList.length;
    return `
      ${pgHead("我的", "收藏夹", "收藏的动态、案例、文案和配图，都存在这个浏览器里，适合稍后回看。", total)}
      <div class="note-card" style="margin-bottom:18px">
        <div class="tx"><b>收藏存在本机浏览器里</b>换设备或清理浏览器缓存后会丢失，重要内容建议复制到自己的笔记里。</div>
        <div class="btns">${total > 0 ? `<button type="button" class="btn" data-action="export-stars">导出为文本</button><button type="button" class="btn" data-action="clear-stars">清空收藏</button>` : ""}</div>
      </div>
      ${total === 0 ? `<div class="col-empty"><b>还没有收藏任何内容</b>在动态、热点榜、案例库和素材库里点一下星标，内容就会出现在这里。</div>` : ""}
      ${cList.length ? `<h2 class="sec-h">收藏的案例 <span class="n">${cList.length}</span></h2>
      <div class="col-grid">${cList.map((c) => `<article class="col-card">
        <div class="ch"><span class="badge pick t-${ctypeInfo(c.type).cls}">${esc(ctypeInfo(c.type).name)}</span><span>${esc(c.place)}</span></div>
        <h4><a href="#/cases/${c.id}">${esc(c.title)}</a></h4>
        <p>${esc(c.sub)}</p>
        <div class="cf"><span class="small">实用分 ${c.score}</span><button type="button" class="btn" style="margin-left:auto" data-action="case-star" data-id="${c.id}">取消收藏</button></div>
      </article>`).join("")}</div>` : ""}
      ${itemList.length ? `<h2 class="sec-h">收藏的动态 <span class="n">${itemList.length}</span></h2>
      <div class="col-grid">${itemList.map((it) => `<article class="col-card">
        <div class="ch"><span class="badge pick"><span class="d"></span>${esc((D.CATS.find((c) => c.key === it.cat) || {}).name || "")}</span><span>${esc(it.src)}</span></div>
        <h4><a href="#/item/${it.id}">${esc(it.title)}</a></h4>
        <p>${esc(it.sum)}</p>
        <div class="cf">${scoreHtml(it.score)}<button type="button" class="btn" style="margin-left:auto" data-action="star" data-type="item" data-id="${it.id}">取消收藏</button></div>
      </article>`).join("")}</div>` : ""}
      ${copyList.length ? `<h2 class="sec-h">收藏的文案 <span class="n">${copyList.length}</span></h2>
      <div class="col-grid">${copyList.map((w) => `<article class="col-card">
        <div class="ch"><span>${esc(w.type)}</span><span>· ${esc(w.tone)}</span></div>
        <h4><a href="#/materials" data-action="goto-copy" data-id="${w.id}">${esc(w.title)}</a></h4>
        <p>${esc(w.body)}</p>
        <div class="cf"><button type="button" class="btn pri" data-action="copy-open" data-id="${w.id}">展开与复制</button><button type="button" class="btn" data-action="star" data-type="copy" data-id="${w.id}">取消收藏</button></div>
      </article>`).join("")}</div>` : ""}
      ${imgList.length ? `<h2 class="sec-h">收藏的配图 <span class="n">${imgList.length}</span></h2>
      <div class="igrid">${imgList.map((im) => `<div class="icard">
        <div class="ph"><img loading="lazy" src="assets/web/${im.file}.webp" alt="${esc(im.title)}"/>
          <button type="button" class="fav is-on" data-action="star" data-type="img" data-id="${im.id}" aria-label="取消收藏">${svg("star", 16)}</button></div>
        <div class="info"><h4>${esc(im.title)}</h4><div class="m"><span>${esc(im.scene)}</span><button type="button" data-action="copy-text" data-text="${esc(im.title)}｜配图场景：${esc(im.scene)}">复制说明</button></div></div>
      </div>`).join("")}</div>` : ""}`;
  }

  /* ---------------- 案例库 ---------------- */
  const CTYPE_MAP = {};
  D.CASE_TYPES.forEach((t) => { CTYPE_MAP[t.key] = t; });
  const IND_NAME = {};
  D.CATS.forEach((c) => { IND_NAME[c.key] = c.name; });
  const ctypeInfo = (k) => CTYPE_MAP[k] || { name: k, cls: "note" };

  function caseCard(c) {
    const t = ctypeInfo(c.type);
    return `<article class="case-card" data-case-id="${c.id}">
      <a class="cc-cover" href="#/cases/${c.id}">
        <img loading="lazy" src="assets/web/${c.cover}.webp" alt="${esc(c.title)}"/>
        <span class="cc-type t-${t.cls}">${esc(t.name)}</span>
        <span class="cc-ind">${esc(IND_NAME[c.ind] || "")}</span>
      </a>
      <div class="cc-body">
        <div class="cc-meta">
          <span class="cc-date">${dateLabel(c.date)}</span>
          <span class="cc-score" title="经营实用分 ${c.score}/100">实用分 <b>${c.score}</b></span>
          <span style="margin-left:auto"></span>
          <button type="button" class="iconbtn sm star ${caseStars[c.id] ? "is-on" : ""}" data-action="case-star" data-id="${c.id}" aria-label="收藏案例" title="收藏案例">${svg("star", 17)}</button>
        </div>
        <h3><a href="#/cases/${c.id}">${esc(c.title)}</a></h3>
        <p class="cc-sub">${esc(c.sub)}</p>
        <div class="cc-metrics">${c.metrics.slice(0, 4).map((m) => `<span class="ccm"><i>${esc(m.k)}</i><b>${esc(m.v)}</b></span>`).join("")}</div>
        <div class="tagrow">${c.tags.map((tg) => `<a class="tag" href="#/search?q=${encodeURIComponent(tg)}"># ${esc(tg)}</a>`).join("")}</div>
      </div>
    </article>`;
  }

  function renderCases() {
    const typeOnly = D.CASES.filter((c) => state.caseType === "all" || c.type === state.caseType);
    const list = typeOnly.filter((c) => state.caseInd === "all" || c.ind === state.caseInd);
    const inds = [{ key: "all", name: "全部业态" }].concat(D.CATS.map((c) => ({ key: c.key, name: c.name })));
    const typeTabs = [{ key: "all", name: "全部" }].concat(D.CASE_TYPES.map((t) => ({ key: t.key, name: t.name })));
    return `
      ${pgHead("经营实战", "案例库", `别的店怎么成的、怎么败的、怎么火的。${D.CASES.length} 个案例，都带关键数字、做法拆解、踩过的坑和一份可勾选的清单。`, list.length)}
      <div class="segbar" style="margin-bottom:6px">
        <div class="seg">${typeTabs.map((t) => `<a href="javascript:void(0)" data-action="case-type" data-type="${t.key}" class="${state.caseType === t.key ? "is-on" : ""}">${t.name}<span class="n">${t.key === "all" ? D.CASES.length : D.CASES.filter((c) => c.type === t.key).length}</span></a>`).join("")}</div>
        <div class="searchbox">
          <span class="si">${svg("search", 16)}</span>
          <input type="search" id="topSearch" placeholder="搜索案例、标签" aria-label="搜索案例"/>
          <kbd>/</kbd>
        </div>
      </div>
      <div class="segbar" style="margin-bottom:18px">
        <div class="seg">${inds.map((c) => `<a href="javascript:void(0)" data-action="case-ind" data-ind="${c.key}" class="${state.caseInd === c.key ? "is-on" : ""}">${c.name}</a>`).join("")}</div>
      </div>
      ${list.length ? `<div class="case-grid">${list.map(caseCard).join("")}</div>` : `<div class="empty"><b>这个组合下还没有案例</b>换个筛选条件试试。</div>`}
      <p class="small" style="margin-top:18px">案例为原创示例，店名均为化名。数字与做法按通用经验整理，落地前请按本地情况替换。</p>`;
  }

  function openChecklistModal(c) {
    closeModal();
    const done = caseDone[c.id] || {};
    modalEl = document.createElement("div");
    modalEl.className = "search-sheet";
    modalEl.style.paddingTop = "48px";
    modalEl.innerHTML = `<div class="search-sheet-inner" style="max-width:620px;max-height:84vh;display:flex;flex-direction:column">
      <div class="modal-h">
        <div><div class="modal-k">${esc(ctypeInfo(c.type).name)} · 可复制清单</div><h3>${esc(c.title)}</h3></div>
        <button type="button" class="linkbtn" data-action="modal-close">关闭</button>
      </div>
      <div style="overflow:auto;padding:6px 18px 16px" id="ckList">
        ${c.checklist.map((item, i) => `<label class="ck-item" style="margin-top:8px">
          <input type="checkbox" data-ck="${i}" ${done[i] ? "checked" : ""}/>
          <span class="box">${svg("check", 15)}</span>
          <span class="tx" style="${done[i] ? "opacity:.55;text-decoration:line-through" : ""}">${esc(item)}</span>
        </label>`).join("")}
      </div>
      <div style="padding:12px 18px;border-top:1px solid var(--line);display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <button type="button" class="btn pri" data-action="copy-text" data-text="${esc(c.checklist.map((x, i) => (i + 1) + ". " + x).join("\n"))}">${svg("copy", 15)} 复制全部清单</button>
        <span class="small">勾选状态会保存在本机</span>
      </div>
    </div>`;
    document.body.appendChild(modalEl);
    modalEl.addEventListener("click", (e) => { if (e.target === modalEl) closeModal(); });
    modalEl.addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-ck]"); if (!cb) return;
      const i = cb.dataset.ck;
      caseDone[c.id] = caseDone[c.id] || {};
      caseDone[c.id][i] = cb.checked;
      LS.set("caseDone", caseDone);
      const lab = cb.closest("label");
      if (lab) lab.classList.toggle("is-done", cb.checked);
      const sp = cb.nextElementSibling.nextElementSibling;
      if (sp) { sp.style.opacity = cb.checked ? ".55" : ""; sp.style.textDecoration = cb.checked ? "line-through" : ""; }
      toast(cb.checked ? "已勾选，记得去做" : "已取消勾选");
    });
  }

  function renderCase(id) {
    const c = D.caseMap[id];
    if (!c) return `<div class="empty"><b>没有找到这个案例</b><a href="#/cases" style="color:var(--accent-ink)">返回案例库</a></div>`;
    const t = ctypeInfo(c.type);
    const rel = D.CASES.filter((x) => x.id !== id && (x.type === c.type || x.ind === c.ind || x.tags.some((g) => c.tags.includes(g)))).slice(0, 4);
    const done = caseDone[c.id] || {};
    const doneN = Object.keys(done).filter((k) => done[k]).length;
    return `<div class="detail case-detail">
      <a class="detail-back" href="#/cases">${svg("back", 16)} 返回案例库</a>
      <div class="cd-cover">
        <img src="assets/web/${c.cover}.webp" alt="${esc(c.title)}"/>
        <span class="cc-type t-${t.cls}">${esc(t.name)}</span>
      </div>
      <div class="detail-head" style="border-bottom:0;padding-bottom:6px">
        <div class="detail-meta">
          <span class="badge pick" style="background:var(--bg-sunk);color:var(--ink-3)"><span class="d"></span>${esc(IND_NAME[c.ind] || "")}</span>
          <span>${esc(c.place)}</span><span>·</span><span>${esc(c.year)}</span>
          <span class="cc-score" title="经营实用分 ${c.score}/100">实用分 <b>${c.score}</b></span>
        </div>
        <h1>${esc(c.title)}</h1>
        <p class="cd-sub">${esc(c.sub)}</p>
        <div class="detail-btns">
          <a class="btn" href="javascript:void(0)" data-action="case-star-inline" data-id="${c.id}">${svg("star", 15)} <span>${caseStars[c.id] ? "已收藏" : "收藏案例"}</span></a>
          <button type="button" class="btn" data-action="copy-link">${svg("share", 15)} 复制链接</button>
          <button type="button" class="btn" data-action="copy-text" data-text="${esc(c.title + "——" + c.sub)}">${svg("copy", 15)} 复制摘要</button>
        </div>
      </div>
      <div class="cd-kpis">${c.metrics.map((m) => `<div class="kpi"><span>${esc(m.k)}</span><b>${esc(m.v)}</b></div>`).join("")}</div>
      <div class="cd-quote"><span class="qmark">「</span>${esc(c.quote)}</div>

      <section class="cd-sec">
        <h2><span class="no">01</span>背景</h2>
        ${c.bg.map((p) => `<p>${esc(p)}</p>`).join("")}
      </section>
      <section class="cd-sec">
        <h2><span class="no">02</span>${c.type === "failure" ? "发生了什么" : "怎么做的"}</h2>
        <ol class="cd-steps">${c.how.map((h, i) => `<li><div class="st"><b>${esc(h.t)}</b></div><p>${esc(h.d)}</p></li>`).join("")}</ol>
      </section>
      <section class="cd-sec">
        <h2><span class="no">03</span>${c.type === "failure" ? "账算下来" : "结果"}</h2>
        <ul class="cd-result">${c.result.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </section>
      <section class="cd-sec">
        <h2><span class="no">04</span>踩过的坑</h2>
        <ul class="cd-pitfalls ${c.type === "failure" ? "is-fail" : ""}">${c.pitfalls.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      </section>
      <section class="cd-sec">
        <h2><span class="no">05</span>能直接拿走的清单<span class="cd-prog">${doneN}/${c.checklist.length}</span></h2>
        <div class="ck-wrap" id="ckWrap">
          ${c.checklist.map((item, i) => `<label class="ck-item ${done[i] ? "is-done" : ""}">
            <input type="checkbox" data-action="case-ck" data-id="${c.id}" data-i="${i}" ${done[i] ? "checked" : ""}/>
            <span class="box">${svg("check", 15)}</span>
            <span class="tx">${esc(item)}</span>
          </label>`).join("")}
        </div>
        <div class="ck-actions">
          <button type="button" class="btn pri" data-action="copy-text" data-text="${esc(c.checklist.map((x, i) => (i + 1) + ". " + x).join("\n"))}">${svg("copy", 15)} 复制全部清单</button>
          <button type="button" class="btn" data-action="ck-open" data-id="${c.id}">大屏勾选</button>
        </div>
      </section>
      <div class="cd-fit"><b>适合谁：</b>${esc(c.fit)}</div>
      <div class="detail-tags">${c.tags.map((tg) => `<a class="tag" href="#/search?q=${encodeURIComponent(tg)}"># ${esc(tg)}</a>`).join("")}</div>
      <div class="detail-rel">
        <h2>相关案例</h2>
        <div class="case-grid">${rel.map(caseCard).join("")}</div>
      </div>
    </div>`;
  }

  /* ---------------- 详情页 ---------------- */
  /* 真实归档条目的信源与核验证据块 */
  function evidenceBlock(it) {
    if (!it || !it._live) return "";
    const ev = it._evidence || [];
    const v = (L && L.VERIFY && L.VERIFY[it._verify]) || null;
    const rows = ev.filter((e) => e.platform || e.source).slice(0, 8).map((e) => {
      const name = e.source || e.platform || "";
      const tag = e.via === "google_news" ? "Google News" : e.via === "toutiao" ? "头条搜索" : e.via === "cross" ? "站内跨源" : "原始信源";
      return `<li><span class="ev-src">${esc(name)}</span>${e.strong ? '<span class="ev-strong">权威</span>' : ""}<span class="ev-via">${tag}</span></li>`;
    }).join("");
    return `<div class="evbox">
      <div class="ev-head">
        ${v ? `<span class="vbadge ${v.cls}">${esc(v.t)}</span>` : ""}
        ${tierBadge(it)}
        <span class="ev-tip">${esc(v ? v.tip : "")}</span>
      </div>
      ${rows ? `<ul class="ev-list">${rows}</ul>` : ""}
      ${it._url ? `<a class="ev-link" href="${esc(it._url)}" target="_blank" rel="noopener noreferrer nofollow">查看原文 ${svg("ext", 14)}</a>` : ""}
    </div>`;
  }

  function renderItem(id) {
    const it = D.itemMap[id];
    if (!it) return `<div class="empty" style="margin-top:24px"><b>这条内容已经不在库里</b><a href="#/" style="color:var(--accent-ink)">回到精选</a></div>`;
    const cat = D.CATS.find((c) => c.key === it.cat);
    const rel = D.ITEMS.filter((x) => x.id !== id && (x.cat === it.cat || x.tags.some((t) => it.tags.includes(t)))).slice(0, 4);
    return `<div class="detail">
      <div style="padding-top:14px"><a class="detail-back" href="#/">${svg("back", 16)} 返回</a></div>
      <div class="detail-head">
        <div class="detail-meta">
          <span class="badge pick"><span class="d"></span>${esc(cat ? cat.name : "")}</span>
          <span>${esc(it.src)}</span><span>·</span><span>${dateLabel(it.date)} ${esc(it.time)}</span>
          ${scoreHtml(it.score)}
          ${verifyBadge(it)}
          ${it.pick ? '<span class="badge pick"><span class="d"></span>精选</span>' : ""}
        </div>
        <h1>${esc(it.title)}</h1>
        <div class="detail-btns">
          <a class="btn" href="javascript:void(0)" data-action="star-inline" data-id="${it.id}">${svg("star", 15)} <span>${stars[it.id] ? "已收藏" : "收藏"}</span></a>
          <button type="button" class="btn" data-action="copy-link">${svg("share", 15)} 复制链接</button>
          <button type="button" class="btn pri" data-action="copy-text" data-text="${esc(it.title + "——" + it.sum)}">${svg("copy", 15)} 复制摘要</button>
        </div>
      </div>
      <div class="detail-sec">
        <div class="k">经营启发</div>
        <p>${esc(it.sum)}</p>
      </div>
      <div class="detail-sec">
        <div class="k">推荐理由</div>
        <p>${esc(it.why)}</p>
      </div>
      ${evidenceBlock(it)}
      <div class="detail-body">
        ${it.body.map((p, i) => i === 1 && it.quote ? `<blockquote>「${esc(it.quote)}」</blockquote><p>${esc(p)}</p>` : `<p>${esc(p)}</p>`).join("")}
      </div>
      <div class="detail-quote">
        <div class="k">可引用金句</div>
        <p>「${esc(it.quote)}」</p>
        <div class="btns"><button type="button" class="btn" data-action="copy-text" data-text="${esc(it.quote)}">${svg("copy", 15)} 复制金句</button></div>
      </div>
      <div class="detail-tags">${it.tags.map((t) => `<a class="tag" href="#/search?q=${encodeURIComponent(t)}"># ${esc(t)}</a>`).join("")}</div>
      <div class="detail-rel">
        <h2>相关推荐</h2>
        <div class="sheet list-plain">
          ${rel.map((r) => `<div class="list-item">
            <div class="row1"><span class="src">${esc(r.src)}</span><span>· ${dateLabel(r.date)}</span><span class="right">${scoreHtml(r.score)}</span></div>
            <h3><a href="#/item/${r.id}">${esc(r.title)}</a></h3>
          </div>`).join("")}
        </div>
      </div>
    </div>`;
  }

  /* ---------------- 搜索 ---------------- */
  function hl(text, q) {
    const e = esc(text);
    if (!q) return e;
    try { return e.replace(new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"), '<mark class="search-hl">$1</mark>'); } catch (err) { return e; }
  }
  function renderSearch(q) {
    const kw = (q || "").trim();
    const low = kw.toLowerCase();
    const items = kw ? D.ITEMS.filter((it) => (it.title + it.sum + it.why + it.tags.join(" ") + it.src).toLowerCase().includes(low)) : [];
    const cws = kw ? D.COPYWRITING.filter((w) => (w.title + w.body + w.type).toLowerCase().includes(low)) : [];
    const imgs = kw ? D.IMAGES.filter((im) => (im.title + im.scene + im.tags.join(" ")).toLowerCase().includes(low)) : [];
    const cases = kw ? D.CASES.filter((c) => (c.title + c.sub + c.tags.join(" ") + c.place + c.quote).toLowerCase().includes(low)) : [];
    // 归档全量检索：data/feed.json 的 index 覆盖所有历史入库条目（含未发布）
    const shown = {};
    items.forEach((it) => { shown[it.id] = true; });
    const archAll = (kw && L && L.state && L.state.ok) ? L.searchArchive(kw, 60) : [];
    const archRest = archAll.filter((e) => !shown[e.id]);
    const archPub = archRest.filter((e) => e.pub);
    const archHid = archRest.filter((e) => !e.pub);
    const liveTotal = (L && L.state && L.state.ok) ? L.state.archiveCount : 0;
    const archRow = (e) => {
      const v = (L && L.VERIFY && L.VERIFY[e.v]) || null;
      const d = (e.date || "").slice(0, 10);
      const dlabel = d ? d.slice(5).replace("-", "月") + "日" : "";
      return `<div class="list-item arch-item">
        <div class="row1">
          <span class="src">${esc(e.src)}</span><span>· ${esc(dlabel)}</span>
          ${v ? `<span class="vbadge ${v.cls}" title="${esc(v.tip)}">${esc(v.t)}</span>` : ""}
          <span class="right">${e.pub ? `<span class="score ${e.sc >= 85 ? "hi" : e.sc >= 78 ? "mid" : ""}"><span class="lb">实用分</span><span class="sep"></span><b>${e.sc}</b></span>` : '<span class="arch-tag">仅归档</span>'}</span>
        </div>
        <h3>${hl(e.t, kw)}</h3>
        <p>${hl(e.s, kw)}</p>
      </div>`;
    };
    const total = items.length + cases.length + cws.length + imgs.length + archRest.length;
    return `
      <div class="search-top">
        <h1 class="pg-title" style="font-size:34px;margin:0 0 14px">搜索</h1>
      </div>
      <div class="searchbox" style="display:block;width:100%;margin:0 0 18px">
        <span class="si">${svg("search", 16)}</span>
        <input type="search" id="topSearch" value="${esc(kw)}" placeholder="搜索标题、摘要、标签…（支持空格分词，可搜全部历史归档）" aria-label="搜索"/>
      </div>
      <div class="search-head">「<b>${esc(kw)}</b>」找到 <b>${items.length}</b> 条动态、<b>${cases.length}</b> 个案例、<b>${cws.length}</b> 条文案、<b>${imgs.length}</b> 张配图${liveTotal ? `、<b>${archRest.length}</b> 条归档记录（归档共 ${liveTotal} 条）` : ""}</div>
      ${cases.length ? `<h2 class="sec-h">案例 <span class="n">${cases.length}</span></h2>
      <div class="case-grid" style="margin-bottom:18px">${cases.map(caseCard).join("")}</div>` : ""}
      ${items.length ? `<h2 class="sec-h">动态 <span class="n">${items.length}</span></h2>
      <div class="sheet list-plain" style="margin-bottom:16px">${items.map((it) => `<div class="list-item">
        <div class="row1"><span class="src">${esc(it.src)}</span><span>· ${dateLabel(it.date)}</span>${verifyBadge(it)}<span class="right">${scoreHtml(it.score)}${starBtn("item", it.id, 15)}</span></div>
        <h3><a href="#/item/${it.id}">${hl(it.title, kw)}</a></h3>
        <p>${hl(it.sum, kw)}</p>
      </div>`).join("")}</div>` : ""}
      ${archPub.length ? `<h2 class="sec-h">归档命中（已发布） <span class="n">${archPub.length}</span></h2>
      <div class="sheet list-plain" style="margin-bottom:16px">${archPub.map((e) => (D.itemMap[e.id] ? `<div class="list-item">
        <div class="row1"><span class="src">${esc(e.src)}</span><span>· ${hl((e.date || "").slice(5, 10).replace("-", "月") + "日", kw)}</span>${verifyBadge(D.itemMap[e.id])}<span class="right">${scoreHtml(e.sc)}${starBtn("item", e.id, 15)}</span></div>
        <h3><a href="#/item/${e.id}">${hl(e.t, kw)}</a></h3>
        <p>${hl(e.s, kw)}</p>
      </div>` : archRow(e))).join("")}</div>` : ""}
      ${archHid.length ? `<h2 class="sec-h">归档命中（未发布，仅留档） <span class="n">${archHid.length}</span></h2>
      <div class="sheet list-plain" style="margin-bottom:8px">${archHid.map(archRow).join("")}</div>
      <p class="small" style="margin:0 0 16px">未发布条目指核验未通过或实用分未达标者，只进归档、不在站内推荐位出现，但仍可被关键词搜到。</p>` : ""}
      ${cws.length ? `<h2 class="sec-h">文案素材 <span class="n">${cws.length}</span></h2>
      <div class="mat-grid" style="margin-bottom:16px">${cws.map((w) => `<article class="mcard"><div class="mtype">${esc(w.type)}</div><h4>${hl(w.title, kw)}</h4><p class="mbody">${hl(w.body, kw)}</p><div class="mact"><button type="button" data-action="copy-open" data-id="${w.id}">展开全文与复制</button></div></article>`).join("")}</div>` : ""}
      ${imgs.length ? `<h2 class="sec-h">配图素材 <span class="n">${imgs.length}</span></h2>
      <div class="igrid">${imgs.map((im) => `<div class="icard"><div class="ph"><img loading="lazy" src="assets/web/${im.file}.webp" alt=""/></div><div class="info"><h4>${hl(im.title, kw)}</h4><div class="m"><span>${esc(im.scene)}</span></div></div></div>`).join("")}</div>` : ""}
      ${total === 0 ? `<div class="empty"><b>没有找到「${esc(kw)}」相关的内容</b>换个关键词试试（多个词用空格隔开），或去 <a href="#/topics" style="color:var(--accent-ink)">选题地图</a> 按方向浏览。</div>` : ""}`;
  }

  /* ---------------- 文案展开弹层 ---------------- */
  let modalEl = null;
  function openCopyModal(w) {
    closeModal();
    modalEl = document.createElement("div");
    modalEl.className = "search-sheet";
    modalEl.style.paddingTop = "50px";
    modalEl.innerHTML = `<div class="search-sheet-inner" style="max-width:600px;max-height:82vh;display:flex;flex-direction:column">
      <div class="modal-h">
        <div><div class="modal-k">${esc(w.type)} · ${esc(w.tone)}</div><h3>${esc(w.title)}</h3></div>
        <button type="button" class="linkbtn" data-action="modal-close">关闭</button>
      </div>
      <div style="overflow:auto;padding:14px 18px 18px">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.75;color:var(--ink-3)">${esc(w.body)}</p>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${w.full.map((line, i) => `<div style="display:flex;gap:10px;align-items:center;padding:4px 12px;border-radius:8px;background:var(--bg-sunk);font-size:14px;line-height:1.6;color:var(--ink-2)">
            <span class="mono" style="font-size:12px;color:var(--ink-4);min-width:20px">${String(i + 1).padStart(2, "0")}</span>
            <span style="flex:1;padding:6px 0">${esc(line)}</span>
            <button type="button" class="linkbtn" data-action="copy-text" data-text="${esc(line)}">复制</button>
          </div>`).join("")}
        </div>
      </div>
      <div style="padding:12px 18px;border-top:1px solid var(--line);display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" class="btn pri" data-action="copy-text" data-text="${esc(w.full.join("\n"))}">${svg("copy", 15)} 复制全部</button>
        <button type="button" class="btn" data-action="star" data-type="copy" data-id="${w.id}">${svg("star", 15)} ${copyStars[w.id] ? "已收藏" : "收藏"}</button>
      </div>
    </div>`;
    document.body.appendChild(modalEl);
    modalEl.addEventListener("click", (e) => { if (e.target === modalEl) closeModal(); });
  }
  function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }

  /* ---------------- 渲染主入口 ---------------- */
  function render() {
    const v = $("#view");
    let html = "";
    switch (state.path) {
      case "pick": html = renderHome(); break;
      case "all": html = renderAll(); break;
      case "hot": html = renderHot(); break;
      case "cases": html = state.caseId ? renderCase(state.caseId) : renderCases(); break;
      case "daily": html = renderDaily(); break;
      case "topics": html = state.topicId ? renderTopic(state.topicId) : renderTopics(); break;
      case "materials": html = renderMaterials(); break;
      case "starred": html = renderStarred(); break;
      case "item": html = renderItem(state.itemId); break;
      case "search": html = renderSearch(state.searchQ); break;
      default: html = renderHome();
    }
    v.innerHTML = html;
    updateNav();
    if (state.path === "pick") { const el = $(".daygroup"); if (el) el.classList.add("is-open"); }
  }

  function updateNav() {
    const key = state.path === "topics" && state.topicId ? "topics" : state.path === "search" ? "" : state.path === "starred" ? "starred" : state.path === "item" ? "" : state.path === "cases" && state.caseId ? "cases" : state.path;
    const sideHtml = NAV.map((g) => `<div class="side-group">${g.group}</div>` + g.items.map((it) => `<a class="side-link ${it.key === key ? "is-on" : ""}" href="${it.href}"><span class="ico">${svg(it.ico, 19)}</span><span>${it.label}</span></a>`).join("") + `<div class="side-sep"></div>`).join("");
    $("#sideNav").innerHTML = sideHtml + `<div class="side-group">关于</div>
      <a class="side-link" href="#/materials"><span class="ico">${svg("book", 19)}</span><span>素材库使用说明</span></a>
      <a class="side-link" href="#/cases"><span class="ico">${svg("case", 19)}</span><span>案例库说明</span></a>`;
    $("#railNav").innerHTML = NAV[0].items.slice(0, 7).map((it) => `<a class="rail-link ${it.key === key ? "is-on" : ""}" href="${it.href}"><span class="ico">${svg(it.ico, 20)}</span><span>${it.label}</span></a>`).join("");
    $("#tabbar").innerHTML = TABS.map((t) => `<a class="tab-link ${t.key === key ? "is-on" : ""}" href="${t.href}"><span class="ico">${svg(t.ico, 21)}</span><span>${t.label}</span></a>`).join("") + `<a class="tab-link ${key === "starred" ? "is-on" : ""}" href="#/starred"><span class="ico">${svg("star", 21)}</span><span>我的</span></a>`;
    const segs = $$("#mbarSeg a");
    segs.forEach((a) => a.classList.toggle("is-on", a.dataset.seg === (state.path === "all" ? "all" : "pick")));
  }

  /* ---------------- 提示 ---------------- */
  let toastTimer;
  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.classList.add("is-on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("is-on"), 1800);
  }
  function copyText(text) {
    const done = () => toast("已复制，去粘贴吧");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { toast("复制失败，请手动复制"); }
    ta.remove();
  }
  function persist() { LS.set("stars", stars); LS.set("copyStars", copyStars); LS.set("imgStars", imgStars); LS.set("read", readSet); LS.set("caseStars", caseStars); LS.set("caseDone", caseDone); }

  /* ---------------- 全局事件 ---------------- */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-action]");
    if (!t) return;
    const act = t.dataset.action;
    if (act === "star") {
      const type = t.dataset.type, id = t.dataset.id;
      const map = type === "item" ? stars : type === "copy" ? copyStars : imgStars;
      map[id] = !map[id];
      persist();
      if (type === "item") { t.classList.toggle("is-on", !!map[id]); t.setAttribute("aria-label", map[id] ? "取消收藏" : "收藏"); t.title = map[id] ? "取消收藏" : "收藏"; toast(map[id] ? "已收藏，可在「我的收藏」查看" : "已取消收藏"); }
      else if (type === "copy") { render(); toast(map[id] ? "已收藏这条文案" : "已取消收藏"); }
      else { render(); toast(map[id] ? "已收藏这张配图" : "已取消收藏"); }
    } else if (act === "star-inline") {
      const id = t.dataset.id; stars[id] = !stars[id]; persist(); render(); toast(stars[id] ? "已收藏" : "已取消收藏");
    } else if (act === "open") { location.hash = "#/item/" + t.dataset.id; }
    else if (act === "copy-text") { copyText(t.dataset.text || ""); }
    else if (act === "copy-link") { copyText(location.href); }
    else if (act === "copy-sum") { const it = D.itemMap[t.dataset.id]; copyText(it.title + "——" + it.sum); }
    else if (act === "read") {
      const id = t.dataset.id; readSet[id] = !readSet[id]; persist();
      const card = t.closest(".item"); if (card) card.classList.toggle("is-read", !!readSet[id]);
      t.textContent = readSet[id] ? "标为未读" : "标为已读";
    }
    else if (act === "toggle-day") { const g = t.closest(".daygroup"); if (g) g.classList.toggle("is-closed"); }
    else if (act === "only-unread") {
      const g = t.closest(".daygroup"); const on = t.classList.toggle("is-on");
      g.querySelectorAll(".slot").forEach((li) => { const id = li.querySelector(".item").dataset.itemId; li.style.display = on && readSet[id] ? "none" : ""; });
    }
    else if (act === "all-cat") { state.allCat = t.dataset.cat; render(); }
    else if (act === "case-type") { state.caseType = t.dataset.type; render(); }
    else if (act === "case-ind") { state.caseInd = t.dataset.ind; render(); }
    else if (act === "case-star") { const id = t.dataset.id; caseStars[id] = !caseStars[id]; persist(); t.classList.toggle("is-on", !!caseStars[id]); if (state.path === "starred") render(); toast(caseStars[id] ? "已收藏这个案例" : "已取消收藏"); }
    else if (act === "case-star-inline") { const id = t.dataset.id; caseStars[id] = !caseStars[id]; persist(); render(); toast(caseStars[id] ? "已收藏案例" : "已取消收藏"); }
    else if (act === "ck-open") { const c = D.caseMap[t.dataset.id]; if (c) openChecklistModal(c); }
    else if (act === "mat-tab") { matTab = t.dataset.tab; state.matCat = "all"; render(); }
    else if (act === "mat-cat") { state.matCat = t.dataset.cat; render(); }
    else if (act === "cal-pick") { state.calId = t.dataset.id; render(); }
    else if (act === "copy-open") { const w = D.COPYWRITING.find((x) => x.id === t.dataset.id); if (w) openCopyModal(w); }
    else if (act === "modal-close") { closeModal(); }
    else if (act === "goto-cal") { state.calId = t.dataset.id; location.hash = "#/daily"; }
    else if (act === "goto-copy") { matTab = "copy"; closeModal(); location.hash = "#/materials"; setTimeout(() => { const el = document.getElementById("cw-" + t.dataset.id); if (el) el.scrollIntoView({ block: "center" }); }, 60); }
    else if (act === "export-stars") {
      const lines = [];
      D.ITEMS.filter((it) => stars[it.id]).forEach((it) => lines.push("【动态】" + it.title + "\n" + it.sum + "\n"));
      D.COPYWRITING.filter((w) => copyStars[w.id]).forEach((w) => lines.push("【文案】" + w.title + "\n" + w.full.join("\n") + "\n"));
      D.CASES.filter((c) => caseStars[c.id]).forEach((c) => lines.push("【案例】" + c.title + "\n" + c.sub + "\n"));
      D.IMAGES.filter((im) => imgStars[im.id]).forEach((im) => lines.push("【配图】" + im.title + "（" + im.file + ".webp）"));
      copyText(lines.join("\n"));
    }
    else if (act === "clear-stars") {
      if (confirm("确认清空全部收藏？此操作不可撤销。")) { stars = {}; copyStars = {}; imgStars = {}; caseStars = {}; caseDone = {}; persist(); render(); toast("收藏已清空"); }
    }
  });

  /* 案例清单勾选（详情页） */
  document.addEventListener("change", (e) => {
    const cb = e.target.closest('input[data-action="case-ck"]');
    if (!cb) return;
    const id = cb.dataset.id, i = cb.dataset.i;
    caseDone[id] = caseDone[id] || {};
    caseDone[id][i] = cb.checked;
    LS.set("caseDone", caseDone);
    const wrap = cb.closest(".ck-item");
    if (wrap) wrap.classList.toggle("is-done", cb.checked);
    const prog = document.querySelector(".cd-prog");
    if (prog) { const c = D.caseMap[id]; prog.textContent = Object.keys(caseDone[id]).filter((k) => caseDone[id][k]).length + "/" + c.checklist.length; }
  });

  /* 搜索框（桌面顶部、移动浮层） */
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      const inp = $("#topSearch"); if (inp) { e.preventDefault(); inp.focus(); }
    }
    if (e.key === "Escape") { closeModal(); closeSheet(); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "topSearch" && e.target.value.trim().length > 0) {
      /* 输入即跳搜索页，避免与列表页状态冲突 */
      clearTimeout(window._st); const v = e.target.value.trim();
      window._st = setTimeout(() => { location.hash = "#/search?q=" + encodeURIComponent(v); }, 380);
    }
    if (e.target.id === "sheetInput") { clearTimeout(window._st2); const v = e.target.value.trim(); window._st2 = setTimeout(() => { if (v) { closeSheet(); location.hash = "#/search?q=" + encodeURIComponent(v); } }, 380); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.id === "topSearch" && e.key === "Enter") { const v = e.target.value.trim(); if (v) location.hash = "#/search?q=" + encodeURIComponent(v); }
    if (e.target.id === "sheetInput" && e.key === "Enter") { const v = e.target.value.trim(); if (v) { closeSheet(); location.hash = "#/search?q=" + encodeURIComponent(v); } }
  });

  function openSheet() {
    const s = $("#searchSheet"); s.hidden = false;
    $("#sheetHot").innerHTML = `<div class="lb">大家都在找</div><div class="hs">${["节气营销", "淡季运营", "伴手礼", "围炉煮茶", "长桌宴", "亲子体验", "小红书标题", "老院子改造", "非遗"].map((k) => `<button type="button" data-sheet-q="${k}">${k}</button>`).join("")}</div>`;
    setTimeout(() => $("#sheetInput").focus(), 30);
  }
  function closeSheet() { $("#searchSheet").hidden = true; $("#sheetInput").value = ""; }
  $("#sheetClose").addEventListener("click", closeSheet);
  $("#searchSheet").addEventListener("click", (e) => { if (e.target === $("#searchSheet")) closeSheet(); const b = e.target.closest("[data-sheet-q]"); if (b) { closeSheet(); location.hash = "#/search?q=" + encodeURIComponent(b.dataset.sheetQ); } });
  $("#mSearch").addEventListener("click", openSheet);

  /* 主题 */
  function applyTheme() {
    const dark = theme === "dark" || (theme === "auto" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    const lbl = $("#themeLabel"); if (lbl) lbl.textContent = dark ? "浅色模式" : "深色模式";
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", dark ? "#131A15" : "#F2EDE0");
  }
  function toggleTheme() { const cur = document.documentElement.getAttribute("data-theme") === "dark"; theme = cur ? "light" : "dark"; LS.set("theme", theme); applyTheme(); }
  $("#themeBtn").addEventListener("click", toggleTheme);
  $("#mTheme").addEventListener("click", toggleTheme);

  window.addEventListener("hashchange", route);
  applyTheme();
  /* 先渲染一次（用本地示例数据兜底），再拉 feed.json 并重渲染：
     这样 file:// 直接打开也能正常看，部署到线上则自动切到真实抓取内容 */
  route();
  if (L && L.load) {
    L.load().then((ok) => {
      if (ok) {
        updateFootNote();
        render();
      }
    });
  }
  function updateFootNote() {
    const el = $(".side-foot .side-note span:last-child");
    if (!el) return;
    if (L && L.state && L.state.ok) {
      const p = (L.state.updatedAt || "").split(" ");
      el.textContent = "已接入自动更新 · 最近 " + ((p[0] || "").slice(5) + " " + (p[1] || "").slice(0, 5)) + " · 归档 " + L.state.archiveCount + " 条";
    }
  }
})();
