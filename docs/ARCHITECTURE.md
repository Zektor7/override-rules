# override-rules 架构文档

本项目是一个 Mihomo/Clash 订阅覆写脚本。它拦截上游订阅配置中的代理节点，按落地/非落地、国家和地区进行多维度分类，并按照预设的规则与策略组将其重组为优化后的 Clash 配置——包含代理组、路由规则、DNS 及 TUN 支持。

源码按「声明式数据 / 代理组模板 / 纯构建逻辑 / 组装入口」分层：`data/` 存放可独立修改的数据，`templates/` 定义单个代理组的结构模板，`builders/` 存放不持有状态的纯函数，`main.ts` 只做流程编排。

---

## 数据流概览

整个覆写脚本的核心流程分为五个阶段：**输入** → **参数解析** → **节点分类** → **配置构建** → **最终组装**。

```mermaid
flowchart TD
    subgraph Input["1. 输入"]
        CP["config.proxies (ProxyNode[])"]
        UP["上游 hosts / dns"]
        RA["rawArgs (来自 $arguments)"]
    end

    subgraph Args["2. 参数解析 (args)"]
        RA --> BFF["buildFeatureFlags()"]
        BFF --> FF["FeatureFlags"]
    end

    subgraph Parser["3. 节点多维度分类 (analysis)"]
        CP --> AN["analyzeNodes()"]
        AN --> NA["NodeAnalysis<br/>(landing / countryNodes / lowCost / tailscale)"]
    end

    subgraph Builders["4. 配置构建 (builders + data)"]
        NA --> BBL["buildBaseLists()"]
        NA --> BPG["buildProxyGroups()"]
        FF --> BPG
        BBL --> BL["BaseLists"]
        BL --> BPG
        BPG --> PG["proxy-groups"]
    end

    subgraph Output["5. 最终组装 (main.ts + builders/assemble.ts)"]
        PG --> AC["assembleConfig()"]
        FF --> AC
        NA --> AC
        UP --> AC
        AC --> FINAL["ClashConfig"]
    end
```

### 各阶段职责

| 阶段 | 核心模块 | 职责 |
|------|----------|------|
| 输入 | — | 上游订阅传入的代理节点列表 (`config.proxies`)、可继承的 `hosts`/DNS 字段与用户提供的 URL 覆写参数 (`$arguments`) |
| 参数解析 | `args/` | 将原始字符串参数转换为类型安全的 `FeatureFlags` 对象；默认值集中在 `schema.ts` |
| 节点分类 | `analysis/` | 将节点按落地/非落地、所属国家/地区、低价节点和 Tailscale 类型分类；按阈值提取活跃国家名称 |
| 配置构建 | `builders/` + `data/` | 先生成基础代理选择列表 (`BaseLists`)，再按声明式目录生成服务组、条件组、国家/地区组和 Tailscale 组 |
| 最终组装 | `main.ts` + `builders/assemble.ts` | 将原始节点、代理组、规则、Rule Provider、DNS、TUN、Geo 数据源及必要的上游字段拼装为最终 `ClashConfig` |

---

## 文件职责

