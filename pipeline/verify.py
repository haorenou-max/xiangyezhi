#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
乡野志 · 多平台交叉核验
对非官方来源的条目，用多个独立通道查证它是否被其他平台报道：
  通道 A：Google News RSS（权威媒体聚合，返回 <source> 域名）
  通道 B：头条搜索（覆盖门户/地方媒体/政务号，结果卡片带真实落地页 URL）
  通道 C：同批次多信源标题相似度（站内交叉，由 analyze.cross_check 负责）

判定（去掉自身平台、去掉同集团重复平台后）：
  verified      ≥2 个独立平台 且至少 1 个强来源（政府/央媒/报业）
                或 ≥3 个独立平台
  single_source 仅 1 个独立平台
  unconfirmed   查无其他来源
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
from difflib import SequenceMatcher

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE_PATH = os.path.join(ROOT, "data", "verify-cache.json")
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")

# 绝不作为证据的站点：搜索/聚合/文库/UGC 洗稿/可疑域名
BAD_HOST_PAT = ("so.com", "360.cn", "360kan.com", "rmchong", "rmseci", "rmch", "szvlat",
                "meipian.cn", "renrendoc", "zk71", "book118", "doc88", "douban", "mypinpai",
                "zhihu.com", "baijiahao", "toutiao.com", "douyin.com", "xiaohongshu",
                "google.com", "news.google.com", "bing.com", "baidu.com", "sogou.com",
                "toutiaoimg", "zlink.toutiao.com")

# 平台归并：同一集团只算 1 个平台信号
PLATFORM_FAMILY = [
    ("sina", ["sina.com.cn", "sina.cn", "weibo.com"]),
    ("sohu", ["sohu.com"]),
    ("163", ["163.com", "126.com"]),
    ("qq", ["qq.com"]),
    ("ifeng", ["ifeng.com"]),
    ("thepaper", ["thepaper.cn"]),
    ("baidu", ["baidu.com"]),
    ("cnr", ["cnr.cn"]),
    ("people", ["people.com.cn", "people.cn"]),
    ("xinhua", ["news.cn", "xinhuanet.com"]),
    ("chinanews", ["chinanews.com", "chinanews.com.cn"]),
    ("cctv", ["cctv.com", "cntv.cn", "cctv.cn"]),
    ("chinadaily", ["chinadaily.com.cn"]),
    ("gmw", ["gmw.cn"]),
    ("ce", ["ce.cn"]),
    ("youth", ["youth.cn"]),
    ("farmer", ["farmer.com.cn"]),
    ("workercn", ["workercn.cn"]),
    ("xhs", ["xiaohongshu.com", "xhslink.com"]),
    ("douyin", ["douyin.com", "iesdouyin.com"]),
    ("kuaishou", ["kuaishou.com", "gifshow.com"]),
    ("dianping", ["dianping.com", "meituan.com"]),
    ("amap", ["amap.com", "autonavi.com"]),
]

STRONG_PAT = ("people.com.cn", "people.cn", "news.cn", "xinhuanet", "cnr.cn", "cctv.com",
              "cctv.cn", "chinanews", "chinadaily", "gmw.cn", "ce.cn", "youth.cn",
              "mct.gov.cn", "moa.gov.cn", "gov.cn", "china.com.cn", "china.org.cn",
              "workercn.cn", "farmer.com.cn", "thepaper.cn")


def _host(u):
    try:
        h = urllib.parse.urlparse(u or "").hostname or ""
        return re.sub(r"^www\.", "", h.lower())
    except Exception:  # noqa: BLE001
        return ""


def _sim(a, b):
    a = re.sub(r"[^\u4e00-\u9fa5a-zA-Z0-9]", "", a or "")
    b = re.sub(r"[^\u4e00-\u9fa5a-zA-Z0-9]", "", b or "")
    if not a or not b:
        return 0.0
    return SequenceMatcher(None, a, b).ratio()


def _is_bad_host(d):
    if not d:
        return True
    if any(b in d for b in BAD_HOST_PAT):
        return True
    parts = d.split(".")
    if any(len(p) >= 14 and not p.isalpha() for p in parts):
        return True
    if parts[-1] not in ("cn", "com", "net", "org", "gov", "edu", "info", "tv", "hk"):
        return True
    return False


def _platform_of(host):
    h = re.sub(r"^www\.", "", (host or "").lower())
    for fam, sufs in PLATFORM_FAMILY:
        for s in sufs:
            if h == s or h.endswith("." + s):
                return fam
    return h


