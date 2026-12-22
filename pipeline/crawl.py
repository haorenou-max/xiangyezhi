#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
乡野志 · 抓取层
- 读取 pipeline/config.json
- 抓取官方 / 媒体 / 行业 / 平台热榜信源
- 输出候选条目（不写库）
"""
import email.utils
import json
import os
import re
import ssl
import time
import urllib.parse
import urllib.request
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")
HEADERS = {"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9",
           "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8"}
_NO_VERIFY = ssl.create_default_context()
_NO_VERIFY.check_hostname = False
_NO_VERIFY.verify_mode = ssl.CERT_NONE


def load_config():
    with open(os.path.join(HERE, "config.json"), "r", encoding="utf-8") as f:
        return json.load(f)


def _decode_raw(raw):
    for enc in ("utf-8", "gb18030", "gbk"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "ignore")


def _is_ssl_cert_error(e):
    """urllib 会把 SSLError 包进 URLError.reason，这里统一识别证书校验失败"""
    reason = getattr(e, "reason", e)
    return isinstance(reason, ssl.SSLError) or "CERTIFICATE_VERIFY_FAILED" in str(e)


def http_get(url, timeout=15, retries=2, backoff=2.0):
    """GET 文本。SSL 证书校验失败（部分行业站证书链不全）时降级为不校验重试。
    只做读取，不提交任何数据。"""
    last = None
    for i in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
            return _decode_raw(raw)
        except Exception as e:  # noqa: BLE001
            last = e
            if _is_ssl_cert_error(e):  # 证书链问题：不校验证书再试
                try:
                    req = urllib.request.Request(url, headers=HEADERS)
                    with urllib.request.urlopen(req, timeout=timeout, context=_NO_VERIFY) as r:
                        raw = r.read()
                    return _decode_raw(raw)
                except Exception as e2:  # noqa: BLE001
                    last = e2
        if i < retries:
            time.sleep(backoff * (i + 1))
    return None


# 前端模板占位符：Vue/Handlebars 等未渲染的 {{x}}、${x}、<%= x %>（抓到说明页面是 JS 渲染的空壳）
_TPL_RE = re.compile(r"\{\{[^{}]{1,40}\}\}|\$\{[^{}]{1,40}\}|<%=[^%]{1,40}%>")
# 页面 chrome（版权/分享栏/编辑信息/纠错按钮），不属于正文
_CHROME_RE = re.compile(
    r"(【原创】)?未经正式授权严禁转载.*$|侵权必究|收藏\s*微信\s*微博\s*QQ空间|分享到[:：].*$"
    r"|责任编辑[:：][^\s]*|编辑邮箱[:：][^\s]*|【纠错】|点击进入专题|扫码关注|长按识别")


def _looks_like_template(txt):
    """正文是否其实是未渲染的模板：出现 ≥2 个占位符，或 1 个占位符且整体很短。"""
    if not txt:
        return False
    n = len(_TPL_RE.findall(txt))
    return n >= 2 or (n >= 1 and len(txt) < 90)


def clean_text(s):
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", "", s)
    s = (s.replace("&nbsp;", " ").replace("&amp;", "&").replace("&quot;", '"')
          .replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">"))
    # 常见 HTML 实体（编辑器的全角空格等）
    s = re.sub(r"&(?:emsp|ensp|thinsp|zwnj|nbsp|#8194|#8195|#160);", " ", s)
    s = re.sub(r"&[a-zA-Z]{2,8};", " ", s)
    s = re.sub(r"&#\d{2,5};", " ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def parse_date(s):
    """从字符串中抽出 2026-12-18 或 20261218，失败返回空串。
    同时兼容 RSS 的 RFC-822 日期（Fri, 18 Dec 2026 13:09:00 +0000）。"""
    if not s:
        return ""
    m = re.search(r"(20\d{2})[-/]?(\d{2})[-/]?(\d{2})", s)
    if m:
        return "%s-%s-%s" % (m.group(1), m.group(2), m.group(3))
    try:
        dt = email.utils.parsedate_to_datetime(s.strip())
        return dt.strftime("%Y-%m-%d")
    except Exception:  # noqa: BLE001
        pass
    # 兜底：18 Dec 2026
    m = re.search(r"(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(20\d{2})", s)
    if m:
        months = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
                  "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}
        mm = months.get(m.group(2).lower()[:3])
        if mm:
            return "%s-%02d-%02d" % (m.group(3), mm, int(m.group(1)))
    return ""


def abs_url(base, href):
    if not href:
        return ""
    if href.startswith("http"):
        return href
    return urllib.parse.urljoin(base, href)


def keyword_hit(title, keywords):
    """标题命中的关键词数量（用于筛选相关性）"""
    n = 0
    for k in keywords:
        if k in title:
            n += 1
    return n


def fetch_html_source(src, cfg):
    html = http_get(src["url"])
    if not html:
        return [], "http_error"
    # 个别站点返回的 HTML 被套在 JSON 字符串里（href=\"https:\/\/...\"），先反转义
    if src.get("pre_unescape"):
        html = html.replace("\\/", "/").replace('\\"', '"')
    p = src.get("parse") or {}
    pat = p.get("item")
    if not pat:
        return [], "no_pattern"
    tg = int(p.get("titleGroup", 2)) - 1
    lg = int(p.get("linkGroup", 1)) - 1
    dp = p.get("datePattern") or ""
    flags = re.S if p.get("dotall") else 0
    out = []
    seen = set()
    for m in re.finditer(pat, html, flags):
        try:
            title = clean_text(m.group(tg + 1))
            link = abs_url(src["url"], m.group(lg + 1))
        except Exception:  # noqa: BLE001
            continue
        if len(title) < 6 or not link.startswith("http"):
            continue
        if link in seen:
            continue
        seen.add(link)
        date = ""
        if dp:
            dm = re.search(dp, link)
            if dm:
                g = [x for x in dm.groups() if x]
                if len(g) >= 3:
                    date = "%s-%s-%s" % (g[0], g[1], g[2])
                elif len(g) == 2:
                    date = "%s-%s" % (g[0], g[1])
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": src["tier"],
            "weight": src.get("weight", 50), "title": title, "url": link,
            "date": date, "snippet": "",
        })
        if len(out) >= src.get("limit", 20):
            break
    # 正文摘要：只对官方/媒体源补抓，且受 snippet_limit 限制条数，避免拖慢整轮
    if out and src.get("fetch_snippet", src.get("tier") == "industry"):
        limit_n = int(src.get("snippet_limit", 6))
        for it in out[:limit_n]:
            s = fetch_article_snippet(it["url"])
            if s:
                it["snippet"] = s
            time.sleep(0.25)
    return out, "ok"


# 正文抽取用的噪声片段：导航、版权、分享、推荐位
_PAGE_NOISE = ("版权", "备案", "主办单位", "承办单位", "联系我们", "网站地图", "访问量",
               "分享到", "扫一扫", "上一篇", "下一篇", "ICP", "公网安备", "登录", "注册",
               "首页", "关于我们", "广告服务", "举报", "隐私", "用户协议", "客户端下载")
_PAGE_NOISE_RE = re.compile(r"(版权所有|All Rights Reserved|京ICP备|沪ICP备|粤ICP备|)")

# 站点自定义正文容器（命中即优先取）
_ARTICLE_BOX = {
    "mct.gov.cn": r'<div[^>]*class="[^"]*TRS_Editor[^"]*"[^>]*>(.*?)</div>\s*<div',
    "moa.gov.cn": r'<div[^>]*class="[^"]*TRS_Editor[^"]*"[^>]*>(.*?)</div>',
    "ctnews.com.cn": r'<div[^>]*class="[^"]*(?:content|article|TRS)[^"]*"[^>]*>(.*?)</div>',
    "news.cn": r'<div[^>]*id="detail"[^>]*>(.*?)</div>\s*<div',
    "gov.cn": r'<div[^>]*id="UCAP-CONTENT"[^>]*>(.*?)</div>',
    "chinanews.com": r'<div[^>]*class="[^"]*left_zw[^"]*"[^>]*>(.*?)</div>',
}


def fetch_article_snippet(url, maxlen=170):
    """抓文章页正文首段（已去标签/噪声），失败返回空串。"""
    if not url or not url.startswith("http"):
        return ""
    html = http_get(url, timeout=12, retries=0)
    if not html:
        return ""
    host = urllib.parse.urlparse(url).hostname or ""
    # 个别站点整页被套在 JSON 字符串里（href=\"https:\/\/...\"），先反转义再抽正文
    if html.count("\\/") > 50 or html.count('\\"') > 200:
        html = html.replace("\\/", "/").replace('\\"', '"')
    # 先剥掉 style/script，避免把 CSS 文本当成正文
    h = re.sub(r"<(style|script)[^>]*>.*?</\1>", "", html, flags=re.S | re.I)
    body = ""
    for k, pat in _ARTICLE_BOX.items():
        if k in host:
            m = re.search(pat, h, re.S)
            if m:
                body = m.group(1)
                break
    if not body:
        # 通用：取密度最高的连续 <p> 段落
        ps = [clean_text(x) for x in re.findall(r"<p[^>]*>(.*?)</p>", h, re.S)]
        ps = [x for x in ps if len(x) > 30 and not any(n in x for n in _PAGE_NOISE)]
        body = " ".join(ps[:6]) if ps else ""
    txt = clean_text(body)
    txt = re.sub(r"(分享到|扫一扫|【返回顶部】|【打印本页】|【关闭窗口】).*$", "", txt).strip()
    txt = _CHROME_RE.sub(" ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    if len(txt) < 24:
        return ""
    # 抓到模板占位符（如上观新闻的 {{customattr}} {{detail}}）→ 视为没抓到正文
    if _looks_like_template(txt):
        return ""
    return txt[:maxlen]


def fetch_rss_source(src):
    xml = http_get(src["url"])
    if not xml:
        return [], "http_error"
    out = []
    for m in re.finditer(r"<item>(.*?)</item>", xml, re.S | re.I):
        block = m.group(1)
        t = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", block, re.S | re.I)
        l = re.search(r"<link>(.*?)</link>", block, re.S | re.I)
        d = re.search(r"<pubDate>(.*?)</pubDate>", block, re.S | re.I)
        desc = re.search(r"<description>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</description>", block, re.S | re.I)
        if not (t and l):
            continue
        title = clean_text(t.group(1))
        link = clean_text(l.group(1))
        if len(title) < 8:
            continue
        date = ""
        if d:
            date = parse_date(d.group(1))
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": src["tier"],
            "weight": src.get("weight", 50), "title": title, "url": link,
            "date": date, "snippet": clean_text(desc.group(1))[:160] if desc else "",
        })
        if len(out) >= src.get("limit", 20):
            break
    return out, "ok"


def fetch_baidu_hot(src):
    txt = http_get(src["url"])
    if not txt:
        return [], "http_error"
    try:
        j = json.loads(txt)
    except Exception:  # noqa: BLE001
        return [], "json_error"
    cards = (j.get("data") or {}).get("cards") or []
    content = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("word"):
                content.append(node)
            for v in node.values():
                if isinstance(v, (list, dict)):
                    walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(cards)
    out = []
    for i, item in enumerate(content[:src.get("limit", 30)]):
        word = clean_text(item.get("word") or item.get("query") or "")
        if not word or len(word) < 4:
            continue
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": "platform",
            "weight": src.get("weight", 40), "title": word,
            "url": item.get("url") or item.get("rawUrl") or "", "date": "",
            "snippet": "", "heat": item.get("hotScore") or item.get("hot") or "",
        })
    return out, "ok"


def _same_site(media_host, landing_host):
    """媒体域名与落地页域名是否属于同一站点（含二级域，如 people.com.cn / paper.people.com.cn）。"""
    a = re.sub(r"^www\.", "", (media_host or "").lower())
    b = re.sub(r"^www\.", "", (landing_host or "").lower())
    if not a or not b:
        return False
    if a == b or a.endswith("." + b) or b.endswith("." + a):
        return True
    # 取可注册主域（com.cn / gov.cn / org.cn 等两段式后缀）
    def root(h):
        parts = h.split(".")
        return ".".join(parts[-3:]) if len(parts) >= 3 and parts[-2] in ("com", "gov", "org", "edu", "net") else ".".join(parts[-2:])
    return root(a) == root(b)


def _stale_url_year(url, keep_years=2):
    """URL 里带日期路径且年份过旧（超过 keep_years 年）→ 视为旧文，空壳/无日期返回 False。"""
    m = re.search(r"/((?:19|20)\d{2})[/-](\d{1,2})(?:[/-](\d{1,2}))?(?:[/_.-]|$)", url or "")
    if not m:
        return False
    y = int(m.group(1))
    try:
        mm = int(m.group(2))
    except Exception:  # noqa: BLE001
        mm = 1
    if mm < 1 or mm > 12:
        return False
    return y < datetime.now().year - keep_years + 1 and y <= datetime.now().year - 2


def _clean_gnews_title(raw, media):
    """清洗 Google News 标题：去尾部「- 媒体名」、去「_上观新闻」类站点后缀、去栏目尾巴。"""
    t = clean_text(raw).replace("&amp;", "&")
    # 0) 未渲染模板的标题（含 {{...}} / ${...}）直接丢弃，交给上层过滤
    if _TPL_RE.search(t):
        return ""
    # 1) 尾部 " - 媒体名"
    if media and t.endswith(media):
        t = t[: -len(media)].rstrip(" -—").strip()
    t = re.sub(r"\s+[-–—]\s+[^-–—]{2,24}$", "", t).strip()
    # 2) 尾部 "_上观新闻" / "_地方聚焦" / "_实践案例" 等（下划线后 2-10 字中文，不含标点）
    t = re.sub(r"[_｜|]\s*[\u4e00-\u9fa5A-Za-z0-9]{2,10}$", "", t).strip()
    # 3) 标题里残留的 " | 乐游上海欢喜年" 同类尾巴，只去掉纯中文短尾巴
    t = re.sub(r"\s*[|｜]\s*[\u4e00-\u9fa5]{2,8}$", "", t).strip()
    # 4) 网站名尾巴（".江门综合门户网站" 这类）
    t = re.sub(r"[-—]?[\u4e00-\u9fa5]{2,8}新闻网\.[\u4e00-\u9fa5]{2,8}$", "", t).strip()
    # 5) 平台尾巴："- 大众点评" / "- 小红书" / "- 美团民宿" / "- 抖音" / "- 快手"
    t = re.sub(r"\s*[-—|｜]\s*(?:大众点评|小红书|美团民宿|美团|抖音|快手)(?:网)?\s*$", "", t).strip()
    return t.strip(" -–—_｜|")


def fetch_gnews_source(src):
    """Google News RSS 按关键词「发现」：返回带真实媒体域名的条目。

    Google News 返回的标题尾部带 " - 媒体名"，<source url> 是媒体站点；
    这类条目自带「谁在报道」信息，便于后续交叉核验与信源分级。
    """
    q = src.get("query", "")
    if not q:
        return [], "no_query"
    win = src.get("window") or ""
    full = (q + (" when:" + win if win else "")).strip()
    url = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(full) +
           "&hl=zh-CN&gl=CN&ceid=CN:zh-Hans")
    xml = http_get(url, timeout=18)
    if not xml or "<item>" not in xml:
        return [], "http_error" if not xml else "empty"
    out, seen = [], set()
    for m in re.finditer(r"<item>(.*?)</item>", xml, re.S):
        b = m.group(1)
        t = re.search(r"<title>(.*?)</title>", b, re.S)
        l = re.search(r"<link>(.*?)</link>", b, re.S)
        s = re.search(r'<source[^>]*url="([^"]+)"[^>]*>(.*?)</source>', b, re.S)
        d = re.search(r"<pubDate>(.*?)</pubDate>", b, re.S)
        if not t:
            continue
        raw_title = clean_text(t.group(1))
        media = clean_text(s.group(2)) if s else ""
        title = _clean_gnews_title(raw_title, media)
        if len(title) < 8:
            continue
        if _is_poi_junk(title):
            continue
        # 去重键用标题前缀（Google News 同一事件常出现多条）
        sig = title[:24]
        if sig in seen:
            continue
        seen.add(sig)
        link = clean_text(l.group(1)) if l else ""
        date = parse_date(d.group(1)) if d else ""
        media_host = ""
        if s:
            media_host = re.sub(r"^www\.", "", urllib.parse.urlparse(s.group(1)).hostname or "")
        out.append({
            "source_id": src["id"],
            "source_name": media or src["name"],
            "tier": src.get("tier", "search"),
            "weight": src.get("weight", 50),
            "title": title,
            "url": link,
            "date": date,
            "snippet": "",
            "media_host": media_host,
        })
        if len(out) >= src.get("limit", 6):
            break
    # 正文摘要：Google News 的 link 是跳转页，无法直接抓正文；
    # 但同一事件通常能在头条搜索里找到落地页，借它补一段摘要（失败不影响入库）
    if out and src.get("fetch_snippet", True):
        for it in out[:int(src.get("snippet_limit", 4))]:
            try:
                from_tt = _toutiao_first_landing(it["title"])
                # 只接受「与 Google News 标注的媒体同站」的落地页：
                # 头条搜索常把旧文/他站转载排前面（如 2024 年桐乡政府页冒充人民日报），
                # 直接拿它当落地页会导致来源名与链接对不上、摘要也不是本文的。
                if from_tt and _same_site(it.get("media_host"), urllib.parse.urlparse(from_tt).hostname or ""):
                    if not _stale_url_year(from_tt):
                        it["landing_url"] = from_tt
                        s = fetch_article_snippet(from_tt)
                        if s:
                            it["snippet"] = s
                else:
                    # 没有同站落地页时，直接试着抓 Google News 链接（多数是跳转，失败即忽略）
                    s = fetch_article_snippet(it["url"])
                    if s:
                        it["snippet"] = s
            except Exception:  # noqa: BLE001
                pass
            time.sleep(0.2)
    return out, "ok" if out else "empty"


def _toutiao_first_landing(title):
    """头条搜索该标题，返回第一条「真实落地页」URL（非 toutiao 站内跳转）。"""
    q = re.sub(r"[^\u4e00-\u9fa5a-zA-Z0-9]", " ", title or "")
    q = re.sub(r"\s+", " ", q).strip()[:40]
    if len(q) < 6:
        return ""
    html = http_get("https://so.toutiao.com/search/?keyword=" + urllib.parse.quote(q), timeout=18)
    if not html or "data-test-card-id" not in html:
        return ""
    for m in re.finditer(r'preload-67="([^"]*)"', html):
        raw = m.group(1).replace("&quot;", '"').replace("&amp;", "&")
        um = re.search(r'"html"\s*:\s*\[\s*"([^"]+)"', raw)
        if not um:
            continue
        u = um.group(1).replace("\\/", "/")
        if not u.startswith("http"):
            continue
        h = urllib.parse.urlparse(u).hostname or ""
        if "toutiao.com" in h or "zlink" in h or "baidu" in h:
            continue
        return u
    return ""


def fetch_toutiao_hot(src):
    """头条热榜 JSON：data[].Title / Url / HotValue"""
    txt = http_get(src["url"], timeout=15)
    if not txt:
        return [], "http_error"
    try:
        j = json.loads(txt)
    except Exception:  # noqa: BLE001
        return [], "json_error"
    data = j.get("data") or []
    out = []
    for item in data[:src.get("limit", 40)]:
        word = clean_text(item.get("Title") or item.get("QueryWord") or "")
        if not word or len(word) < 4:
            continue
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": "platform",
            "weight": src.get("weight", 40), "title": word,
            "url": item.get("Url") or "", "date": "",
            "snippet": item.get("QueryWord") or "",
            "heat": item.get("HotValue") or "",
        })
    return out, "ok"


def fetch_douyin_hot(src):
    """抖音热榜 JSON：word_list[].word / hot_value / label"""
    txt = http_get(src["url"], timeout=15)
    if not txt:
        return [], "http_error"
    try:
        j = json.loads(txt)
    except Exception:  # noqa: BLE001
        return [], "json_error"
    out = []
    for item in (j.get("word_list") or [])[:src.get("limit", 50)]:
        word = clean_text(item.get("word") or "")
        if not word or len(word) < 4:
            continue
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": "platform",
            "weight": src.get("weight", 40), "title": word,
            "url": "https://www.douyin.com/search/" + urllib.parse.quote(word),
            "date": "", "snippet": "", "heat": item.get("hot_value") or "",
        })
    return out, "ok"


def fetch_kuaishou_hot(src):
    """快手热榜：页面 window.__APOLLO_STATE__ 里 VisionHotRankItem 的 name/rank/hotValue"""
    html = http_get(src["url"], timeout=18)
    if not html or "VisionHotRankItem" not in html:
        return [], "http_error" if not html else "no_state"
    i = html.find("window.__APOLLO_STATE__")
    seg = html[i:] if i >= 0 else html
    pat = re.compile(
        r'"VisionHotRankItem:[^"]*":\{"rank":(\d+),"id":"[^"]*","name":"([^"]{4,60})"'
        r'[^}]*?"hotValue":("([^"]*)"|null)')
    rows = []
    for m in pat.finditer(seg):
        name = clean_text(m.group(2).replace('\\"', '"'))
        hot = m.group(4) or ""
        if len(name) < 4:
            continue
        rows.append((int(m.group(1)), name, hot))
    rows.sort(key=lambda x: x[0])
    out = []
    for rank, name, hot in rows[:src.get("limit", 40)]:
        out.append({
            "source_id": src["id"], "source_name": src["name"], "tier": "platform",
            "weight": src.get("weight", 40), "title": name,
            "url": "https://www.kuaishou.com/search/video?searchKey=" + urllib.parse.quote(name),
            "date": "", "snippet": "", "heat": hot,
        })
    return out, "ok" if out else "empty"


# 点评/美团等平台页的模板标题（POI 填充页，不是内容）
_POI_JUNK = ("电话_地址", "价目表", "-图片-", "商户详情", "人气商户排行", "团购",
             "相册", "预订", "人均消费", "地址电话", "营业时间", "推荐菜", "用户点评")
_POI_TAIL_RE = re.compile(r"\s*[-—]\s*(?:\[undefined\][^-]*|(?:dianping|meituan|xiaohongshu)\.com)\s*$", re.I)


def _is_poi_junk(title):
    t = title or ""
    if any(w in t for w in _POI_JUNK):
        return True
    if re.search(r"第\d+页", t) or re.search(r"_\[undefined\]", t):
        return True
    # 纯站点名/导航型标题
    bare = re.sub(r"\s*[-—|｜]\s*", "", t).strip()
    if bare in ("大众点评", "美团", "美团网", "美团民宿", "小红书", "点评", "大众点评网"):
        return True
    return False


def crawl_all(cfg=None, verbose=True):
    cfg = cfg or load_config()
    items, status = [], []
    last_search = 0.0
    for src in cfg["sources"]:
        if src["type"] == "rss":
            got, st = fetch_rss_source(src)
        elif src["type"] == "gnews":
            # Google News 没有明确限频，但依然控速
            gap = time.time() - last_search
            if gap < 1.5:
                time.sleep(1.5 - gap)
            got, st = fetch_gnews_source(src)
            last_search = time.time()
        else:
            got, st = fetch_html_source(src, cfg)
        for g in got:
            g["kind"] = "news"
        items.extend(got)
        status.append({"id": src["id"], "name": src["name"], "tier": src["tier"], "type": src["type"],
                       "status": st, "count": len(got)})
        if verbose:
            print("  [%-4s] %-10s %-8s %2d 条" % (st, src["name"], src["type"], len(got)))
    hot_fetchers = {"baidu": fetch_baidu_hot, "toutiao": fetch_toutiao_hot,
                    "douyin": fetch_douyin_hot, "kuaishou": fetch_kuaishou_hot}
    for src in cfg.get("hot_boards", []):
        fn = hot_fetchers.get(src.get("kind"))
        got, st = fn(src) if fn else ([], "unsupported")
        for g in got:
            g["kind"] = "hot"
        items.extend(got)
        status.append({"id": src["id"], "name": src["name"], "tier": "platform", "type": "json",
                       "status": st, "count": len(got)})
        if verbose:
            print("  [%-4s] %-10s %-8s %2d 条" % (st, src["name"], "热榜", len(got)))
    return items, status


if __name__ == "__main__":
    cfg = load_config()
    print("抓取开始 ·", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    items, status = crawl_all(cfg)
    print("合计 %d 条" % len(items))
    for it in items[:5]:
        print("  -", it["source_name"], "|", it["title"][:36], "|", it["url"][:60])
