# TripWeaver · 启动文档

AI 生成中国城市旅游攻略：填偏好 → DeepSeek 出行程 → 高德按地点名校正坐标 → 地图上按天画路线。

## 0. 先看这一条：代码不在仓库根目录

```
github-TripAgent/          ← git 命令在这里跑
├── .git/
├── .specify/              规格文档（spec-kit）
├── README.md              本文件
└── tripweaver/            ← npm 命令全部在这里跑
    ├── package.json
    ├── .env.local         你自己创建，绝不提交
    └── src/
```

在根目录跑 `npm run dev` 会报：

```
npm error enoent Could not read package.json ... open '.../github-TripAgent/package.json'
```

不是环境坏了，是目录不对。

## 1. 前置要求

| 需要 | 版本 | 说明 |
| --- | --- | --- |
| Node.js | ≥ 20（实测 24.19.0 正常） | 自带 npm |
| Git | 任意近期版本 | |

**不需要 Python、conda、uv。** 这是纯 Node / TypeScript 项目，全仓库没有任何 `.py`、`pyproject.toml`、`requirements.txt`。

## 2. 安装依赖

```bash
cd tripweaver
```

```bash
npm install
```

会看到几条 deprecated 警告和 `7 vulnerabilities` 提示。**不要跑 `npm audit fix --force`** —— 它会把 Next / React 跨大版本升级，直接把项目搞坏。真要处理就逐条评估。

## 3. 配置 API key

复制模板（模板里只有变量名、没有值）：

```bash
cp .env.example .env.local
```

PowerShell 用：

```bash
Copy-Item .env.example .env.local
```

然后填 `.env.local`：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 是 | platform.deepseek.com 申请，生成行程用 |
| `AMAP_KEY` | 强烈建议 | 高德 Web 服务 key，把地点名校正成真实坐标 |
| `DEEPSEEK_BASE_URL` | 否 | 默认 `https://api.deepseek.com/v1` |
| `DEEPSEEK_MAX_TOKENS` | 否 | 留空按天数自动算；报截断时调大 |

三条硬性规则：

1. **`.env.local` 永远不提交。** `.gitignore` 里的 `.env*` 已经挡住了，唯一例外是不含任何值的 `.env.example`。
2. **申请 `AMAP_KEY` 时「服务平台」必须选「Web服务」。** 选「Web端(JS API)」或「Android平台」都调不了 `restapi.amap.com`，运行时会报 `INVALID_USER_KEY` / `INSUFFICIENT_PRIVILEGES`。路径：lbs.amap.com → 控制台 → 应用管理 → 创建应用 → 添加 Key。另外注意免费 key 在高德的条款里限于短期少量测试用途，正式上线要走商业授权 —— 这条归项目所有者判断。
3. **改完 env 必须重启 dev server。** 代码是热更新的，环境变量不是 —— 只在进程启动时读一次。

## 4. 启动

```bash
npm run dev
```

打开 http://localhost:3000

## 5. 确认真的跑通了

在页面上生成一份行程，然后看终端日志。正常长这样：

```
- Environments: .env.local                              ← env 文件被读到了
[geocode] 数据源：高德 → Nominatim                       ← AMAP_KEY 生效
[geocode] 曲院风荷: 高德 校正 568m → [120.1311, 30.2487]
[geocode] 拱宸桥: 高德 校正 1540m → [120.1369, 30.3186]
...
[geocode] 完成：校正 10/10，未收录 0，未采纳 0，失败 0
```

三处的读法：

- 数据源那行只显示 `Nominatim` → `AMAP_KEY` 没被读到（变量名拼错，或者加完 key 没重启）
- 每行的米数 = AI 估的坐标离真实坐标多远。几百米到 1.5km 都正常，这正是校正在干的活
- 最后一行 `校正 N/N` 且 `失败 0` = 所有点位都用上了真实坐标

## 6. 故障排查

**`npm error enoent ... package.json`**
目录不对，`cd tripweaver`。见第 0 节。

**`模型输出了 N 字推理内容后被 max_tokens(...) 截断`**
**`输出被 max_tokens(...) 截断，JSON 不完整`**
把 `.env.local` 里的 `DEEPSEEK_MAX_TOKENS` 调大（例如 16384）。推理模型的思维链也算进 max_tokens。

**`[geocode] 所有数据源都不可用`，且数据源那行有「高德」**
key 的问题，不是网络问题。核对：服务平台是「Web服务」吗？日配额还有吗？

**`[geocode] 所有数据源都不可用`，且数据源那行只有「Nominatim」**
Nominatim 的域名在国内被 DNS 污染，Node 端必须走代理，而且两个条件要同时满足：

```bash
$env:HTTPS_PROXY="http://127.0.0.1:7890"; $env:NODE_USE_ENV_PROXY="1"; npm run dev
```

Node 的 `fetch` 默认不读 `HTTP_PROXY`/`HTTPS_PROXY`，`NODE_USE_ENV_PROXY=1` 只是开关 —— 光有开关没有代理变量照样超时。（上面是 PowerShell 语法；bash 的 `VAR=1 npm run dev` 前缀写法在 PowerShell 里会报 CommandNotFoundException。）**配上 `AMAP_KEY` 能绕开这一整类问题**，高德国内直连。

**地图上的点位置对不上**
先确认有没有 `校正` 日志行。有 → 坐标是高德查到的真实值；没有 → 用的还是 AI 估算值，先解决上面两条。

**某个点显示在 `未采纳` 里**
日志会写原因和实际命中的地方。最常见的是 AI 编了个不存在的分店名，数据源退而返回同城另一家分店 —— 这时保留 AI 的粗坐标，比采纳一个 3km 外的错地址更好。这是刻意行为，不是 bug。

## 7. 坐标为什么准

AI 给的坐标是模型记忆里的近似值，偏差几百米到几公里，而且它算不出 GCJ-02 偏移。所以职责是拆开的：

```
AI   →  地点名 + 粗坐标（粗定位，用来判断校正结果有没有跑偏）
高德 →  按地点名查真实坐标（原生 GCJ-02，citylimit 锁死城市，优先取 entr_location 入口点）
校验 →  两者距离超阈值、或分店名对不上 → 不采纳，保留 AI 粗坐标
地图 →  高德瓦片，和数据坐标系一致
```

没配 `AMAP_KEY` 时退回 Nominatim(OpenStreetMap)，它返回 WGS-84，代码里转成 GCJ-02 才交给地图。漏掉这一步就是「整体偏几百米」的经典成因。

相关代码：

- [src/services/geocoding.ts](tripweaver/src/services/geocoding.ts) —— 阈值、缓存、熔断、分店名校验
- [src/services/geo-providers/](tripweaver/src/services/geo-providers/) —— 高德 / Nominatim 两个数据源
- [src/lib/coord-transform.ts](tripweaver/src/lib/coord-transform.ts) —— WGS-84 → GCJ-02、球面距离

## 8. 构建与部署

```bash
npm run build
```

```bash
npm run start
```

```bash
npm run lint
```

```bash
npx tsc --noEmit
```

部署到 Vercel 有两个坑：

- **Root Directory 必须设成 `tripweaver`**，否则和第 0 节一样找不到 `package.json`
- 环境变量在 Vercel 后台配。本地那套代理变量一个都别带上去 —— 线上没有那个代理

技术栈：Next.js 16.2.9 (Turbopack) / React 19.2.4 / TypeScript 5 / Tailwind CSS 4 / Leaflet + react-leaflet / Zod。