| 文件 | 职责 | 关键导出 |
|------|------|----------|
| `main.ts` | 覆写脚本入口（banner、`globalThis.main` 契约、流程编排） | `main()` |
| `types/args.ts` | 参数与功能开关类型 | `ScriptArgs`, `FeatureFlags`, `GroupType` |
| `types/proxy.ts` | 代理节点、代理组、分类结果类型 | `ProxyNode`, `ProxyGroup`, `NodeAnalysis`, `GroupBuildContext` 等 |
| `types/clash.ts` | Clash 配置结构类型 | `ClashConfig`, `DnsConfig`, `TunConfig`, `SnifferConfig`, `RuleProvider` |
| `args/schema.ts` | URL 参数默认值的唯一来源 | `ARG_DEFAULTS` |
| `args/parse.ts` | URL 参数解析与默认值回填 | `buildFeatureFlags()` |
| `data/endpoints.ts` | CDN、自有仓库与测速端点 | `CDN_URL`, `PROJECT_URL`, `SPEEDTEST_URL` |
| `data/dns.ts` | DNS 默认服务器与 fake-ip 过滤域名 | `DEFAULT_NAMESERVERS`, `DEFAULT_FALLBACK_DNS`, `FAKE_IP_FILTER` |
| `data/icons.ts` | 代理组图标集中定义 | `ICONS` |
| `data/group-names.ts` | 代理组名称与命名辅助 | `PROXY_GROUPS`, `NODE_SUFFIX`, `countryGroupName()` |
| `data/countries.ts` | 国家/地区元数据；派生匹配正则 | `countriesMeta`, `countryRegexMap`, `countryExcludeRegexMap` |
| `data/low-cost.ts` | 低倍率节点匹配器 | `LOW_COST_NODE_MATCHER` |
| `data/service-groups.ts` | 服务代理组的声明式目录 | `serviceGroups` |
| `data/rule-sets.ts` | Rule Provider 注册表（强类型键） | `ruleSets`, `RuleSetKey`, `ruleSet()` |
| `analysis/classify.ts` | 节点多维度分类 | `analyzeNodes()` |
| `analysis/active-countries.ts` | 地区阈值过滤与权重排序 | `getActiveCountryNames()` |
| `analysis/prefer-nodes.ts` | `prefer` 优先节点正则匹配（Fork 扩展） | `collectPreferNodes()` |
| `domain/proxy-group.ts` | 代理组构造工厂（字段顺序与空候选兜底集中管理） | `buildGroupByType()`, `selectGroup()`, `urlTestGroup()`, `fallbackGroup()` |
| `builders/selectors.ts` | 各策略组的基础候选列表 | `buildBaseLists()` |
| `builders/proxy-groups.ts` | 代理组组装（前置/服务/尾部/地区） | `buildProxyGroups()` |
| `builders/rules.ts` | 路由规则构建 | `buildRules()` |
| `builders/rule-filter.ts` | `include`/`exclude` 规则裁剪与代理组/规则集联动剔除（Fork 扩展） | `shouldKeepRule()`, `filterProxyGroupsByRules()`, `filterRuleSetsByRules()` |
| `builders/rule-set` 引用 | 规则集名称受 `RuleSetKey` 约束，改名可编译期报错 | — |
| `builders/dns.ts` | DNS 核心配置生成与上游字段合并 | `buildDns()` |
| `builders/sniffer.ts` | 域名嗅探配置 | `snifferConfig` |
| `builders/tun.ts` | TUN 模式配置 | `buildTunConfig()` |
| `builders/full-config.ts` | `full=true` 时追加的完整内核参数 | `buildFullConfig()` |
| `builders/geox.ts` | GeoIP/GeoSite/MMDB/ASN 数据源地址 | `geoxUrl` |
| `builders/config.ts` | 最终配置组装（含 GLOBAL 组追加） | `assembleConfig()` |
| `utils/primitives.ts` | 通用工具函数 | `buildList()`, `parseBool()`, `parseNumber()`, `isNotNull()` |
| `utils/regex.ts` | 正则匹配工具 | `createCaseInsensitiveNodeMatcher()` |
| `scripts/yaml-generator/generator.ts` | 静态 YAML 覆写文件生成器 | 穷举参数组合，生成 `yamls/` 目录下的 192 个 YAML 配置文件；支持 `LIMIT_COMBOS` 限制生成数量 |
| `data/honk-groups.ts` | honk 输出专用的组名/策略/地区映射 | `HONK_GROUP_NAMES`, `HONK_POLICIES`, `toHonkName()`, `requireHonkName()`, `honkCountryName()` |
| `types/honk.ts` | honk 构建层需要的类型 | `HonkScriptArgs`, `HonkFileContext`, `HonkRequestContext`, `HonkRuntimeOptions`, `HonkBuildContext`, `InlineRuleSetMap`, `HonkGroupSpec` |
| `args/honk-schema.ts` | honk 独有参数的默认值 | `HONK_ARG_DEFAULTS` |
| `args/honk-parse.ts` | honk 独有参数的解析 | `buildHonkRuntimeOptions()`；内部按「显式 subscription → 文件下载地址 → 基础地址+来源」解析订阅 URL |
| `builders/honk/` | honk `config.dae` 文本构建层 | `filter.ts` 生成 filter 表达式；`groups/rules/dns.ts` 分段渲染；`render.ts` 拼装 banner + `include { system.dae }` + 四段策略；`script.ts` 共享生成逻辑；`file-scope.ts` Sub-Store 文件作用域胶水（读 `$content` → 写回 `$content`） |
| `main-honk.ts` | honk 覆写的运行时入口（`convert-honk.js` / `convert-honk.min.js`） | Sub-Store 文件作用域入口 `applyFileScope()`；非 Sub-Store 环境才注册 `globalThis.main`；同时导出 `runHonkEntry()` 供测试直接调用 |
| `generated/honk-rulesets.ts` | 自维护 `ruleset/*.list` 的编译期内联产物 | `INLINED_HONK_RULESETS`；由 `scripts/generate-honk-rulesets.mjs` 写入，已提交到 git |
| `scripts/generate-honk-rulesets.mjs` | 将 `ruleset/*.list` 转写为 `generated/honk-rulesets.ts` | `npm run generate:honk-rulesets`；`npm run build` 会自动先跑一次 |
| `tests/` | 轻量单元测试（`node --import tsx --test`） | 覆盖参数解析、节点分类、代理组构造、规则/DNS/TUN、最终组装 |

---

## 设计决策

### 模块化与「改一处不影响别处」

- **声明式数据与逻辑分离**：新增/调整一个服务代理组，只需在 `data/service-groups.ts` 增加一条记录，无需改动组装逻辑；调整图标只需改 `data/icons.ts`；调整参数默认值只需改 `args/schema.ts`。
- **规则集强类型**：`rules.ts` 中所有 `RULE-SET` 引用都通过 `ruleSet(key, target)` 生成，`key` 受 `RuleSetKey` 约束，规则集改名或拼写错误会在编译期报错。
- **字段顺序集中管理**：代理组的键插入顺序决定 YAML 输出顺序，因此各类代理组的字段顺序统一由 `templates/proxy-group.ts` 的模板函数保证，测试中亦有断言锁定。
- **空代理组兜底集中管理**：`base-lists.ts` 只负责生成候选列表，允许出现空列表；`templates/proxy-group.ts` 的 `normalizeNodeSource()`（以及经其处理的 `buildGroupByType()`）在既无显式 `proxies` 又未启用 `include-all` 时统一补入 `DIRECT`，确保最终不会输出空组。
- **类型按域拆分**：`types/args.ts`、`types/proxy.ts`、`types/clash.ts` 各自独立，避免单文件成为全局改动的耦合点。

### 落地/非落地自动检测

`dialer-proxy` 在 Clash 链式代理中表示当前节点通过指定代理拨号。脚本据此自动区分：

- 包含 `dialer-proxy: "前置代理"` 字段的节点 → **落地节点**（目标/出口节点），归入「落地节点」组
- 其余所有节点 → **非落地节点**（中继/普通节点），归入国家地区分组和「前置代理」组

变量 `landing` 为 `true` 当且仅当存在落地节点（`landingNodes.length > 0`）。只要出现落地节点，就会生成「落地节点」与「前置代理」组；全落地时地区分类为空，「前置代理」组仅保留 `DIRECT`。地区与低倍率分类始终只扫描非落地节点。

### 节点分类

节点在进入配置构建阶段前，由 `analyzeNodes()` 经过四个独立维度的分类，产出一个 `NodeAnalysis`：

1. **落地/非落地** — 决定节点归属的代理组类型。当 `landing = true` 时，后续的国家和低价节点分类只扫描非落地节点（即落地节点不参与按国家分发）。
2. **国家/地区** — 通过正则匹配节点名称中的地理位置关键字，将节点归入对应的国家/地区分组。匹配规则定义在 `countriesMeta` 中。
3. **低价节点** — 匹配特定正则 (`LOW_COST_NODE_MATCHER`) 的节点归入低价策略组，供用户按需选用。
4. **Tailscale** — `type: "tailscale"` 的节点单独归入 Tailscale 代理组；只有检测到此类节点时才生成该组及对应的规则。该组默认 `hidden: true`，且 Tailscale 节点不参与国家/低价分类与常规候选列表。

