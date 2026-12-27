// Worker が読む索引。tables.py が書いた Parquet から作り、R2 に置く (pnpm tables && pnpm index)
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Config } from "static-db-builder/config";
import { exact } from "static-db-builder/engine/sstable";
import { local } from "static-db-builder/host/local";
import { r2 } from "static-db-builder/host/r2";
import { folder } from "static-db-builder/source/folder";

const root = resolve(import.meta.dirname, "..");
/** テストは test/fixture/ から test/index/ に作る (pnpm index:test) */
const fixture = !!process.env.FIXTURE;
const tables = join(root, fixture ? "test/fixture" : "tables");
const source = folder(tables);

export default {
  source: {
    // 答えの source.version に出す、元のデータセットのバージョン
    snapshot: async (context) => ({
      ...(await source.snapshot(context)),
      version: readFileSync(join(tables, "VERSION"), "utf8").trim(),
    }),
  },
  indexes: {
    entities: { byEntity: exact("entity") },
    identifiers: { byIdentifier: exact("identifier") },
  },
  host: fixture
    ? local(join(root, "test/index"), { versioned: true })
    : r2({
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
        bucket: process.env.R2_INDEX_BUCKET ?? "entity-resolver-index",
      }),
  output: join(root, "src/sdb.generated.ts"),
} satisfies Config;