def _is_strong(d):
    if _is_bad_host(d):
        return False
    if d.endswith(".gov.cn") or d.endswith(".edu.cn") or d.endswith(".org.cn"):
        return True
    return any(p in d for p in STRONG_PAT)


def _get(url, timeout=14):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
        for enc in ("utf-8", "gb18030", "gbk"):
            try:
                return raw.decode(enc)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", "ignore")
    except Exception:  # noqa: BLE001
        return ""


def _query_keys(title):
    """从标题里抽一组检索词：优先保留实词，去掉虚词与标点。"""
    t = re.sub(r"[^\u4e00-\u9fa5a-zA-Z0-9]", " ", title or "")
    t = re.sub(r"\s+", " ", t).strip()
    return t


# ---------------- 通道 A：Google News RSS ----------------
def channel_google_news(title):
    """用标题核心词（前 14 字）搜 Google News，返回命中条目。"""
    q = _query_keys(title)[:22].strip()
    if len(q) < 4:
        return []
    url = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(q) +
           "&hl=zh-CN&gl=CN&ceid=CN:zh-Hans")
    xml = _get(url)
    if not xml:
        return []
    out = []
    for m in re.finditer(r"<item>(.*?)</item>", xml, re.S):
        b = m.group(1)
        t = re.search(r"<title>(.*?)</title>", b, re.S)
        s = re.search(r'<source[^>]*url="([^"]+)"[^>]*>(.*?)</source>', b, re.S)
        if not t or not s:
            continue
        tt = re.sub(r"<[^>]+>", "", t.group(1)).replace("&amp;", "&")
        tt2 = re.sub(r"\s*-\s*[^-]{2,24}$", "", tt)
        if _sim(title, tt2) < 0.38 and _sim(title, tt) < 0.38:
            continue
        host = _host(s.group(1))
        if not host:
            continue
        out.append({"host": host, "url": s.group(1), "title": tt, "via": "google_news"})
    return out


# ---------------- 通道 B：头条搜索 ----------------
def _read_tt_card(seg):
    """从一段 HTML 中读出 (title, url, source_text)。"""
    title, url, src = "", "", ""
    for m in re.finditer(r'cr-params="([^"]*)"', seg):
        try:
            d = json.loads(html_unescape(m.group(1)))
        except Exception:  # noqa: BLE001
            continue
        t = (d.get("title") or "").strip()
        if len(t) > 5:
            title = t
            break
    for m in re.finditer(r'preload-67="([^"]*)"', seg):
        try:
            d = json.loads(html_unescape(m.group(1)))
        except Exception:  # noqa: BLE001
            continue
        hs = (d.get("web_content") or {}).get("html") or []
        if hs:
            url = hs[0]
            break
    if not url:
        m2 = re.search(r'h5_url%3D([^&"]+)', seg)
        if m2:
            url = urllib.parse.unquote(urllib.parse.unquote(m2.group(1)))
    sm = re.search(r'l-source-text[^>]*>(.*?)<', seg, re.S)
    if sm:
        src = re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", sm.group(1)))
    return title, url, src


def html_unescape(s):
    return (s.replace("&quot;", '"').replace("&#x3D;", "=")
             .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
             .replace("&#39;", "'").replace("&nbsp;", " "))


def channel_toutiao(title):
    """头条搜索：卡片式结果，取真实落地页域名作为独立平台证据。"""
    q = _query_keys(title)
    q = q[:40] or title[:40]
    if len(q) < 6:
        return []
    html = _get("https://so.toutiao.com/search/?keyword=" + urllib.parse.quote(q), timeout=20)
    if not html or "data-test-card-id" not in html:
        return []
    starts = [m.start() for m in re.finditer(r'data-test-card-id="', html)]
    out, seen = [], set()
    for i, s in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else min(len(html), s + 12000)
        seg = html[max(0, s - 3500):min(end, s + 12000)]
        tt, u, src = _read_tt_card(seg)
        tt = re.sub(r"\s+", " ", tt).strip(" _|")
        if not u:
            continue
        host = _host(u)
        if not host:
            continue
        if len(tt) < 5:
            continue
        # 去掉头条号/搜狐号等聚合页的站点归属判断交给 host
        if _sim(title, tt) < 0.38:
            # 有些卡片标题被空格切开，再给一次归一化后的比对
            if _sim(re.sub(r"\s+", "", title), re.sub(r"\s+", "", tt)) < 0.38:
                continue
        if host in seen:
            continue
        seen.add(host)
        out.append({"host": host, "url": u, "title": tt, "src": src, "via": "toutiao"})
    return out


