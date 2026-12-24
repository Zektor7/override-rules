/*!
powerfullz 的 Substore 订阅转换脚本
https://github.com/powerfullz/override-rules

支持的传入参数：
- grouptype: 地区代理组类型（0=select 手动选择, 1=url-test 自动测速, 2=load-balance 负载均衡，默认 1）
  - 向后兼容：若未传 grouptype 但传了 loadbalance，则 loadbalance=true 映射为 grouptype=2，loadbalance=false 映射为 grouptype=1
- landing: 自动检测带 `dialer-proxy` 字段的节点，无需用户传参
- ipv6: 启用 IPv6 支持（默认 false）
- tun: 启用 TUN 模式（默认 false）
- full: 输出完整配置（适合纯内核启动，默认 false）
- keepalive: 启用 tcp-keep-alive（默认 false）
- fakeip: DNS 使用 FakeIP 模式（默认 true；传 false 时为 RedirHost）
- dns: 是否由内核接管 DNS（默认 true；传 false 时输出 dns.enable=false 并取消 TUN 的 dns-hijack，DNS 交给系统本地服务如 OpenWrt 的 dnsmasq，流经内核的 53 端口流量按分流规则匹配）
- quic: 允许 QUIC 流量（UDP 443，默认 false）
- threshold: 地区节点数量小于该值时不显示分组（默认 2；不足 2 个地区时自动展平）
- regex: 使用正则过滤模式（include-all + filter）写入各地区代理组，而非直接枚举节点名称（默认 false）
- include: 只使用指定的规则，多个用逗号分隔。示例：#include=ADBlock,Netflix,YouTube（与 exclude 冲突时优先）
- exclude: 排除指定的规则，多个用逗号分隔。示例：#exclude=EHentai,Weibo
- prefer: 优先选择节点（正则模式，单个或多个用逗号分隔）。匹配到的节点将组成 fallback 优先选路组，不可用时自动回退到自动选择组。示例：#prefer=香港.*01,台湾.*02
- adblock: 去广告规则（0=关闭，1=adrules.top，2=217heidai，3=AWAvenue，默认 3）
- udp: 调整节点 udp 参数（0=强制关闭，1=保持原样，2=强制开启，默认 1）
*/

import { buildFeatureFlags } from "./args/parse";
import { analyzeNodes } from "./analysis/classify";
import { buildBaseLists } from "./builders/base-lists";
import { assembleConfig } from "./builders/assemble";
import { buildProxyGroups } from "./builders/proxy-groups";
import type { ScriptArgs } from "./types/args";
import type { ClashConfig } from "./types/clash";

declare const $arguments: ScriptArgs;

/** 读取脚本环境传入的参数；未检测到时返回空对象以使用默认值。 */
function readRawArgs(): ScriptArgs {
	try {
		return $arguments;
	} catch {
		return {};
	}
}

/**
 * 覆写脚本入口。
 *
 * 流程：解析参数 → 节点分类 → 构建候选列表 → 构建代理组 → 组装最终配置。
 * @param config - 上游订阅配置
 */
function main(config: ClashConfig): ClashConfig {
	if (!Array.isArray(config.proxies)) {
		throw new Error("[powerfullz 的覆写脚本] 错误：Clash 配置中缺少有效的 proxies 字段");
	}

	const flags = buildFeatureFlags(readRawArgs());
	const nodes = analyzeNodes(config.proxies, flags.countryThreshold, flags.preferPatterns);
	const lists = buildBaseLists({
		landing: nodes.landing,
		landingNodes: nodes.landingNodes,
		lowCostNodes: nodes.lowCostNodes,
		nonLandingNodes: nodes.nonLandingNodes,
		tailscaleNodes: nodes.tailscaleNodes,
		regexFilter: flags.regexFilter,
		regions: nodes.regionLayout,
		preferNodes: nodes.preferNodes,
	});
	const proxyGroups = buildProxyGroups({ flags, nodes, lists });

	return assembleConfig(config, { flags, nodes, proxyGroups });
}

(globalThis as Record<string, unknown>).main = main;
