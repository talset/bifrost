import type { ObjectStorageTagSpec, ObjectStorageTags, ObjectStorageTagTable } from "@/lib/types/config";

export const OBJECT_STORAGE_TAG_TABLES: ObjectStorageTagTable[] = ["logs", "mcp_logs", "agent_logs", "relay_logs"];
export const MAX_OBJECT_TAGS = 10;
const MAX_KEY_CHARS = 128;
const MAX_VALUE_CHARS = 256;
// Letters, digits, spaces and + - = . _ : / @, the characters S3 accepts in tags.
const TAG_TEXT = /^[\p{L}\p{N} +\-=._:/@]*$/u;

export type TagRowError =
	| "keyRequired"
	| "keyTooLong"
	| "keyInvalid"
	| "keyReserved"
	| "keyDuplicate"
	| "valueRequired"
	| "valueTooLong"
	| "valueInvalid"
	| "valueVault";

const charCount = (s: string) => [...s].length;

const isEnvValue = (spec: ObjectStorageTagSpec) => spec.value?.type === "env" || !!spec.value?.ref?.startsWith("env.");

/** Per-row errors for one table's tags, mirroring the server's checks; an unset env var is only caught on save. */
export function tagRowErrors(rows: ObjectStorageTagSpec[]): (TagRowError | undefined)[] {
	const counts = new Map<string, number>();
	for (const row of rows) {
		const key = row.key.trim();
		if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return rows.map((row) => {
		const key = row.key.trim();
		if (!key) return "keyRequired";
		if (charCount(key) > MAX_KEY_CHARS) return "keyTooLong";
		if (!TAG_TEXT.test(key)) return "keyInvalid";
		if (key.toLowerCase().startsWith("aws:")) return "keyReserved";
		if ((counts.get(key) ?? 0) > 1) return "keyDuplicate";
		if (row.field) return undefined;
		if (row.value?.type === "vault" || row.value?.ref?.startsWith("vault.")) return "valueVault";
		if (isEnvValue(row)) return row.value?.ref?.trim() ? undefined : "valueRequired";
		const value = row.value?.value ?? "";
		if (!value.trim()) return "valueRequired";
		if (charCount(value) > MAX_VALUE_CHARS) return "valueTooLong";
		if (!TAG_TEXT.test(value)) return "valueInvalid";
		return undefined;
	});
}

/** True when any configured table has a row error or more than the tag limit. */
export function hasTagErrors(tags: ObjectStorageTags | undefined): boolean {
	return OBJECT_STORAGE_TAG_TABLES.some((table) => {
		const rows = tags?.[table];
		return !!rows && (rows.length > MAX_OBJECT_TAGS || tagRowErrors(rows).some(Boolean));
	});
}

/** A stable form for comparing tag configs: tables in a fixed order, and none at all treated like an empty object. */
export function normalizeTags(tags: ObjectStorageTags | undefined): string {
	const out: [string, { key: string; field?: string; value?: string }[]][] = [];
	for (const table of OBJECT_STORAGE_TAG_TABLES) {
		const rows = tags?.[table];
		if (!rows) continue;
		out.push([
			table,
			rows.map((r) => ({ key: r.key, field: r.field || undefined, value: r.field ? undefined : r.value?.ref || r.value?.value || "" })),
		]);
	}
	return JSON.stringify(out);
}

/** The tags with one table's rows replaced, or removed (back to defaults) when rows is undefined. Never returns undefined, so a reset is still sent on save. */
export function withTable(
	tags: ObjectStorageTags | undefined,
	table: ObjectStorageTagTable,
	rows: ObjectStorageTagSpec[] | undefined,
): ObjectStorageTags {
	const next: ObjectStorageTags = { ...(tags ?? {}) };
	if (rows === undefined) delete next[table];
	else next[table] = rows;
	return next;
}