# ---------------- 缓存 ----------------
CFG_PATH = os.path.join(HERE, "config.json")
DEFAULT_TTL_DAYS = 14


def _cache_ttl_days():
    """从 config.json 的 cross_check.cache_ttl_days 读缓存有效期（天），读不到用默认值。"""
    try:
        with open(CFG_PATH, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        v = (cfg.get("cross_check") or {}).get("cache_ttl_days", DEFAULT_TTL_DAYS)
        return float(v)
    except Exception:  # noqa: BLE001
        return float(DEFAULT_TTL_DAYS)


def _cache_expired(rec, ttl_days, now=None):
    """缓存记录是否已超过 TTL；无 at 字段的旧记录视为过期（强制重查）。"""
    at = (rec or {}).get("at")
    if not at:
        return True
    try:
        ts = time.mktime(time.strptime(at, "%Y-%m-%d %H:%M:%S"))
    except Exception:  # noqa: BLE001
        return True
    now = now if now is not None else time.time()
    return (now - ts) > ttl_days * 86400


def _load_cache(prune=True, write=True):
    if os.path.exists(CACHE_PATH):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                cache = json.load(f)
        except Exception:  # noqa: BLE001
            return {}
        if prune:
            ttl = _cache_ttl_days()
            now = time.time()
            kept = {k: v for k, v in cache.items() if not _cache_expired(v, ttl, now)}
            if len(kept) != len(cache):
                # 过期条目丢弃，下次核验会重新查询并写入新的 at；同时落盘，避免每次都重新裁剪
                if write:
                    try:
                        _save_cache(kept)
                    except Exception:  # noqa: BLE001
                        pass
                return kept
        return cache
    return {}


def _save_cache(c):
    os.makedirs(os.path.dirname(CACHE_PATH), exist_ok=True)
    tmp = CACHE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(c, f, ensure_ascii=False, indent=0)
    os.replace(tmp, CACHE_PATH)


CHANNELS = [("google_news", channel_google_news), ("toutiao", channel_toutiao)]


def verify_item(item, cache=None, own_host="", use_cache=True, log=None, sleep=1.0, own_families=None,
                save=True):
    """返回 (verify, evidence, cache_hit)。

    own_families: 条目标题已经出现过的独立平台集合（站内交叉结果，如 {"sina","gov.cn"}），
    最终判定时与在线证据合并计数：站内 1 个 + 在线 1 个 = 2 个独立平台。
    """
    cache = cache if cache is not None else _load_cache()
    key = item.get("sig") or re.sub(r"\s+", "", item["title"])[:40]
    ttl = _cache_ttl_days()
    if use_cache and key in cache:
        r = cache[key]
        if not _cache_expired(r, ttl):
            return r["verify"], r["evidence"], True
        # 过期缓存：删除后重查
        cache.pop(key, None)

    ev = []
    seen_fam = set(own_families or [])
    if own_host and not own_families:
        seen_fam.add(_platform_of(own_host))
    for cname, fn in CHANNELS:
        try:
            res = fn(item["title"])
        except Exception:  # noqa: BLE001
            res = []
        for r in res:
            h = r["host"]
            if _is_bad_host(h):
                continue
            fam = _platform_of(h)
            # 自身平台、同一集团不再重复计票（强来源转载除外）
            if fam in seen_fam and not _is_strong(h):
                continue
            if fam in {e["platform"] for e in ev}:
                continue
            seen_fam.add(fam)
            ev.append({"source": h, "platform": fam, "strong": _is_strong(h),
                       "via": r["via"], "url": r["url"], "title": r["title"]})
        time.sleep(sleep)

    n = len(seen_fam)
    strong = any(e["strong"] for e in ev)
    if n >= 2 and strong:
        v = "verified"
    elif n >= 3:
        v = "verified"
    elif n >= 2:
        v = "single_source"
    elif n >= 1:
        v = "single_source"
    else:
        v = "unconfirmed"

    if use_cache:
        cache[key] = {"verify": v, "evidence": ev, "at": time.strftime("%Y-%m-%d %H:%M:%S")}
        if save:
            _save_cache(cache)
    if log:
        print("   %-13s %-2d %s" % (v, n, item["title"][:36]))
    return v, ev, False


if __name__ == "__main__":
    import sys
    for t in sys.argv[1:] or ["村咖主理人台州帮村民带货不赚差价"]:
        print(t)
        for cname, fn in CHANNELS:
            rs = fn(t)
            print("  [%s] %d" % (cname, len(rs)))
            for r in rs[:5]:
                print("     ", r["host"], "|", r["title"][:40])
