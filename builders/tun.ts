/**
 * TUN 模式配置构建。
 */

import { isNotNull } from "../utils/common";
import type { TunConfig } from "../types/clash";

/**
 * 构建 Clash 内核的 TUN 模式配置。
 *
 * 使用 mips 网络栈，并排除 Tailscale 与局域网地址段以避免路由冲突。
 * @param tunEnabled - 是否启用 TUN 模式
 * @param hasTailscale - 是否存在 Tailscale 节点
 * @param dnsEnabled - 是否由内核接管 DNS；关闭时 `dns-hijack` 必须显式置空，
 *   因为 mihomo 的 DefaultRawConfig 会给省略的 `dns-hijack` 注入 `["0.0.0.0:53"]`
 *   默认值（劫持全部 53 端口流量），省略该键无法关闭劫持。
 * @returns TUN 配置对象。`100.64.0.0/10` 与 `fd7a:115c:a1e0::/48` 为 Tailscale
 *   CGNAT/IPv6 地址段（仅在无 Tailscale 节点时排除），`192.168.0.0/16` 为局域网地址段。
 */
export function buildTunConfig(
	tunEnabled: boolean,
	hasTailscale: boolean,
	dnsEnabled: boolean
): TunConfig {
	return {
		enable: tunEnabled,
		stack: "mips",
		device: "mihomo",
		"route-exclude-address": [
			!hasTailscale ? "100.64.0.0/10" : null,
			!hasTailscale ? "fd7a:115c:a1e0::/48" : null,
			"192.168.0.0/16",
		].filter(isNotNull),
		// 关闭 DNS 接管时显式置空 dns-hijack，53 端口流量按普通流量参与分流；
		// dns-mode 同理必须写 disabled：sing-tun 会把省略的 dns-mode 默认解析为
		// hijack（AutoRoute 且非 darwin），进而改写 systemd-resolved/系统 DNS 注册。
		"dns-hijack": dnsEnabled ? ["any:53"] : [],
		...(!dnsEnabled && { "dns-mode": "disabled" as const }),
		// 1500 为以太网常规 MTU：内核默认的 9000 在部分链路/客户端上会因
		// 路径 MTU 黑洞导致大包丢失、部分服务不可用，显式写回常规值。
		mtu: 1500,
	};
}
