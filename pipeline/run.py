#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
乡野志 · 自动更新主流程
  ① 抓取信源（官方/机构优先 + 媒体/行业 + 关键词发现 + 平台热榜）
  ② 去重 / 分类 / 打分（站内跨源交叉核验）
  ③ 在线多平台核验（非官方来源：Google News RSS + 头条搜索，去平台族、去重）
  ④ 归档：抓到即入库（含未通过核验的），保证「出现过的内容」都能被搜到
  ⑤ 发布：官方免核验走 threshold；非官方必须 verified 且分数达标
  ⑥ 生成 data/archive.json、data/feed.json、data/run-log.json、pipeline/state.json

用法：
  python3 pipeline/run.py                # 完整跑一次
  python3 pipeline/run.py --dry          # 不写盘，只看结果
  python3 pipeline/run.py --no-verify    # 跳过在线核验（离线/测试用）
  python3 pipeline/run.py --full         # 忽略归档 URL，重跑全部（用于换机器/重建）
"""
import json
import os
import re
import sys
import time
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import analyze as A  # noqa: E402
import crawl as C  # noqa: E402
import verify as V  # noqa: E402

DATA_DIR = os.path.join(ROOT, "data")
ARCHIVE = os.path.join(DATA_DIR, "archive.json")
FEED = os.path.join(DATA_DIR, "feed.json")
LOG = os.path.join(DATA_DIR, "run-log.json")
STATE = os.path.join(HERE, "state.json")

BAD_HOST_PAT = V.BAD_HOST_PAT
PORTAL_FAMILY = V.PLATFORM_FAMILY


def load_archive():
    if os.path.exists(ARCHIVE):
        try:
            with open(ARCHIVE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:  # noqa: BLE001
            pass
    return {"version": 1, "updatedAt": "", "items": [], "log": []}


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def load_state():
    if os.path.exists(STATE):
        try:
            with open(STATE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:  # noqa: BLE001
            pass
    return {"runs": 0, "lastRun": "", "seenUrls": [], "seenTitles": []}


def save_state(st):
    st["seenUrls"] = st["seenUrls"][-6000:]
    st["seenTitles"] = st["seenTitles"][-4000:]
    save_json(STATE, st)


# ---------------- 归档复核（清理历史脏数据） ----------------
def sanitize_archive(arch, cfg):
    """按当前分析规则复核已归档条目，修掉旧版本漏进来的东西：
      1) 摘要 / 正文是未渲染模板（{{customattr}} 之类）→ 清掉模板与页面 chrome；
         清完不足 24 字的，摘要回退标题、正文清空；
      2) 已发布条目的主题与「乡村小店主理人」无关（旧门槛只要求 1 个泛词命中）
         → 撤下（published=False），仅留档可被搜索；
      3) 已发布条目的链接是过旧年份的旧文（如 2024 年政府页冒充 2024 报纸文）→ 撤下。
    只改 published / sum / body / quote / score，不动 id 与 sig，前端的收藏、检索索引不受影响。
    返回 {unpublished: [...], fixed: [...]}。
    """
    fixed, unpub = [], []
    for r in arch.get("items", []):
        # 1) 摘要清理
        sum_ = r.get("sum") or ""
        body_ = r.get("body") or []
        quote_ = r.get("quote") or ""
        joined = " ".join([sum_, quote_] + [b for b in body_ if isinstance(b, str)])
        if "{{" in joined or "${" in joined or "<%=" in joined:
            new_body = []
            for b in body_:
                cb = A._clean_snippet(b)
                if cb:
                    new_body.append(cb)
            new_sum = A.make_summary(r.get("title", ""), " ".join(new_body) if new_body else sum_)
            if "{{" in new_sum:
                new_sum = r.get("title", "")
            r["sum"] = new_sum
            r["body"] = new_body if new_body else [new_sum]
            r["quote"] = new_body[0] if new_body else new_sum
            if r.get("published"):
                try:
                    r["score"] = A.operator_score(r.get("title", ""), " ".join(new_body),
                                                  cfg.get("keywords") or [], r.get("tier"), r.get("verify"))
                except Exception:  # noqa: BLE001
                    pass
            fixed.append(r.get("title", ""))
            sum_ = r["sum"]
        if not r.get("published"):
            continue
        # 2) 相关性复核（标题无主体词时看摘要）
        snip = "" if sum_ == r.get("title") else sum_
        ok_rel, _ = A.relevance_ok(r.get("title", ""), snip)
        if not ok_rel:
            r["published"] = False
            r["unpub"] = "irrelevant"
            unpub.append(r.get("title", ""))
            continue
        # 3) 旧文链接复核
        if A._stale_url(r.get("url", "")):
            r["published"] = False
            r["unpub"] = "stale_source"
            unpub.append(r.get("title", ""))
            continue
    return {"unpublished": unpub, "fixed": fixed}


# ---------------- 主流程 ----------------
def run(dry=False, do_verify=True, verbose=True, full=False):
    cfg = C.load_config()
    t0 = time.time()
    os.makedirs(DATA_DIR, exist_ok=True)
    arch = load_archive()
    state = load_state()
    # 清理历史脏数据（模板摘要 / 与主理人无关的旧发布 / 旧文链接）——幂等，每轮都顺手做
    san = sanitize_archive(arch, cfg)
    if verbose and (san["unpublished"] or san["fixed"]):
        print("⓪ 复核归档：撤下 %d 条已发布脏条目，修复 %d 条模板摘要" % (
            len(san["unpublished"]), len(san["fixed"])))

    hist_urls = {x["url"] for x in arch["items"] if x.get("url")}
    hist_titles = [x["title"] for x in arch["items"]]
    if not full:
        hist_urls |= set(state.get("seenUrls") or [])

    cc = cfg.get("cross_check", {})
    min_score = cc.get("min_score_to_publish", 55)
    official_min = cc.get("official_min_score", 45)
    v_min = cc.get("verify_min_sources", 2)

    # ① 抓取
    if verbose:
        print("① 抓取信源…")
    raw, src_status = C.crawl_all(cfg, verbose=verbose)
    raw_all = len(raw)
    if not full:
        raw = [r for r in raw if not (r.get("url") and r["url"] in hist_urls)]
    # 同一 URL 的重复直接压掉
    dedup, seen_u = [], set()
    for r in raw:
        key = r.get("url") or ""
        if key and key in seen_u:
            continue
        if key:
            seen_u.add(key)
        dedup.append(r)
    raw = dedup

    # ② 分析
    if verbose:
        print("② 去重 / 分类 / 打分…")
    res = A.analyze(raw, existing_titles=hist_titles, keywords=cfg["keywords"])
    cand = res["items"]

    # ③ 在线交叉核验（只对非官方来源）
    cache = V._load_cache(write=not dry)
    n_ver = n_cache = 0
    if do_verify:
        if verbose:
            print("③ 多平台交叉核验（非官方来源：Google News + 头条搜索）…")
        for it in cand:
            if it["tier"] == "official":
                it["verify"] = "official"
                it.setdefault("evidence", [])
                continue
            own_host = it.get("media_host") or V._host(it.get("url", ""))
            # 站内交叉已经确认的独立平台，直接计入核验票数
            own_fams = set()
            for e in (it.get("evidence") or []):
                p = e.get("platform") or ""
                if p:
                    own_fams.add(p)
            if own_host:
                own_fams.add(V._platform_of(own_host))
            try:
                v, ev, hit = V.verify_item(it, cache, own_host=own_host, use_cache=True,
                                           own_families=own_fams, save=not dry)
            except Exception:  # noqa: BLE001
                v, ev, hit = "unconfirmed", [], False
            n_ver += 1
            n_cache += 1 if hit else 0
            # 把在线证据并入 evidence（站内证据在前）
            base = it.get("evidence") or []
            merged = base + [e for e in ev if e.get("via") in ("google_news", "toutiao")]
            it["evidence"] = merged
            prev = it["verify"]
            # 站内交叉已 verified 的保持；否则用在线结果
            if prev != "verified":
                it["verify"] = v
            if it["verify"] in ("single_source", "unconfirmed"):
                it["score"] = max(0, it["score"] - 12)
                it["pick"] = False
            if verbose:
                print("   %-13s %-13s %s" % (it["verify"], prev, it["title"][:40]))
        if not dry:
            V._save_cache(cache)
    else:
        for it in cand:
            if it["tier"] == "official":
                it["verify"] = "official"

    now = datetime.now()
    stamp_date = now.strftime("%m-%d")
    stamp_time = now.strftime("%H:%M")
    today_iso = now.strftime("%Y-%m-%d")

    # 发布判定
    pub, held = [], []
    for it in cand:
        if it["tier"] == "official":
            ok = it["verify"] in ("official", "verified") and it["score"] >= official_min
        else:
            ok = it["verify"] == "verified" and it["score"] >= min_score
        (pub if ok else held).append(it)
    pub_sigs = {p["sig"] for p in pub}

    # ④ 归档：抓到即入库，记录 published 状态
    added = []
    for it in cand:
        body = []
        if it.get("snippet"):
            body = [s.strip() for s in re.split(r"(?<=[。！？])", it["snippet"]) if s.strip()]
        rec = {
            "id": "n" + it["sig"][:10],
            "cat": it["cat"],
            "src": it["source_name"],
            "time": stamp_time,
            "date": stamp_date,
            "score": it["score"],
            "pick": bool(it["score"] >= 78 and it["verify"] in ("official", "verified")),
            "title": it["title"],
            "sum": it["sum"],
            "why": it["why"],
            "quote": (body[0] if body else it["title"]),
            "tags": it["tags"],
            "body": body if body else [it["sum"]],
            "url": it["url"],
            "source_id": it["source_id"],
            "tier": it["tier"],
            "sdate": it.get("date") or "",
            "verify": it["verify"],
            "evidence": it["evidence"],
            "heat": it.get("heat") or "",
            "fetchedAt": now.strftime("%Y-%m-%d %H:%M:%S"),
            "published": it["sig"] in pub_sigs,
        }
        added.append(rec)

    seen_ids = {x["id"] for x in arch["items"]}
    fresh = [r for r in added if r["id"] not in seen_ids]
    arch["items"].extend(fresh)
    arch["items"].sort(key=lambda x: x.get("fetchedAt", ""), reverse=True)
    arch["updatedAt"] = now.strftime("%Y-%m-%d %H:%M:%S")

    by_verify, by_tier = {}, {}
    for it in cand:
        by_verify[it["verify"]] = by_verify.get(it["verify"], 0) + 1
        by_tier[it["tier"]] = by_tier.get(it["tier"], 0) + 1

    log_rec = {
        "at": arch["updatedAt"],
        "date": today_iso,
        "sources": src_status,
        "rawAll": raw_all,
        "rawNew": len(raw),
        "analyzed": len(cand),
        "duplicates": len(res["duplicates"]),
        "published": len(pub),
        "held": len(held),
        "added": len(fresh),
        "verifyCalls": n_ver,
        "verifyCacheHits": n_cache,
        "byVerify": by_verify,
        "byTier": by_tier,
        "seconds": round(time.time() - t0, 1),
    }
    arch.setdefault("log", []).append(log_rec)
    arch["log"] = arch["log"][-40:]

    # ⑤ 生成站点 feed（仅已发布）+ 全量检索索引
    feed_items = [r for r in arch["items"] if r.get("published")]
    # 检索索引：标题 + 摘要 + 来源 + 标签 + 证据域名，供前端「搜全部历史」用
    index = []
    for r in arch["items"]:
        hay = " ".join([
            r.get("title", ""), r.get("sum", ""), r.get("src", ""),
            " ".join(r.get("tags") or []),
            " ".join([e.get("source", "") or e.get("platform", "") for e in (r.get("evidence") or [])]),
        ])
        index.append({
            "id": r["id"], "t": r["title"], "s": r.get("sum", ""),
            "src": r.get("src", ""), "cat": r.get("cat", ""),
            "pub": 1 if r.get("published") else 0,
            "v": r.get("verify", ""), "sc": r.get("score", 0),
            "date": r.get("fetchedAt", ""),
            "h": re.sub(r"\s+", " ", hay.lower()),
        })
    feed = {
        "updatedAt": arch["updatedAt"],
        "date": today_iso,
        "count": len(feed_items),
        "archiveCount": len(arch["items"]),
        "items": feed_items,
        "index": index,
        "log": log_rec,
    }

    if not dry:
        save_json(ARCHIVE, arch)
        save_json(FEED, feed)
        save_json(LOG, {"runs": arch["log"]})
        state["runs"] = state.get("runs", 0) + 1
        state["lastRun"] = arch["updatedAt"]
        state["seenUrls"] = list(dict.fromkeys((state.get("seenUrls") or []) + [r["url"] for r in raw if r.get("url")]))
        state["seenTitles"] = list(dict.fromkeys((state.get("seenTitles") or []) + [r["title"] for r in added]))
        save_state(state)

    if verbose:
        print("④ 完成：新增归档 %d 条 / 分析 %d 条 / 可发布 %d 条 / 待核验 %d 条 / 总归档 %d 条（%.1fs）" % (
            len(fresh), len(cand), len(pub), len(held), len(arch["items"]), time.time() - t0))
        print("   核验分布:", by_verify, "| 信源层级:", by_tier)
        print("   在线核验调用 %d 次，缓存命中 %d 次" % (n_ver, n_cache))
    return {"added": fresh, "published": pub, "held": held, "log": log_rec, "feed": feed}


if __name__ == "__main__":
    args = set(sys.argv[1:])
    r = run(dry="--dry" in args, do_verify="--no-verify" not in args, full="--full" in args)
    if "--show" in args:
        for it in r["published"][:15]:
            print("  [%s] %2d %s | %s" % (it["verify"], it["score"], it["source_name"], it["title"][:44]))
        if r["held"]:
            print("  -- 未发布 --")
            for it in r["held"][:10]:
                print("  [%s] %2d %s | %s" % (it["verify"], it["score"], it["source_name"], it["title"][:44]))