这些分类维度相互独立，构建阶段通过组合它们来生成完整的代理组树。

分类结果还会派生 `regionLayout`：通过 `threshold` 的地区数 ≥ 2 时为 `grouped`，为每个地区生成 `${地区}节点` 组，并保留「手动选择」组；不足 2 个时为 `flattened`，不生成任何地区组，`选择代理`、`自动选择`、`故障转移` 直接引用非落地节点（不含 Tailscale），同时不再生成与 `选择代理` 高度重合的「手动选择」组。服务组同样按 `regionLayout.groupedCountries` 判断目标地区组是否存在，避免引用已展平的地区组；展平模式下服务组的 `defaultProxies` / `defaultProxiesDirect` 也不再引用 `选择代理`，而是直接携带同一份展平节点来源。若存在「低倍率节点」组，「静态资源」组会将其置于候选首位，其余候选保持正常顺序；同理，若存在「美国节点」地区组，「AI服务」组会默认将其置于候选首位（美国优先，其余候选保持正常顺序），若存在「日本节点」地区组，「任天堂」组会默认日本优先。

### Tailscale 集成

当订阅中存在 `type: "tailscale"` 的节点时，脚本会：

- 创建只包含 Tailscale 节点的「Tailscale」代理组（默认 `hidden: true`）；
- 将 Tailscale 节点从「手动选择」、展平模式下的 `选择代理` / `自动选择` / `故障转移` / 服务组、地区组、低倍率组及「前置代理」等常规候选中排除（`regex=true` 时通过 `exclude-filter` 排除）；
- 为 `100.64.0.0/10`、`fd7a:115c:a1e0::/48` 和 `ts.net` 添加定向分流规则；
- Tailscale 存在时不排除对应地址段，使其能够交由 Tailscale 代理组处理；不存在时则排除这些地址段，避免无效的路由进入 TUN。

没有 Tailscale 节点时，上述代理组和分流规则不会生成；TUN 仍输出统一的基础配置，并额外排除 Tailscale 地址段与局域网地址段。

### PT 站点分流

PT 不作为独立的布尔开关，而是与 `EHentai`/`Weibo` 完全同构的一条普通规则：`buildRules()` 规则列表中的 `RULE-SET,PT,PT站点` 默认存在，因此：

- 「PT站点」`select` 代理组在 `catalog/service-groups.ts` 中与其余服务组一同声明，候选列表使用 `defaultProxiesDirect`（`DIRECT` 优先，允许手动切代理）；
- `exclude=PT` 时，规则、`rule-providers` 与代理组均由已有的 include/exclude 联动过滤逻辑一并剔除；
- `include` 白名单模式下，`PT` 与其他规则标识一样需显式列出才会保留。

域名集合为本仓库自维的 `ruleset/PT.list`（对齐 `EHentai`/`Weibo` 等自有规则集的托管方式），便于 Fork 者直接增删站点。PT 只覆盖域名层面的站点分流：BT/PT 下载数据面向公网 peer，端口由对端随机分配，无法靠域名/端口规则可靠识别，因此不注入内网或端口的强制直连规则，也不修改 TUN 路由排除配置。

### 规则过滤与优先选路（Fork 扩展）

以下两个能力属于本 Fork 的扩展，实现集中在 `builders/rule-filter.ts` 与 `analysis/prefer-nodes.ts`，对上游模块只保持最小接入点，便于后续同步上游。

**`include` / `exclude` 联动过滤**：过滤发生在最终组装阶段（`builders/config.ts`），链路为「规则 → 代理组 → 规则集」：

1. `buildRules()` 按标识（规则集名、GEOSITE/GEOIP 键、`DOMAIN-SUFFIX` 域名）裁剪规则，基础规则（私有地址、CN 直连、`MATCH`）始终保留；QUIC 拦截、AdGuard DNS 上游定向分流与 Tailscale 定向分流规则不参与裁剪。
2. 由裁剪后的规则反推被引用的代理组，剔除未使用的服务组；基础设施组（`选择代理`/`手动选择`/`自动选择`/`故障转移`/`Final`/`低倍率节点`/`前置代理`/`落地节点`/`GLOBAL`/`优先选择`/`Tailscale`）与地区组始终保留，否则选路体系会失去基石。
3. 清理保留组候选列表里指向已删除组的悬空引用；列表被清空且未启用 `include-all` 时补入 `DIRECT`，与 `domain/proxy-group.ts` 的空组保护一致。
4. `rule-providers` 只保留仍被 `RULE-SET` 引用的条目，避免客户端下载无用规则集。

`GLOBAL` 组在裁剪之后追加，因此其候选也不会包含被剔除的组。两个参数都不传时过滤完全不启用，输出与上游行为一致。

**`prefer` 优先选路**：`collectPreferNodes()` 在节点分类阶段匹配订阅节点名称（支持正则、大小写不敏感，并捕获编译/匹配异常），命中集合不含 Tailscale 节点（沿用上游「Tailscale 不进入常规候选」的约束），命中的节点组成「优先选择」`fallback` 组（候选为「命中节点 + `自动选择`」）并置于代理组列表首位，同时排在 `选择代理` 候选首位；未传参或无命中节点时不生成该组。`include` 解析结果为空集（如 `include=,`）时归为「未启用」，不会输出几乎没有分流规则的配置。

### 数据流

