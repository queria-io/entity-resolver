// Worker の設定。--mode で出し先を選ぶ
// - 指定なし (cf deploy は production): 本番 (entity-resolver.queria.io)
// - stg: stg (entity-resolver.stg.queria.io)。pnpm run deploy:stg
// - self-host: 自分の Cloudflare アカウントへのデプロイ (pnpm self-host)
import { bindings, defineConfig } from "cf/config";

const base = {
  compatibilityDate: "2025-12-01",
  entrypoint: "src/index.ts",
  workersDev: false,
  previewUrls: false,
  // 呼び出しのログ (URL に ID が入る) は残さない。console.log は残る
  observability: {
    enabled: true,
    headSamplingRate: 1,
    redactQueryString: true,
    logs: { invocationLogs: false },
  },
};

// 索引のバケット。.github/workflows/index.yml が置く。本番と stg は同じ索引を読む
const INDEX = bindings.r2({ name: "entity-resolver-index" });

export default defineConfig(({ mode }) => {
  switch (mode) {
    case "stg":
      return {
        worker: {
          ...base,
          name: "queria-entity-resolver-stg",
          domains: ["entity-resolver.stg.queria.io"],
          env: { INDEX, KEYS: bindings.worker({ worker: "queria-api-keys-stg" }) },
        },
      };
    // https://entity-resolver.<アカウントのサブドメイン>.workers.dev で出す。API キーの照合 (KEYS) は置かない
    case "self-host":
      return {
        worker: { ...base, name: "entity-resolver", workersDev: true, env: { INDEX } },
      };
    case undefined:
    case "production":
      return {
        worker: {
          ...base,
          name: "queria-entity-resolver",
          domains: ["entity-resolver.queria.io"],
          env: { INDEX, KEYS: bindings.worker({ worker: "queria-api-keys" }) },
        },
      };
    // 知らない mode (打ち間違い) で本番の Worker を出さない
    default:
      throw new Error(`Unknown mode: ${mode}`);
  }
});
