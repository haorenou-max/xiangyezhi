/* 乡野志 · 动态数据层
 * 读取 pipeline 生成的 data/feed.json，把真实归档内容并进 YX_DATA。
 * 读不到（file:// 直接打开、离线）时静默降级，站点照常用示例数据。
 *
 * 同时负责：
 *   1. 以真实时钟重算「日期 / 星期 / 今天」，替代写死的 12-18；
 *   2. 归档检索索引 YX_LIVE.index（全量历史，含未通过核验未发布的条目）；
 *   3. 信源分级 / 核验状态徽章文案。
 */
window.YX_LIVE = (function () {
  const D = window.YX_DATA;
  const pad = (n) => String(n).padStart(2, "0");

  const state = { ok: false, loading: true, updatedAt: "", date: "", archiveCount: 0, index: [], error: "" };

  /* ---------- 日期工具（以真实时钟为准） ---------- */
  function today() { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), wd: d.getDay() }; }

  /* 把 "MM-DD" 解析成「最近一次该日期」的 Date（跨年处理：若已过去超过 180 天则算下一年） */
  function resolveDate(mmdd) {
    const [m, dd] = String(mmdd).split("-").map(Number);
    const t = today();
    let y = t.y;
    let d = new Date(y, m - 1, dd);
    if (d.getTime() < new Date(y, t.m - 1, t.d).getTime() - 180 * 86400000) {
      y = t.y + 1; d = new Date(y, m - 1, dd);
    }
    return d;
  }

  /* 距某天还有几天（今天=0，已过=负数） */
  function daysBetween(mmdd) {
    const t = today();
    const base = new Date(t.y, t.m - 1, t.d).getTime();
    return Math.round((resolveDate(mmdd).getTime() - base) / 86400000);
  }

  function dateLabel(mmdd) { const [m, dd] = String(mmdd).split("-").map(Number); return m + "月" + dd + "日"; }
  function weekday(mmdd) { return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][resolveDate(mmdd).getDay()]; }

  /* ---------- 徽章文案 ---------- */
  const VERIFY = {
    official: { t: "官方", cls: "v-official", tip: "政府 / 机构 / 央媒原文，免在线核验" },
    verified: { t: "已核验", cls: "v-verified", tip: "多个独立平台交叉印证通过" },
    single_source: { t: "单一来源", cls: "v-single", tip: "仅一个来源，未取得其他平台印证" },
    unconfirmed: { t: "待核验", cls: "v-unacct", tip: "暂未找到其他来源，仅归档不外显" },
  };
  const TIER = {
    official: { t: "官方", cls: "t-official", tip: "政府 / 机构 / 央媒" },
    media: { t: "媒体", cls: "t-media", tip: "媒体信源" },
    industry: { t: "行业", cls: "t-industry", tip: "行业媒体" },
    search: { t: "发现", cls: "t-search", tip: "关键词发现后经多平台核验" },
    social: { t: "平台内容", cls: "t-social", tip: "小红书 / 抖音 / 点评等平台内容，经多平台核验后收录" },
    platform: { t: "热榜", cls: "t-platform", tip: "平台热榜命中" },
  };

  /* ---------- 数据合并 ---------- */
  function normalize(it) {
    // feed.json 字段 → 前端字段（与 data.js 保持同构）
    const body = (it.body && it.body.length) ? it.body.slice() : [it.sum || it.title];
    return {
      id: it.id, cat: it.cat || "wenhua", src: it.src || "乡野志", time: it.time || "00:00",
      date: it.date || "01-01", score: it.score || 0, pick: !!it.pick,
      title: it.title, sum: it.sum || it.title, why: it.why || "",
      quote: it.quote || it.title, tags: it.tags || [], body: body, hot: 0,
      _live: true, _tier: it.tier || "", _verify: it.verify || "",
      _evidence: it.evidence || [], _url: it.url || "", _fetchedAt: it.fetchedAt || "",
      _sourceId: it.source_id || "", _heat: it.heat || "",
    };
  }

  function merge(feed) {
    if (!feed || !feed.items) return;
    state.ok = true;
    state.updatedAt = feed.updatedAt || "";
    state.date = feed.date || "";
    state.archiveCount = feed.archiveCount || 0;
    state.index = feed.index || [];

    const seen = {};
    D.ITEMS.forEach((x) => { seen[x.id] = true; });
    const live = [];
    feed.items.forEach((it) => {
      if (seen[it.id]) return;
      seen[it.id] = true;
      const n = normalize(it);
      live.push(n);
      D.ITEMS.push(n);
      D.itemMap[n.id] = n;
    });
    // 按日期 + 时间排序：真实内容在前，示例内容保持原顺序打底
    D.ITEMS.sort((a, b) => {
      const ka = (a.date || "") + " " + (a.time || "");
      const kb = (b.date || "") + " " + (b.time || "");
      return kb.localeCompare(ka);
    });

    // 热榜：已发布内容按实用分补位（真实内容替代示例热度）
    const topHot = live.slice().sort((a, b) => b.score - a.score).slice(0, 10);
    if (topHot.length >= 3) {
      D.HOT = topHot.map((x, i) => ({ id: x.id, heat: 200 - i * 12, delta: 0, trend: [6, 7, 6.5, 8, 7.5, 9, 8.5], sub: "站内热度" }));
    }
  }

  function load() {
    return new Promise((resolve) => {
      if (!window.fetch) { state.loading = false; resolve(false); return; }
      const url = "data/feed.json?t=" + Date.now();
      fetch(url, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (j && j.items) merge(j); state.loading = false; resolve(state.ok); })
        .catch(() => { state.loading = false; state.error = "fetch_failed"; resolve(false); });
    });
  }

  /* ---------- 归档检索 ----------
   * 在 data/feed.json 的 index（全部历史入库条目，含未发布）里做关键词匹配。
   * - 支持空格分词（AND）
   * - 中文长词自动做 2-gram 切分（「乡村旅游」≈「乡村」+「村旅」+「旅游」），
   *   命中 60% 以上片段即算命中，按命中比例排序，避免整词匹配不到
   */
  function isCJK(s) { return /[\u4e00-\u9fa5]/.test(s); }

  function termMatcher(t) {
    if (t.length < 3 || !isCJK(t)) {
      return { test: (hay) => hay.indexOf(t) >= 0, w: 1 };
    }
    const grams = [];
    for (let i = 0; i < t.length - 1; i++) grams.push(t.slice(i, i + 2));
    const need = Math.max(1, Math.ceil(grams.length * 0.6));
    return {
      test: (hay) => {
        let hit = 0;
        for (let i = 0; i < grams.length; i++) if (hay.indexOf(grams[i]) >= 0) hit++;
        return hit >= need;
      },
      w: 0.6,
    };
  }

  function searchArchive(q, limit) {
    const kw = String(q || "").trim().toLowerCase();
    if (!kw || !state.index.length) return [];
    const terms = kw.split(/\s+/).filter(Boolean);
    const matchers = terms.map((t) => ({ raw: t, m: termMatcher(t) }));
    const out = [];
    for (let i = 0; i < state.index.length; i++) {
      const e = state.index[i];
      const hay = e.h || "";
      const title = (e.t || "").toLowerCase();
      const sum = (e.s || "").toLowerCase();
      const src = (e.src || "").toLowerCase();
      let ok = true, sc = 0;
      for (let k = 0; k < matchers.length; k++) {
        const t = matchers[k].raw, m = matchers[k].m;
        if (!m.test(hay)) { ok = false; break; }
        if (title.indexOf(t) >= 0) sc += 12;
        else if (m.test(title)) sc += 8 * m.w;
        if (sum.indexOf(t) >= 0) sc += 4;
        else if (m.test(sum)) sc += 2 * m.w;
        if (src.indexOf(t) >= 0) sc += 5;
      }
      if (!ok) continue;
      sc += (e.pub ? 3 : 0) + Math.min(20, (e.sc || 0) / 5);
      out.push({ e: e, sc: sc });
    }
    out.sort((a, b) => b.sc - a.sc);
    return out.slice(0, limit || 40).map((x) => x.e);
  }

  return {
    state, load, merge, searchArchive, today, resolveDate, daysBetween, dateLabel, weekday,
    VERIFY, TIER, normalize,
  };
})();
