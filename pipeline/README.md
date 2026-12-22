# 乡野志 · 自动更新流水线

全自动：**抓取 → 去重 → 分类打分 → 多平台交叉核验 → 归档 → 生成站点数据**。
跑一次就更新 `data/feed.json`（站点实时读它）和 `data/archive.json`（全量留档）。

## 跑一次

```bash
python3 pipeline/run.py            # 完整跑（约 3–5 分钟，依赖网络）
python3 pipeline/run.py --dry      # 不写盘，只看结果
python3 pipeline/run.py --no-verify  # 跳过在线核验（离线调试）
python3 pipeline/run.py --full     # 忽略已抓 URL，全量重跑
python3 pipeline/run.py --show     # 终端列出可发布 / 未发布条目
```

零第三方依赖，Python 3.9+ 标准库即可。定时由 `.github/workflows/update.yml` 承担
（每天 07:20 / 12:20 / 19:20 北京时间），提交 `data/` 后托管平台自动重新部署。

## 信源分层（`config.json`）

| 层级 | 含义 | 处理方式 |
|---|---|---|
| `official` | 政府 / 机构 / 央媒（文旅部、农业农村部、中国政府网、中国旅游报、新华网、上海文旅局…） | **免在线核验**，实用分 ≥ 45 即发布 |
| `media` / `industry` | 综合媒体、行业媒体（中新网、旅业网） | 需核验 |
| `search` | 关键词发现（Google News RSS，20 个乡村经营向查询词） | 需核验；落地域名是 `.gov.cn`/央媒的自动升格为 `official` |
| `social` | 平台内容（小红书、抖音、大众点评、美团、快手等平台账号/笔记） | 需核验；带日期且早于 180 天的老内容不入库 |
| `platform` | 平台热榜（百度热搜、头条热榜、抖音热榜、快手热榜） | 只看命中乡村/文旅关键词的条目，需核验 |

### 垂直媒体（行业层）

| 源 | 类型 | 说明 |
|---|---|---|
| 旅业网 traveldaily.cn | HTML | 文旅产业资讯 |
| 品橙旅游 pinchain.com | RSS | 文旅产业垂直媒体 |
| 闻旅派 wenlvpai.com | HTML | 文旅商业垂直媒体 |
| 执惠 tripvivid.com | HTML | 文旅产业深度媒体（证书链不全，抓取层对证书校验失败做不校验降级；整页被套在 JSON 字符串里，用 `pre_unescape` 反转义） |
| 红餐网 canyin88.com | HTML | 餐饮产业垂直媒体（乡镇餐饮/小店选题） |

### 平台内容发现（`social`）

小红书、抖音、大众点评、美团**站内搜索/首页均需登录且无公开 RSS**（实测：`xiaohongshu.com/explore`
的 SSR 数据时有时无、搜索页 61KB 空壳；抖音搜索页只有 JS 壳；大众点评/美团 4–17KB 空壳）。
因此走两条路：

1. **平台热榜直连**：抖音热榜（`iesdouyin.com/.../billboard/word/`，50 条）、快手热榜
   （`kuaishou.com/brilliant` 的 `__APOLLO_STATE__`，40 条）——进 `kind=hot` 候选池，只留命中关键词的。
2. **平台内容发现（Google News，13 个 `via_platform` 查询词）**：
   - **站内内容型**（`site:` 限定平台域名，带 180 天时间窗）：
     `site:meituan.com 民宿 攻略` / `农家乐 采摘` / `非遗 民宿`（美团号「民宿房东」系列攻略，source.meituan.com）；
     `site:douyin.com 民宿 打卡` / `农家菜` / `露营 营地`（抖音视频页正文型标题）；
     `site:dianping.com 农家乐 推荐`（点评农家乐 POI + 少量点评笔记）。
   - **媒体转述型**：`小红书 乡村民宿 村咖 种草`、`小红书 乡村 文旅 爆款`、`抖音 生活服务 乡村 文旅`、
     `抖音 生活服务 乡村 文旅 团购`、`美团 乡村 民宿`、`大众点评 乡村 必吃榜`。
   命中 `dianping.com / xiaohongshu.com / douyin.com / meituan.com` 的落地页由 `analyze.tier_by_host`
   自动归 `social`（媒体转述仍留在 `search`）；平台内容与 `search` 一样要过「≥2 个经营信号或命中关键词」门槛，
   并额外过两道噪声过滤：
   `crawl._is_poi_junk`（点评 POI 模板标题：`电话_地址_价格_...`、`-图片-`、`第N页`）与
   `analyze._SOCIAL_NOISE`（账号主页 `xx的主页/官方号/认证账号`、问答碎片 `叫什么/怎么使用/位置在哪`、
   小说剧情号 `婚前/重生/穿越`、9 字以下的碎片标题）。平台域名在 `verify.PLATFORM_FAMILY` 里按平台族归并
   （xhs / douyin / kuaishou / dianping），不重复计票。

