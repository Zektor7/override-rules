import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildRules } from "../../builders/rules";
import { ruleSets } from "../../data/rule-sets";

describe("buildRules", () => {
	it("未启用 quic 时插入 UDP 443 拦截规则", () => {
		const rules = buildRules({ quicEnabled: false, hasTailscale: false, adblockSource: 0 });
		assert.equal(rules[0], "AND,((DST-PORT,443),(NETWORK,UDP)),REJECT");
	});

	it("启用 quic 时不插入拦截规则", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(!rules.some((rule) => rule.startsWith("AND,")));
	});

	it("Tailscale 存在时生成对应分流规则", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: true, adblockSource: 0 });
		assert.ok(rules.includes("IP-CIDR,100.64.0.0/10,Tailscale,no-resolve"));
		assert.ok(rules.includes("DOMAIN-SUFFIX,ts.net,Tailscale"));
	});

	it("Tailscale 不存在时不生成对应分流规则", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(!rules.some((rule) => rule.includes("Tailscale")));
	});

	it("所有引用的规则集均已注册", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: true, adblockSource: 2 });
		for (const rule of rules) {
			if (!rule.startsWith("RULE-SET,")) continue;
			const key = rule.split(",")[1];
			assert.ok(key in ruleSets, `未注册的规则集: ${key}`);
		}
	});

	it("以 MATCH 收尾", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.equal(rules.at(-1), "MATCH,Final");
	});

	it("adblock=0 时不包含任何广告拦截规则", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(!rules.some((rule) => rule.includes("广告拦截")));
	});

	it("adblock>0 时统一引用 ADBlock 与 AdditionalFilter", () => {
		for (const adblockSource of [1, 2, 3] as const) {
			const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource });
			assert.ok(rules.includes("RULE-SET,ADBlock,广告拦截"));
			assert.ok(rules.includes("RULE-SET,AdditionalFilter,广告拦截"));
		}
	});

	it("Github 分组补充 k8s.io 与 pkg.dev", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(rules.includes("RULE-SET,AdditionalGitHub,Github"));
		assert.ok(
			rules.indexOf("RULE-SET,AdditionalGitHub,Github") < rules.indexOf("GEOSITE,github,Github")
		);
	});

	it("AI服务 分组补充 capy.ai", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(rules.includes("RULE-SET,AdditionalAIServices,AI服务"));
		assert.ok(
			rules.indexOf("RULE-SET,AdditionalAIServices,AI服务") <
				rules.indexOf("GEOSITE,category-ai-!cn,AI服务")
		);
	});

	it("任天堂分组引用 GEOSITE,nintendo", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(rules.includes("GEOSITE,nintendo,任天堂"));
	});

	it("AdGuard DNS 规则默认保留且指向选择代理", () => {
		const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
		assert.ok(rules.includes("DOMAIN-SUFFIX,adguard-dns.com,选择代理"));
		assert.ok(rules.includes("IP-CIDR,94.140.14.0/23,选择代理,no-resolve"));
		assert.ok(rules.includes("IP-CIDR6,2a10:50c0::/32,选择代理,no-resolve"));
		assert.ok(
			rules.indexOf("IP-CIDR,94.140.14.0/23,选择代理,no-resolve") < rules.indexOf("GEOIP,cn,DIRECT")
		);
	});

	it("AdGuard DNS 规则不参与 include/exclude 裁剪", () => {
		const rules = buildRules({
			quicEnabled: true,
			hasTailscale: false,
			adblockSource: 0,
			includedRules: new Set(["PT"]),
		});
		assert.ok(rules.includes("IP-CIDR,94.140.14.0/23,选择代理,no-resolve"));
		assert.ok(rules.includes("DOMAIN-SUFFIX,adguard-dns.com,选择代理"));
	});
});
