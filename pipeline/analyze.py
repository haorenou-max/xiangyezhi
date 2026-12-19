#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
乡野志 · 分析层
- 去重（标题归一化签名 + 相似度）
- 分类（5 大业态）
- 实用分（主理人视角）
- 摘要 / 推荐理由 / 金句（规则式，不调大模型）
- 多平台交叉核验（非官方信源需 ≥2 个独立信号才可发布）
"""
import hashlib
import json
import re
from difflib import SequenceMatcher

CATS = [
    ("minsu", ["民宿", "客栈", "美宿", "院落", "入住", "房型", "旅居", "民宿管家", "住宿", "客房", "度假村", "树屋", "房车", "星空房", "农家院", "客房率"]),
    ("canyin", ["农家菜", "餐饮", "美食", "菜品", "长桌宴", "咖啡", "茶饮", "围炉", "小吃", "宴", "菜系", "餐", "农家乐", "村咖", "院子餐厅", "厨房", "灶", "下午茶", "烘焙", "烧烤", "火锅"]),
    ("nongte", ["农产品", "土特产", "伴手礼", "地理标志", "橄榄油", "茶叶", "蜂蜜", "山货", "柑橘", "稻米", "鲜销", "冷链", "电商", "农产品加工", "特产", "果园", "采摘", "助农", "带货", "红薯", "香菇", "腊肉", "米酒", "茶油"]),
    ("shouzuo", ["非遗", "手作", "工坊", "研学", "体验课", "扎染", "蓝染", "陶艺", "木作", "手工", "文创", "技艺", "传承人", "编织", "竹编", "造纸", "制茶", "剪纸", "染布", "体验馆"]),
    ("wenhua", ["村晚", "村BA", "村超", "民俗", "节庆", "传统村落", "古村", "博物馆", "图书馆", "历史", "诗会", "年货节", "文旅融合", "文化馆", "非遗展演", "古村落", "古镇", "乡愁", "村史", "庙会", "社火", "民歌", "戏曲"]),
]

# 主理人视角：越高越贴近「小店可直接借鉴」
OPERATOR_SIGNALS = [
    ("民宿", 0.6), ("农家乐", 0.6), ("餐饮", 0.5), ("小吃", 0.5), ("伴手礼", 0.6),
    ("农产品", 0.5), ("土特产", 0.5), ("非遗", 0.5), ("研学", 0.5), ("工坊", 0.5),
    ("体验", 0.4), ("乡村旅游", 0.6), ("乡村", 0.35), ("游客", 0.3), ("客流", 0.3),
    ("增收", 0.4), ("致富", 0.4), ("村集体", 0.35), ("主理人", 0.6), ("消费", 0.2),
    ("业态", 0.3), ("闲置", 0.35), ("改造", 0.35), ("运营", 0.35), ("品牌", 0.25),
    ("礼盒", 0.45), ("体验课", 0.5), ("讲师", 0.3), ("摊位", 0.3), ("赶集", 0.4),
    ("村集", 0.4), ("大集", 0.4), ("咖啡", 0.4), ("露营地", 0.45), ("露营", 0.4),
    ("民宿管家", 0.5), ("旅游厕所", 0.2), ("景区", 0.2), ("门票", 0.15),
    ("村咖", 0.6), ("小院", 0.5), ("院子", 0.45), ("村晚", 0.5), ("文旅", 0.3),
    ("文化馆", 0.2), ("传承人", 0.35), ("文创", 0.4), ("采摘", 0.45), ("农庄", 0.5),
    ("田园", 0.4), ("村史", 0.3), ("乡土", 0.35), ("村落", 0.4), ("古镇", 0.3),
    ("农家", 0.4), ("民宿主", 0.6), ("民宿经济", 0.6), ("农文旅", 0.6), ("研学旅行", 0.5),
    ("乡村旅游", 0.6), ("旅游消费", 0.35), ("节假日", 0.25), ("假期", 0.2), ("旅游", 0.25),
]

NOISE_SIGNALS = [
    ("习近平", -70), ("李强", -50), ("会见", -35), ("外交", -35), ("外交部", -35),
    ("军事", -40), ("国际锐评", -40), ("证监会", -40), ("省委全会", -25),
    ("人事", -35), ("任免", -40), ("条例", -12), ("管理办法", -8), ("世界杯", -30),
    ("召开", -12), ("举办", -8), ("开幕", -8), ("论坛", -10), ("年会", -10),
    ("会议", -10), ("部署", -12), ("印发", -14), ("通知", -12), ("名单", -12),
    ("规划", -6), ("报告", -6), ("聘任", -15), ("表彰", -12), ("评选", -8),
    ("理论", -18), ("研讨", -10), ("座谈", -10), ("视察", -20), ("考察", -8),
    ("会谈", -20), ("致信", -25), ("贺信", -25), ("指示", -18), ("批示", -18),
    ("讲话", -18), ("署名文章", -20), ("峰会", -12), ("博览会", -4), ("交易会", -6),
    ("文化节", -2), ("论坛", -10), ("税收", -12), ("消费税", -30), ("关税", -20),
]


def normalize_title(t):
    t = re.sub(r"\s+", "", t or "")
    t = re.sub(r"[，。！？、：；“”‘’（）()《》…—\-·|【】\[\]]", "", t)
    return t


def title_sig(t):
    return hashlib.md5(normalize_title(t).encode("utf-8")).hexdigest()[:16]


def similar(a, b):
    a, b = normalize_title(a), normalize_title(b)
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b).ratio()


# 政府/机构域名 → 视为官方信源（免在线核验，优先发布）
GOV_HOST_PAT = (".gov.cn", ".gov", "people.com.cn", "people.cn", "xinhuanet.com", "news.cn",
                "cctv.com", "chinanews.com", "chinadaily.com.cn", "gmw.cn", "ce.cn",
                "youth.cn", "cnr.cn", "mct.gov.cn", "moa.gov.cn", "china.com.cn", "china.org.cn")


# 本地生活 / 内容平台域名 → 归为 social（平台内容，非新闻媒体，需核验后才发布）
SOCIAL_HOST_PAT = ("xiaohongshu.com", "xhslink.com", "douyin.com", "iesdouyin.com",
                   "kuaishou.com", "gifshow.com", "dianping.com", "meituan.com", "amap.com")

# 平台 UGC 噪声词：账号主页 / 问答碎片 / 小说剧情号（不是可读内容，不进库）
_SOCIAL_NOISE = ("的主页", "官方号", "认证账号", "商家认证", "叫什么", "是什么梗",
                 "怎么使用", "位置在哪", "在哪个", "婚前", "重生", "穿越", "霸总")


def tier_by_host(host, base_tier):
    """落地域名是政府/机构/央媒 → 升为 official；是小红书/抖音/点评/美团等平台 → 归为 social；
    否则保留原 tier。"""
    h = (host or "").lower().replace("www.", "")
    if not h:
        return base_tier
    for p in GOV_HOST_PAT:
        if h == p.lstrip(".") or h.endswith(p if p.startswith(".") else "." + p) or p.lstrip(".") in h:
            return "official"
    for p in SOCIAL_HOST_PAT:
        if h == p or h.endswith("." + p):
            return "social"
    return base_tier


def guess_cat(text):
    best, score = "wenhua", 0
    for key, words in CATS:
        s = sum(text.count(w) for w in words)
        if s > score:
            best, score = key, s
    if score == 0:
        return "wenhua", 0
    return best, score


def keyword_hits(text, keywords):
    return [k for k in keywords if k in text]


def operator_score(title, snippet, keywords, tier=None, verify=None):
    """
    主理人实用分（0-99）：基准分 + 相关性 + 可操作性 + 信源核验 + 关键词，再减去宏观噪声
    基准 42 表示「一条被核验过的乡村文旅信息」的起步分；
    真正贴近小店经营的条目可以靠信号累加到 80+，纯会议通稿会被噪声扣到 20 以下。
    """
    text = (title or "") + " " + (snippet or "")
    rel_hits = sum(1 for w, _ in OPERATOR_SIGNALS if w in text)

    rel = min(28, rel_hits * 7)

    KW_ACTION = ["改造", "运营", "增收", "定价", "引流", "获客", "复购", "体验", "礼盒",
                 "包装", "场景", "私域", "社群", "套餐", "预约", "会员", "直播", "短视频", "研学",
                 "工坊", "文创", "非遗", "示范", "案例", "经验", "做法", "模式", "试点", "销售",
                 "客单", "入住率", "客流", "消费券", "集市", "村集", "露营", "玩法", "主理人",
                 "带村民", "改造", "爆火", "生意", "赚钱", "营收", "回本"]
    act = min(22, sum(1 for w in KW_ACTION if w in text) * 6)

    trust = {"official": 8, "verified": 12, "single_source": 3, "unconfirmed": 0}.get(verify or "", 2)
    if tier == "industry":
        trust += 2
    if tier in ("search", "social"):
        trust += 1
    trust = min(trust, 12)

    kw_part = min(10, len(keyword_hits(text, keywords)) * 4)

    penalty = 0
    for w, v in NOISE_SIGNALS:
        if w in text:
            penalty += v
    penalty = max(penalty, -45)

    score = 42 + rel + act + trust + kw_part + penalty
    return max(0, min(99, round(score)))


def make_summary(title, snippet):
    s = re.sub(r"\s+", " ", snippet or "").strip()
    # 摘要与标题几乎相同（或只是标题的截断）→ 视为没有摘要，用标题兜底
    if not s or len(s) < 24 or normalize_title(s)[:24] == normalize_title(title)[:24]:
        return title
    s = s[:150].rstrip("，。、；") + ("…" if len(s) > 150 else "")
    return s


def make_why(title, cat, score):
    cat_name = dict((k, n) for k, n, _ in [(c[0], c[1], c[2]) for c in [(x[0], "民宿美宿" if x[0] == "minsu" else "乡野餐饮" if x[0] == "canyin" else "农特产品" if x[0] == "nongte" else "手作体验" if x[0] == "shouzuo" else "在地文化", x[1]) for x in CATS]]).get(cat, "乡村文旅")
    templates = {
        "minsu": "涉及民宿经营的一线做法，可对照自己门店的房型、服务或获客方式参考。",
        "canyin": "和乡村餐饮的场景、菜品、客单相关，适合拿来调整菜单和体验设计。",
        "nongte": "跟农产品变现和伴手礼有关，可参考其定价、包装与销售路径。",
        "shouzuo": "手作体验与研学类内容，适合设计体验课或工坊项目时参考。",
        "wenhua": "在地文化与节庆玩法，可用来做选题、活动策划和内容素材。",
    }
    if score >= 85:
        return "【优先看】" + templates.get(cat, templates["wenhua"])
    return templates.get(cat, templates["wenhua"])


def make_tags(title, snippet, cat):
    text = title + " " + (snippet or "")
    pool = ["民宿改造", "淡季运营", "内容种草", "小红书", "短视频", "节气营销", "IP打造", "伴手礼",
            "亲子体验", "引流获客", "非遗", "社群运营", "私域", "套餐设计", "场景营造", "文化赋能",
            "低成本改造", "政策", "示范案例", "乡村运营"]
    hit = [t for t in pool if t in text]
    if not hit:
        hit = [{"minsu": "民宿改造", "canyin": "场景营造", "nongte": "伴手礼", "shouzuo": "非遗", "wenhua": "文化赋能"}[cat]]
    return hit[:3]


# ---------------- 交叉核验 ----------------
_EVENT_KWS = ["乡村", "民宿", "文旅", "非遗", "农业", "农民", "旅游", "农产品", "村",
              "农家", "伴手礼", "土特产", "露营", "研学", "工坊", "村咖", "主理人",
              "振兴", "古镇", "采摘", "体验", "共富"]


def _ev_host(item):
    """取条目的落地站点域名：优先 media_host，其次从 url 解析。"""
    h = item.get("media_host") or ""
    if not h:
        u = item.get("url") or ""
        if "://" in u:
            try:
                h = re.sub(r"^www\.", "", re.sub(r"^https?://", "", u).split("/")[0].lower())
            except Exception:  # noqa: BLE001
                h = ""
    return h


def _ev_entity(item):
    """独立平台实体：有域名按平台族归一，没域名（热榜/站内）退化用 source_id。"""
    h = _ev_host(item)
    if not h:
        return "src:" + (item.get("source_id") or "")
    try:
        import verify as V
        if V._is_bad_host(h):
            return ""
        return V._platform_of(h)
    except Exception:  # noqa: BLE001
        return h


def _ev_strong(item):
    h = _ev_host(item)
    if not h:
        return False
    try:
        import verify as V
        return V._is_strong(h)
    except Exception:  # noqa: BLE001
        return False


def _skip_hist(other):
    return other.get("source_id") == "__hist__"


def is_same_event(a, b):
    """两条标题是否在说同一件事：高相似，或中等相似且关键词重叠较多。"""
    sim = similar(a, b)
    if sim >= 0.62:
        return True
    if sim >= 0.4:
        k1 = set(keyword_hits(a, _EVENT_KWS))
        k2 = set(keyword_hits(b, _EVENT_KWS))
        if len(k1 & k2) >= 2:
            return True
    return False


def cross_check(candidate, pool):
    """
    站内/跨源交叉核验：同一批次里有多少个独立平台在讲同一件事。
    返回 (status, evidence[])
      status: official / verified / single_source / unconfirmed
    evidence 里每条带 {source, platform, strong, tier, url, title?}
    """
    own_ent = _ev_entity(candidate)
    own_strong = _ev_strong(candidate)
    ev = [{
        "source": _ev_host(candidate) or candidate["source_name"],
        "platform": own_ent or candidate["source_name"],
        "strong": own_strong,
        "tier": candidate.get("tier"),
        "via": "direct",
        "url": candidate.get("url", ""),
    }]
    if candidate.get("tier") == "official":
        return "official", ev

    title = candidate["title"]
    seen = {own_ent} if own_ent else set()
    for other in pool:
        if other.get("url") and other.get("url") == candidate.get("url"):
            continue
        if not is_same_event(title, other.get("title", "")):
            continue
        ent = _ev_entity(other)
        if not ent:
            continue
        if ent in seen:
            # 同平台但对方是强来源（如地方号被央媒转载），可作补强证据
            if _ev_strong(other) and not own_strong:
                ev.append({
                    "source": _ev_host(other) or other.get("source_name", ""),
                    "platform": ent, "strong": True, "tier": other.get("tier"),
                    "via": "cross", "url": other.get("url", ""),
                })
            continue
        seen.add(ent)
        ev.append({
            "source": _ev_host(other) or other.get("source_name", ""),
            "platform": ent, "strong": _ev_strong(other), "tier": other.get("tier"),
            "via": "cross", "url": other.get("url", ""),
        })

    n = len(seen)
    strong = any(e["strong"] for e in ev)
    if n >= 2 and strong:
        return "verified", ev
    if n >= 3:
        return "verified", ev
    if n >= 1:
        return "single_source", ev
    return "unconfirmed", ev


def analyze(candidates, existing_titles=None, keywords=None, cross=None):
    """
    candidates: crawl 输出
    返回 dict: items(新增/更新), duplicates(过滤), stats
    """
    keywords = keywords or []
    existing_titles = existing_titles or []
    pool = list(candidates) + [{"title": t, "source_id": "__hist__", "tier": "media", "source_name": "历史库", "url": ""} for t in existing_titles]
    out, dups = [], []
    seen = set()
    for c in candidates:
        title = c["title"]
        sig = title_sig(title)
        if sig in seen:
            dups.append({"title": title, "reason": "duplicate_signature", "source": c["source_name"]})
            continue
        # 与主库标题高度相似 → 视为重复
        if any(similar(title, t) >= 0.86 for t in existing_titles):
            dups.append({"title": title, "reason": "duplicate_existing", "source": c["source_name"]})
            continue
        # 同批次里已有「同一事件」的条目 → 合并（保留来源更权威/分更高的一条，另一条记为佐证）
        dup_of = None
        for prev in out:
            if is_same_event(title, prev["title"]):
                dup_of = prev
                break
        if dup_of is not None:
            ev2 = dup_of.setdefault("evidence", [])
            ent = _ev_entity(c)
            if ent and not any(e.get("platform") == ent for e in ev2):
                ev2.append({
                    "source": _ev_host(c) or c.get("source_name", ""), "platform": ent,
                    "strong": _ev_strong(c), "tier": c.get("tier"), "via": "cross",
                    "url": c.get("url", ""),
                })
            # 更强来源覆盖主条目
            if (c.get("tier") == "official" and dup_of.get("tier") != "official") or \
               (c.get("tier") == dup_of.get("tier") and (c.get("weight") or 0) > (dup_of.get("weight") or 0)):
                dup_of["url"] = c.get("url", dup_of.get("url"))
                dup_of["source_name"] = c["source_name"]
                dup_of["source_id"] = c["source_id"]
                dup_of["tier"] = c.get("tier")
                dup_of["media_host"] = c.get("media_host") or dup_of.get("media_host", "")
            dups.append({"title": title, "reason": "duplicate_event", "source": c["source_name"],
                         "merged_into": dup_of["title"]})
            continue
        seen.add(sig)
        text = title + " " + (c.get("snippet") or "")
        cat, cat_score = guess_cat(text)
        # 落地域名是政府/机构/央媒 → 按官方信源处理（政府、机构号优先）
        eff_tier = tier_by_host(c.get("media_host") or _ev_host(c), c.get("tier"))
        c["tier"] = eff_tier
        status, evidence = cross_check(c, pool)
        score = operator_score(title, c.get("snippet", ""), keywords, c.get("tier"), status)
        # 相关性门槛：没有任何乡村/文旅/小店经营信号，且不属于已标注的搜索发现类，直接判为无关
        rel_hits = sum(1 for w, _ in OPERATOR_SIGNALS if w in text)
        # 所有信源（含 search 发现）都必须有乡村/文旅/小店经营信号才进库
        if rel_hits == 0 and c.get("tier") == "platform":
            dups.append({"title": title, "reason": "irrelevant_hot", "source": c["source_name"]})
            continue
        if rel_hits == 0:
            dups.append({"title": title, "reason": "irrelevant", "source": c["source_name"]})
            continue
        # 平台 UGC 噪声：账号主页、问答型碎片、小说剧情号 —— 即使带信号词也不是可读内容
        if c.get("tier") == "social":
            nt = title or ""
            if len(nt) < 9 or any(w in nt for w in _SOCIAL_NOISE):
                dups.append({"title": title, "reason": "ugc_noise", "source": c["source_name"]})
                continue
        # search 发现类与平台内容都需至少 2 个经营信号（或命中关键词），但平台内容已先过上面的 _SOCIAL_NOISE
        if c.get("tier") in ("search", "social") and rel_hits < 2 and not keyword_hits(title, keywords):
            dups.append({"title": title, "reason": "weak_signal", "source": c["source_name"]})
            continue
        # 平台内容（点评/小红书等 UGC）时效性差：带日期且早于 180 天的老攻略不入库
        if c.get("tier") == "social" and c.get("date"):
            try:
                from datetime import date as _d, timedelta as _td
                y, m, dd = [int(x) for x in c["date"].split("-")]
                if _d(y, m, dd) < _d.today() - _td(days=180):
                    dups.append({"title": title, "reason": "stale_social", "source": c["source_name"]})
                    continue
            except Exception:  # noqa: BLE001
                pass
        out.append({
            "title": title.strip(),
            "url": c.get("landing_url") or c.get("url", ""),
            "source_id": c["source_id"],
            "source_name": c["source_name"],
            "tier": c["tier"],
            "weight": c.get("weight") or 0,
            "media_host": c.get("media_host") or "",
            "date": c.get("date") or "",
            "snippet": (c.get("snippet") or "")[:300],
            "heat": c.get("heat") or "",
            "cat": cat,
            "score": score,
            "sum": make_summary(title, c.get("snippet", "")),
            "why": make_why(title, cat, score),
            "tags": make_tags(title, c.get("snippet", ""), cat),
            "verify": status,
            "evidence": evidence,
            "sig": sig,
        })
    # 热榜过滤：与乡村/文旅无关的平台热榜不进库（只保留命中关键词或高分的）
    kept = []
    for it in out:
        if it["source_id"].startswith(("baidu", "toutiao", "douyin", "kuaishou")):
            if not keyword_hits(it["title"], keywords) and it["score"] < 60:
                dups.append({"title": it["title"], "reason": "irrelevant_hot", "source": it["source_name"]})
                continue
        kept.append(it)
    return {"items": kept, "duplicates": dups}