- **分类结果即唯一数据源**：`analyzeNodes()` 一次性返回 `NodeAnalysis`，后续构建阶段不再回读 `config.proxies`，保证判定依据可追溯。
- **`NODE_SUFFIX` 仅在展示层添加**：`"节点"` 后缀（如「香港」→「香港节点」）只在 `buildBaseLists()` 与 `buildProxyGroups()` 中通过 `countryGroupName()` 拼接，分类层完全不涉及此概念。
- **数据优于标志**：接收节点信息的参数统一使用具体数据（如 `landingNodes: ProxyNode[]`、`countryNodes: Record<string, ProxyNode[]>`）而非布尔值；布尔标志（如 `landing`）由数据推导得出。
- **节点字段重写仅在组装层**：`udp` 参数由 `buildProxies()` 在 `assembleConfig()` 输出 `proxies` 时改写各节点的 `udp` 字段；节点分类与代理组构建不依赖 `udp` 字段，地区划分、链式代理判定与候选列表均不受影响。

### args 的默认值

所有 URL 参数都有明确的默认值，集中在 `args/schema.ts` 的 `ARG_DEFAULTS`，由 `buildFeatureFlags()` 解析并回填。当前默认值包括：

- `grouptype=1`（`url-test`）；若未指定 `grouptype`，仍兼容旧的 `loadbalance` 参数；
- `fakeip=true`；
- `dns=true`（内核接管 DNS；`dns=false` 时仅输出 `enable: false` 并将 TUN 的 `dns-hijack` 显式置空、`dns-mode` 写 `disabled`——内核默认值 `["0.0.0.0:53"]` 会劫持全部 53 端口流量，sing-tun 还会把省略的 `dns-mode` 默认解析为 hijack 并接管系统级 DNS（systemd-resolved / Windows NRPT 等），省略这两键均无法关闭——DNS 交给系统本地服务，流经内核的 53 端口流量按普通流量分流）；
- `threshold=2`，少于两个节点的地区不会生成地区组；过滤后不足 2 个地区时整体展平；
- `adblock=3`（AWAvenue 去广告规则）；
- `udp=1`（保持节点 `udp` 字段原样，不注入也不改写）；
- `ipv6`、`full`、`keepalive`、`quic`、`regex`、`tun` 默认关闭。

本 Fork 新增的 `include`、`exclude`、`prefer` 没有默认值：不传参时分别表示「不过滤规则」与「不启用优先选路」。`include` 与 `exclude` 同时传入时 `include` 优先。

布尔参数接受 `true`/`false` 和 `1`/`0` 形式；`grouptype`、`adblock`、`udp` 为多态数字参数，在 `parse.ts` 中做白名单校验，非法值回退默认值。

### 上游配置继承

脚本不会无条件覆盖上游配置的全部字段：

- 始终保留上游 `hosts`；
- 在生成 DNS 配置后，合并上游的 `nameserver-policy`、`proxy-server-nameserver-policy`、`proxy-server-nameserver` 和 `fake-ip-filter`（列表字段会去重）；
- 脚本生成的 DNS 核心设置（如增强模式、IPv6 开关和默认 DNS 列表）保持优先级。

当 `dns=false` 关闭内核 DNS 接管时，上述 DNS 生成与继承整体跳过，`dns` 段只输出 `enable: false`（解析交给系统本地 DNS 服务），TUN 侧的 `dns-hijack` 显式置空为 `[]`、`dns-mode` 写 `disabled`——mihomo 的 `DefaultRawConfig()` 为省略的 `dns-hijack` 预置了 `["0.0.0.0:53"]`（劫持全部 53 端口流量），sing-tun 的 `DNSModeOrDefault()` 会把省略的 `dns-mode` 默认解析为 hijack（`AutoRoute` 且非 darwin），只有显式写空/写 disabled 才能关闭这两层接管。

这样既能维持脚本的统一 DNS 行为，也能保留订阅提供方针对特定域名的策略。

### YAML Generator 的参数

静态 YAML 配置文件通过 `scripts/yaml-generator/generator.ts` 穷举参数组合生成：

| 参数 | 可选值 | 数量 |
|------|--------|------|
| `ipv6` | true / false | 2 |
| `full` | true / false | 2 |
| `keepalive` | true / false | 2 |
| `fakeip` | true / false | 2 |
| `quic` | true / false | 2 |
| `tun` | true / false | 2 |
| `dns` | true / false | 2 |
| `grouptype` | select / url-test / load-balance | 3 |
| `adblock` | 0 / 1 / 2 / 3 | 4 |

共计 2⁷ × 3 × 4 = 1536 个 YAML 文件。`landing` 不在 FLAGS 中——YAML 生成器使用 `fake_proxies.json` 中的模拟节点数据自动判定。生成时固定启用 `regex: true`，因为静态配置无法预知实际订阅的节点名称。模拟数据覆盖多个地区，因此静态 YAML 产物仍走分组模式；展平分支由单元测试覆盖。

`dns` 不进基础文件名：`dns=true` 的组合沿用不带 dns 段的历史文件名（历史发布过的 URL 永久有效），仅 `dns=false` 的组合追加 `_dns-0` 后缀区分。

`udp` 刻意不纳入参数组合：生成器在写出前会删除 `proxies`，节点级 UDP 改写对静态产物完全不可见，纳入组合只会使文件数乘以 3 而内容不变。该参数仅作用于 JS 动态覆写。

---

## 输出模式

本项目支持两种部署方式，分别适用于不同使用场景：

### JS 动态覆写（convert.js）

**主要模式。** 运行于 Substore 等订阅转换工具的脚本执行环境（如 Loon、Surge 的脚本功能）。脚本动态分析上游订阅传入的**真实代理节点列表**，根据节点名称中的地理位置关键字和属性字段（如 `dialer-proxy`）实时分类，并生成包含完整代理组、规则、DNS 及 TUN 配置的 Clash 配置。

这是推荐的使用方式，原因在于：

- 节点分类结果始终反映当前订阅的实际状态，新增或失效的节点会自动归入对应分组
- 代理组可直接枚举具体节点名称（`regex: false`），比正则过滤更精确
- 支持完整的运行时参数覆盖（通过 URL hash 传参）

### 静态 YAML 覆写（yamls/*.yaml）

**备用模式。** 通过 `scripts/yaml-generator/generator.ts` 预先生成的 YAML 配置文件，存放在 `yamls/` 目录下。这些文件使用 `scripts/yaml-generator/fake_proxies.json` 中的模拟节点数据穷举所有参数组合生成，供无法运行 JS 脚本的客户端直接引用。

