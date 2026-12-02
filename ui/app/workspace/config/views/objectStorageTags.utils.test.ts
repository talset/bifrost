import { describe, expect, it } from "vitest";
import { hasTagErrors, normalizeTags, tagRowErrors, withTable } from "./objectStorageTags.utils";

const plain = (value: string) => ({ value, type: "plain_text" as const });

describe("tagRowErrors", () => {
	it("accepts fields, literals and env refs", () => {
		expect(
			tagRowErrors([
				{ key: "provider", field: "provider" },
				{ key: "team", value: plain("platform") },
				{ key: "env", value: { value: "", ref: "env.DEPLOY_ENV", type: "env" } },
			]),
		).toEqual([undefined, undefined, undefined]);
	});

	it("flags the same problems the server rejects", () => {
		expect(
			tagRowErrors([
				{ key: "", field: "provider" },
				{ key: "cost#center", value: plain("x") },
				{ key: "aws:team", value: plain("x") },
				{ key: "dup", field: "provider" },
				{ key: "dup", field: "model" },
				{ key: "empty", value: plain("") },
				{ key: "comma", value: plain("a,b") },
				{ key: "long", value: plain("x".repeat(257)) },
				{ key: "k".repeat(129), value: plain("x") },
				{ key: "secret", value: { value: "", ref: "vault.path/x", type: "vault" } },
			]),
		).toEqual([
			"keyRequired",
			"keyInvalid",
			"keyReserved",
			"keyDuplicate",
			"keyDuplicate",
			"valueRequired",
			"valueInvalid",
			"valueTooLong",
			"keyTooLong",
			"valueVault",
		]);
	});

	it("allows unicode letters", () => {
		expect(tagRowErrors([{ key: "équipe", value: plain("plateforme") }])).toEqual([undefined]);
	});
});

describe("hasTagErrors", () => {
	it("ignores tables left on defaults and counts the limit", () => {
		expect(hasTagErrors(undefined)).toBe(false);
		expect(hasTagErrors({ logs: [] })).toBe(false);
		const eleven = Array.from({ length: 11 }, (_, i) => ({ key: `k${i}`, value: plain("x") }));
		expect(hasTagErrors({ logs: eleven })).toBe(true);
	});
});

describe("normalizeTags", () => {
	it("treats no config and an empty object alike, and compares env refs not values", () => {
		expect(normalizeTags(undefined)).toBe(normalizeTags({}));
		const a = normalizeTags({ logs: [{ key: "env", value: { value: "<REDACTED>", ref: "env.X", type: "env" } }] });
		const b = normalizeTags({ logs: [{ key: "env", value: { value: "", ref: "env.X", type: "env" } }] });
		expect(a).toBe(b);
	});
});

describe("withTable", () => {
	it("sets and resets a table without dropping the object", () => {
		const set = withTable(undefined, "logs", [{ key: "team", value: plain("x") }]);
		expect(set.logs).toHaveLength(1);
		expect(withTable(set, "logs", undefined)).toEqual({});
	});
});