**实测结论**：平台站内 UGC（小红书笔记、点评笔记、抖音视频）经 Google News 抓到的条目，核验结果基本是
`single_source`（平台自身不计证据票），因此按现有发布门槛默认只归档、不发布；要进首页需被其他独立平台印证。

## 多平台交叉核验（`verify.py` + `analyze.cross_check`）

非官方条目必须过核验才可能发布。两层：

1. **站内跨源**：同一批次里多家独立媒体的标题相似度 ≥0.62（或 ≥0.4 且关键词重叠 ≥2）→ 判为同一事件，
   合并为一条并把其他媒体记进 `evidence`；同集团域名（新浪/搜狐/网易/腾讯/凤凰…）只算 1 个平台。
2. **在线核验**：`verify.py` 走 Google News RSS + 头条搜索两个通道，抓「还有谁在报道」，
   过滤聚合站 / 文库 / UGC 洗稿域名，平台族去重后合并计数。

判定：`≥2 独立平台且含强来源` 或 `≥3 独立平台` → `verified`；仅 1 个 → `single_source`；没查到 → `unconfirmed`。
结果按 `sig` 缓存在 `data/verify-cache.json`，重跑不重复请求。

**相关性门槛**（`analyze.relevance_ok`，对所有信源生效）：标题必须命中「乡村小店主理人」主体词
（乡村/村晚/民宿/小院/露营/非遗/手作/农特/采摘/主理人…，见 `CORE_SUBJECT`）；标题没有主体词时，
摘要里必须同时有 ≥2 个强业态词且 ≥4 个经营信号。官方号里的 6G、舞团、文学奖、颐和园修缮、
欢乐谷之类「文旅边缘」稿不再因为「有一个泛词」被收录。

**摘要清洗**（`crawl._looks_like_template` / `analyze._clean_snippet`）：抓到未渲染模板占位符
（`{{customattr}}`、`${x}`、`<%= x %>`，如上观新闻的前端空壳）视为未抓到正文；版权/分享栏/
「【纠错】」等页面 chrome 一律剥掉，清洗后不足 24 字则摘要回退标题。

**落地页校验**：Google News 的落地页必须与 `<source>` 标注的媒体同站（`crawl._same_site`），
否则不用它、退回搜索跳转链接；URL 日期路径年份超过 2 年（如 2024 年政府页）判 `stale_source`
不入库。

**发布门槛**：官方 `verify ∈ {official, verified}` 且分 ≥45；非官方 `verify == verified` 且分 ≥55。
此外每轮开跑时 `run.sanitize_archive` 会用同一套规则复核历史归档：模板摘要清洗、
已发布里不再符合相关性/旧文规则的条目自动撤下（`published=false`，`unpub` 记原因，仍留档可搜）。
不达标 → 仅归档（`published:false`），仍可被站内搜索查到。

## 归档与检索

- `data/archive.json`：全量留档（抓到的都进，含未发布），带 `tier / verify / evidence / heat / fetchedAt / published`。
- `data/feed.json`：只含已发布条目 + 全量检索索引 `index[]`（标题/摘要/来源/标签/证据域名/是否发布）。
- 前端 `js/live.js` 启动时拉 `feed.json`，合并进 `YX_DATA`，并暴露 `YX_LIVE.searchArchive()`；
  搜索页对归档做**中文 2-gram 切词**匹配（「乡村旅游」能命中「乡村」+「旅游」），并区分「已发布 / 仅留档」。

## 其它

- 已抓过的 URL 记在 `pipeline/state.json`，下一轮自动跳过（`--full` 可忽略）。
- 站点在 `file://` 下直接打开时 `fetch` 会被浏览器拦，自动退回 `js/data.js` 的示例数据，不报错。
- 只做摘要与来源链接，不搬运正文全文；图片不抓取，符合 `robots` 与版权边界。