生成器异步读取输入、清理旧文件并按参数组合顺序写入 YAML。`convert.js` 只读取和执行一次，各组合复用同一个 VM 上下文，转换和 YAML 序列化仍同步执行。

YAML 模式的特点：

- 地区组使用正则过滤（`include-all` + `filter`），「手动选择」组使用 `include-all`，而非枚举具体节点名称——这是静态文件无法预知真实节点列表的必然选择
- 所有参数组合已预编译，用户只需选择对应的 YAML 文件 URL
- 不依赖脚本运行时，兼容性最广

两种模式共享同一套 `data/` 与 `builders/` 逻辑，区别仅在于运行时的数据来源和过滤方式。

### honk 动态覆写（convert-honk.js）

**面向 [daeuniverse/honk](https://github.com/daeuniverse/honk) 客户端的产物**（honk 是 dae 的 Rust + eBPF 重写，配置语法沿用 dae，文件后缀 `.dae`）。honk 本身不执行 JS、也不能从 URL 拉 `config.dae` 本体，但 Sub-Store 侧可以把文件作用域里的 `$content` 原样当响应体吐出来。本项目的 honk 入口 `main-honk.ts` 与 Clash 侧的 `main.ts` **共用同一套参数解析与节点分类**，分叉只在「产物是什么」与「怎么把产物送出去」。

与 mihomo 分支共享：参数解析 `buildFeatureFlags` / 节点分类 `analyzeNodes` / 国家与服务目录 `catalog/countries` / `catalog/service-groups` / `catalog/rule-sets` / `catalog/low-cost`；分叉点只在构建层：mihomo 走 `builders/{config,proxy-groups,rules,dns,tun,sniffer,full-config,geox}.ts`，honk 走 `builders/honk/*`。

#### 输出通道：为什么 honk 不能像 mihomo 那样返回对象

mihomo 覆写返回**对象**，Sub-Store 用 `YAML.safeDump(main(config))` 序列化，得到 Clash YAML——这正是 mihomo 要的。honk 要的是 `config.dae` 文本，它**不是 YAML**，走同一条路只会被包成 `|-` 块标量，honk 解析不了。

Sub-Store 实际执行脚本的位置是 `ScriptOperator.nodeFunc`：脚本被**原样内联**进 `operator` 函数体，文件作用域里拿到 `$content` / `$files` / `$options` / `$file`，执行完 `$content` 就是响应体。于是 honk 走这条通道：

```
SubStore  ScriptOperator.nodeFunc
   │  if ($file.type ∈ {mihomoConfig, mihomoProfile}) {
   │      <脚本原样内联>
   │      if (typeof main === 'function')            ← 只有全局有 main 才会进
   │          $content = YAML.safeDump(await main(config))   ← 会把文本 YAML 化
   │  } else {
   │      <脚本原样内联>                              ← 「文件」类型走这里
   │  }
   ▼
convert-honk.js  在文件作用域里：读 $content（上游 Clash YAML）→ 生成 config.dae → 写回 $content
```

对应到代码：

| 环节 | 位置 |
| --- | --- |
| 判定是否在 Sub-Store 作用域 | `main-honk.ts::isSubStoreScope()`（`typeof $arguments !== "undefined"`） |
| 文件作用域入口 | `main-honk.ts::applyFileScope()` |
| 抑制全局 `main` | `main-honk.ts::suppressGlobalMainLookup()`——把 `globalThis.main` 置空，避免被 `safeDump` 覆盖（mihomo 脚本每次运行会重新注册自己的 `main`，互不影响） |
| 解析上游内容取节点 | `builders/honk/file-scope.ts::buildHonkFileScope()`——优先用 Sub-Store 注入的 `yaml` 解析 Clash 配置，退化时用 `ProxyUtils.parse` |
| 共享生成逻辑 | `builders/honk/script.ts::buildHonkFromConfig()`（`main(config)` 与文件作用域共用） |

**注意**：脚本挂在订阅/组合订阅（节点列表作用域）时不会生效——那里逐节点执行脚本，没有 `$content`。此时脚本会在日志里提示一次「请挂到文件上」。

`tests/substore-scope.test.ts` 完整复刻了 Sub-Store 的 `nodeFunc` 执行方式（含 `safeDump(await main(config))` 分支），用真实构建产物断言「响应体是裸 `config.dae`、不是 YAML、也没有 `|-` 前缀」。

#### 只输出策略骨架，不输出部署层

honk 的 `config.dae` 一共八段：`global` / `subscription` / `node` / `group` / `dns` / `routing` / `assets` / `experimental`。本项目只写**策略相关的四段**（`subscription` / `group` / `dns` / `routing`），`global` 与 `experimental` 属于部署层（网卡、数据目录、面板监听地址与口令），**交给同目录下的 `system.dae`**，本项目的 `config.dae` 顶部固定写：

```
include {
    system.dae
}
```

honk 会把 `system.dae` 里的段与本体自动合并（参见 [honk 配置指南](https://github.com/daeuniverse/honk/blob/main/doc/zh/configuration.md#使用-include-拆分配置)：后出现的标量 key 覆盖先前的，集合条目按顺序追加）。好处：

- **部署层变更不需要重跑本项目**：换网卡、改面板口令、开/关 API 都不影响策略骨架，直接改 `system.dae` + `SIGHUP`；
- **多设备共用同一份策略**：同一个 Sub-Store Override URL 可以给 OpenWrt 主路由与 x86 旁路由共同拉，各自的 `system.dae` 写自己环境的网卡与面板地址；
- **luqi-app-honk 等托管面板兼容**：OpenWrt 上 luci 面板依赖 `system.dae` 存在来写监听端口与 API 开关，本项目不写 `global/experimental` 就不会冲突。

#### 三段式参数体系

honk 入口的 `$arguments` 同时包含三类参数，互不干扰：

| 类别 | 字段 | 解析器 | 默认值 |
| --- | --- | --- | --- |
| 与 mihomo **同义** | `grouptype` / `threshold` / `ipv6` / `quic` / `adblock` / `include` / `exclude` / `prefer` | `args/parse.ts::buildFeatureFlags()` | 与 mihomo 分支一致，`args/schema.ts::ARG_DEFAULTS` |
| **honk 独有（策略）** | `subscription` / `sub-*` / `policy` / `tolerance` / `idle-timeout` / `check-url` / `interrupt` / `dns-*` | `args/honk-parse.ts::buildHonkRuntimeOptions()` | `args/honk-schema.ts::HONK_ARG_DEFAULTS` |
| **honk 会忽略 / 已迁到 `system.dae`** | `landing` / `fakeip` / `tun` / `sniffer` / `keepalive` / `full` / `regex`（本身无对应）；`lan-iface` / `wan-iface` / `dial-mode` / `data-dir` / `log-level` / `native-*` / `clash-*`（已迁到 `system.dae`） | 不读取 | — |

两个解析器都只取自己关心的键，多余字段自然丢弃；honk 入口先跑 `buildFeatureFlags` 得到 `flags`，再把 `flags` 一并传给 `buildHonkRuntimeOptions(args, flags)`，用于 `#policy` 缺省时回退到 `HONK_POLICIES[flags.groupType]`（默认 grouptype=1 → `score`）。完整的 honk 参数列表与默认值见 [`README.md`](../README.md#honk-支持的传参)。

#### 订阅连接自动关联（请求地址反推 + `$file`）

honk 没有 rule-provider，节点更新靠 `subscription {}` 里的 URL 定时重拉；手动传完整 `#subscription=<url>` 又要在 SubStore 里复制一份下载地址，改 URL 后容易忘了同步。因此订阅地址按下面的优先级自动解析（`args/honk-parse.ts::resolveSubscriptionUrl()`）：

| 优先级 | 来源 | 说明 |
| --- | --- | --- |
| 1 | 显式 `#subscription=` | 永远胜出 |
| 2 | 文件自身的下载地址（`$file.url`） | 「文件」类型下用户填的远程 URL 本身就是 SubStore 下载链接，去掉查询串即可 |
| 3 | 基础地址 + `$file` 来源 | 基础地址 = `#sub-base=` 或**从当前下载请求反推**；来源 = `$file.sourceType` / `$file.sourceName` |
| 4 | 占位 URL | `https://example.com/your-subscription`，产物里带提示 |

第 3 条里的「反推」是自动化关联的关键：SubStore 处理文件下载时会把当前请求快照放进 `$options._req`（`url` + `headers`）。文件下载路由是 `/api/file/<name>`（分享路由是 `/share/file/<name>`），把这一段去掉剩下的就是服务基础地址：

```
请求 URL   http://sub.192-168-1-184.nip.io/tdtVuezFG/api/file/honk
Host 头    sub.192-168-1-184.nip.io
反推基础   http://sub.192-168-1-184.nip.io/tdtVuezFG
拼出订阅   http://sub.192-168-1-184.nip.io/tdtVuezFG/download/collection/full
```

协议优先取 `x-forwarded-proto`（反向代理场景），其余按 `http` 处理。`$file.sourceType` 为 `collection` 时拼 `/download/collection/<name>`，`subscription` 时拼 `/download/<name>`；`local`/`remote`/`none` 没有独立可重拉地址，不参与拼接。

因此**正常使用时一个参数都不用传**：把脚本挂到「文件」上，产物里的 `subscription { my_sub: '…/download/collection/<name>' }` 就已经指向你那份组合订阅。只有在定时同步等拿不到请求地址的场景才需要手动补 `#sub-base=`。

#### 自动选择类组的默认策略：score

honk 官方定义的 `policy` 有五种规范值（`selector` / `urltest` / `loadbalance` / `fallback` / `score`），每种还带若干兼容写法（`fixed(N)` / `min_moving_avg` / `roundrobin` 等），完整白名单见 `catalog/honk-groups.ts::HONK_POLICY_VALUES`。本项目**默认让自动类组（Auto / 地区 / 服务 / LowCost / Final）统一使用 `score`**：

- `score` 是 honk 相较 dae 新增的策略，会基于实际业务可靠性 + 新鲜目标质量 + 有界验证选成员；
- 与 mihomo 分支 `grouptype=1` 的“自动选”语义最匹配（mihomo 侧就是 `urltest`，honk 侧 `score` 比 `urltest` 更贴“自动”预期）；
- 需要回到 dae 经典 `min_moving_avg` 语义，传 `#policy=urltest` 或 `#policy=min_moving_avg` 即可；
- 需要轮换出口，传 `#policy=loadbalance`；
- `Select` 与 `Fallback` 两个组不受 `#policy` 影响（面板上手动切 / 按顺序取首个存活，语义固定）。

URLTest/Score 的调优字段也全部参数化：`#tolerance=<ms>` / `#idle-timeout=<s>` / `#check-url=<https://...>` / `#interrupt=true|false`。`Select` / `Fallback` 不会写这些字段（honk 会忽略并打 warning），只在自动选类组上输出。

#### 自维护 ruleset 的内联链

honk 没有 `rule-provider`，项目自带的 `ruleset/*.list`（`PT` / `TikTok` / `EHentai` / `Weibo` / `SteamFix` / `AdditionalFilter` / `AdditionalCDNResources` / `AdditionalGitHub` / `AdditionalAIServices`）必须在**编译期**烘到 JS bundle 里，才能让运行时产物包含完整域名列表：

```
ruleset/PT.list
   │
   ▼ scripts/generate-honk-rulesets.mjs   (npm run build 会自动先跑一次)
generated/honk-rulesets.ts  (INLINED_HONK_RULESETS)
   │
   ▼ import
main-honk.ts
   │
   ▼ buildHonkDae(ctx, INLINED_HONK_RULESETS)
builders/honk/rules.ts  → inlineRuleSet(entries, target) → domain(full|suffix|keyword: …) -> Group
```

`generated/honk-rulesets.ts` 已**提交到 git**，避免克隆后必须先 `npm run build` 才能 `npm test`；修改 `.list` 文件后 `npm run artifacts` 会自动重生成。外部 rule-provider（`ADBlock` / `GFWList` 等）在产物里降级为 `geosite: category-ads-all` / `geolocation-!cn` 近似；无法近似的外部源（`SogouInput` / `StaticResources` / `CDNResources`）以 `# [honk] ...` 注释提示。

#### honk 的组语义：`filter` 决定成员，`policy` 决定选法

honk 的组没有 mihomo 的「候选列表」概念，成员只能靠 `filter` 表达式命中（见 honk
[groups.md](https://github.com/daeuniverse/honk/blob/main/doc/zh/reference/groups.md)）：

| filter 形态 | 含义 | 本项目用在哪 |
| --- | --- | --- |
| `name(regex: '…')` | 按节点名筛节点 | 地区组、低倍率组、Prefer 组 |
| `group('Select', 'HK', …)` | 把嵌套组加入候选：每个嵌套组贡献它自身策略当前选出的那个叶节点 | `Auto` / `Fallback` / `Select` / 服务组 / `Final` |
| `name(direct)` | 把注入的 `direct` 出站收进候选（只有按名字写出的过滤器才会收入它） | `Select` / 服务组 / `Final` |
| `!name(regex: '…')` | 取反 | 「全订阅节点，但排除机场元信息条目」 |

不同 `filter:` 行之间是「或」关系，同一行内用 `&&` 连接谓词。产物的层级与 mihomo 侧
一一对应（`builders/honk/groups.ts::buildHonkGroupSpecs()`）：

```
<地区>   地区组   —— name(regex: '<中文国名>')（policy: #policy）
Other    未分类   —— 不属于任何已知地区的节点（policy: #policy）
Auto     自动选择 —— 候选是各地区组与未分类组（policy: #policy，默认 score）
Manual   手动选择 —— 唯一持有全部节点的组（policy: select）
Prefer   优先选择 —— 仅在 prefer 参数命中时生成
Select   选择代理 —— 优先选择 / 自动选择 / 地区 / 未分类 / 手动选择
                    （policy: select，default: Prefer 或 Auto，final: direct）
<服务组> 服务组   —— 选择代理 / 地区 / 未分类 / 手动选择 / 直连
                    （policy: select，default: 首个候选，直连优先的服务为 direct）
Final    兜底     —— 选择代理 / 地区 / 未分类 / 手动选择 / 直连
                    （policy: select，default: direct，final: direct）
```

关于「直连」：honk 在启动时注入 `direct` 与 `block` 两个**保留出站**（固定保留 ID，不是
订阅节点），组不会自动纳入它们，只有精确匹配名称的 `filter: name(direct)` 才会选中。
由于它们不参与 TCP 探测，面板上没有健康/延迟数据，因此会显示为「不可用」——这只是
展示上的现象，作为路由出口与组成员都完全可用。

要点：

- **全量节点只存在于 `Manual` 组**；其余组都靠 `group(...)` 嵌套引用别的组，成员互不相同。
  如果服务组继续用全量节点 filter，所有组会退化成同一张候选池，分流就失去意义——这也是
  本项目早期 honk 产物的缺陷。
- **地区匹配保持简单**：上游节点通常已由重命名脚本（如 Keywos/rule 的 `rename.js`）规范化为
  「国名 + 关键词 + 序号」（`香港 01`、`🇭🇰 香港 IPLC 02`），因此地区组直接按**中文国名**
  匹配（`name(regex: '香港')`），不必套用 `countriesMeta.pattern` 那套庞大的同义词正则——
  honk 侧的 `countryFilter()` 与 mihomo 侧各走各的。
- **`Other`（未分类）组兜底**：名字里没有已知国名、或属于本项目未收录地区（如「亚美尼亚」
  「波多黎各」）的节点，在这里都有归属，不会只落在「手动选择」里被自动选路忽略。
  它的 filter 是「排除所有已知国名 + 排除机场元信息」，比逐个列节点名更短也更稳定。
- `Auto` 的候选是地区组与未分类组、`Select` 再包住 `Auto` / 地区 / 手动选择，与 mihomo 侧
  「自动选择 = [地区组…]」「选择代理 = [自动选择, 地区组…, 手动选择, DIRECT]」同构，
  面板上可以逐层手动指定。
- **honk 侧不生成「故障转移」与「低倍率节点」组**（`HONK_GROUP_NAMES` 里置 `null`）：
  前者与 `Auto` 候选完全重复，后者只是节点的一个属性，单独建组并挂进每个服务组会在面板上
  多出一堆重复入口。mihomo 侧不受影响。
- 地区组**只要该地区有节点就建组**：建组的边际成本为零（一条 filter），而按 mihomo 侧的
  `threshold`（地区节点数下限）与「至少两个地区才分组」丢弃地区，会让「每区只有一两个节点」
  的订阅一个地区组都没有，用户没法按地区挑。
- `include` / `exclude` 裁掉规则后，不再被任何规则引用的服务组也不再生成（与 mihomo 侧
  `filterProxyGroupsByRules()` 同语义）。
- 声明顺序保证被嵌套引用的组一定在引用方之前（honk 对未知嵌套 tag 会以
  `invalid-nested-group-reference` 拒收配置）。

#### honk 的 DNS 段：不用系统 DNS，也不禁用 IPv6

`builders/honk/dns.ts` 生成 `dns {}` 段，两个上游都显式声明（第一个 `upstream` 块会替换
honk 内置条目，所以系统解析器不会再被用到）：

- `default` → `direct`（国内 DNS 直连查询），`remote` → `opts.dnsRemoteExit`（默认 `Select`）；
- 请求路由**第一条**是 `qname(suffix: nip.io) -> default`——自建 SubStore 等内网域名走
  default 上游直连解析；
- 请求路由里**没有 `-> asis`**（asis 会拿原始目的地址回查系统解析器），所有查询都落在
  `default` 或 `remote` 上；
- `#ipv6=false` 时写 `ipversion_prefer: 4`（偏好 IPv4，**保留 IPv6 回退**），而不是
  `qtype(aaaa) -> reject`——后者会真的把 IPv6 地址禁掉。

#### Clash → honk 的语义映射

| Clash 侧概念 | honk 输出侧的处理 |
| --- | --- |
| `proxy-groups` 候选列表（引用其他组） | honk 没有候选列表，成员只能靠 `filter` 命中：`name(regex: '…')` 按节点名筛、`group('Select', 'HK', …)` 嵌套引用其它组、`name(direct)` 收进直连。各组的嵌套候选与 mihomo 侧一一对应 |
| 地区代理组 | `name(regex: '<中文国名>')`——节点名已由上游重命名脚本规范化，按国名匹配即可；**只要该地区有节点就建组**（不受 `threshold` 与「至少两个地区」约束） |
| 未收录地区 / 无地区关键词的节点 | 归入 `Other`（未分类）组：`!name(regex: '<已知国名>') && !name(regex: '<机场元信息>')`，保证不被忽略，且 `Auto` 也会把它纳入候选 |
| 服务代理组 | `group('Select', <各地地区组>, 'Manual')` + `name(direct)`；`policy: select`，默认成员取 mihomo 侧候选列表的第一个（直连优先的服务为 `direct`）；哔哩哔哩/巴哈姆特/TruthSocial/AI服务按 mihomo 侧的地区偏好给候选（AI服务为美国优先，默认成员 `US`，无美国节点时回落 `Select`） |
| 「手动选择」组 | honk 保留该组（`Manual`），它是**唯一持有全部节点**的组；`Auto` / `Select` / 服务组 / `Final` 都只引用它与地区组 |
| 「故障转移」/「低倍率节点」组 | honk 侧**不生成**（`HONK_GROUP_NAMES` 置 `null`）：前者与 `Auto` 候选重复，后者只是节点属性，单独建组只会在面板上多出重复入口 |
| `url-test` / `select` / `load-balance` | 分别对应 `min_moving_avg` / `select` / `loadbalance`；另有 `fallback`、`score`（Final 使用） |
| 中文/含空格组名 | honk 只允许 `[A-Za-z0-9]`；`HONK_GROUP_NAMES` 一次性映射为 ASCII 名（`AI`、`Crypto`、`TruthSocial` 等） |
| `GEOSITE,<code>,<group>` | `domain(geosite: <code>) -> <HonkGroup>`，保留 `@cn` 与 `!cn` 修饰符 |
| `GEOIP,cn,DIRECT` | `dip(geoip: cn) && !dport(53, 853) -> direct(must)`，避免误伤 DNS/DoT |
| `IP-CIDR` / `IP-CIDR6` | `dip(<cidr>) -> <HonkGroup>`（如 AdGuard DNS 段 → `Select`）；目标无 honk 对应组（如 Tailscale）时整条跳过 |
| `RULE-SET,<key>` | 项目自维护的 `ruleset/*.list` 编译期内联为 `domain(full\|suffix\|keyword: …)`；`ADBlock` 近似为 `geosite: category-ads-all`，`GFWList` 近似为 `geosite: geolocation-!cn`；其他外部 rule-provider（`SogouInput` / `StaticResources` / `CDNResources`）以注释提示 |
| `AdBlock` / `SogouInput` 代理组 | 不建组，路由层直接落到 `block` / `direct`，与 kenzok8 / qichiyuhub 模板一致 |
| `MATCH,<group>` | `fallback: <HonkGroup>` |
| QUIC 拦截 | `l4proto(udp) && dport(443) -> block` |
| `prefer`（Fork） | 命中时生成 `Prefer` 组：`policy: fallback`，`final: Auto` |
| `include` / `exclude`（Fork） | 与 mihomo 分支共用 `shouldKeepRule()`，在翻译到 honk 之前先把 Clash 侧规则列表裁一遍；裁剪后**不再被任何规则引用的服务组也不生成**（与 mihomo 侧 `filterProxyGroupsByRules()` 同语义），语义完全一致 |

#### 被丢弃的字段

honk 本身不包含下列概念，相关参数在运行时传不传都一样，`.dae` 产物里不产生输出：

- `landing` 与 `dialer-proxy` 链式代理（honk 无 dialer-proxy）；
- `Tailscale` 节点与 `100.64.0.0/10` 定向分流（honk 无 tailscale outbound）；
- `fake-ip` 引擎（honk 仓库 README 明确“no FakeIP engine”）、`sniffer`、`tcp-keep-alive`；
- `tun` 段（honk 是 eBPF 透明代理，开启 `nfqueue_enable` 与 `auto_config_kernel_parameter` 即可）；
- `manual`（手动选择）：`Select` 组已承担同类作用；
- `GLOBAL` 汇总组：`Final` 负责兜底。

产物 banner 里会重复写一份上述丢弃项的注释（一行提示），方便排查。

#### 与 `convert.js` / `yamls/` 的关系

| 方面 | `convert.js` / `convert.min.js` | `yamls/*.yaml` | `convert-honk.js` / `convert-honk.min.js` |
| --- | --- | --- | --- |
| 客户端 | Clash/Mihomo，支持 Sub-Store JS Override | 不支持 JS 的旧版 Clash 客户端 | honk（Linux eBPF 网关，OpenWrt / 软路由为主） |
| 入口文件 | `main.ts` | `scripts/yaml-generator/generator.ts` 包装 `convert.js` | `main-honk.ts` |
| 构建方式 | `scripts/build.mjs` 一次 esbuild | 依赖先跑 `npm run build` 产出 `convert.js`，再由 `vm.runInContext` 执行 | `scripts/build.mjs` 与 mihomo 同批次 esbuild，共享 `prebuild` 钩子写入 `generated/` |
| 输出形式 | Clash 配置对象 → YAML | 预先穷举的 192 份 YAML | 字符串 `config.dae`，Sub-Store 原样吐出 |
| 参数传递 | URL hash，与 `$arguments` 合并 | 不同文件对应不同参数组合 | URL hash，与 `$arguments` 合并 |
