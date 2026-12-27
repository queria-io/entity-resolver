import { createRoute, z } from "@hono/zod-openapi";

import { type ApiBindings, apiApp, ErrorSchema, SourceSchema, waitUntilOf } from "./api/app";
import { Unavailable } from "./api/errors";
import { ID_TYPES, type IdType } from "./identifiers";
import { resolve } from "./resolve";
import { bucketFiles, type Files, type Index, indexOpener } from "./source";

export type Env = ApiBindings & {
  /** 索引を置いた R2 バケット (index/sdb.config.ts) */
  INDEX: R2Bucket;
};

const BATCH_MAX = 100;
const CACHED = { "Cache-Control": "public, max-age=3600" };

const ATTRIBUTION = [
  "国税庁法人番号公表サイト（国税庁）、EDINET（金融庁）、「アドレス・ベース・レジストリ」（デジタル庁）、「国土数値情報（鉄道データ・学校データ）」（国土交通省）を加工して作成",
  "GLEIF, ROR, U.S. SEC EDGAR, Wikidata",
  "Overture Maps Foundation, overturemaps.org",
  "Foursquare Open Source Places",
  "AllThePlaces, alltheplaces.xyz",
].join(" / ");

const sourceOf = (version: string) => ({
  dataset: "queria/company_profile, queria/area_profile, queria/places",
  version,
  attribution: ATTRIBUTION,
});

const idTypes = Object.keys(ID_TYPES) as [IdType, ...IdType[]];

const IdTypeSchema = z.enum(idTypes).openapi("IdType", {
  description: [
    "Type of the ID",
    ...Object.entries(ID_TYPES).map(([type, title]) => `- ${type}: ${title}`),
  ].join("\n"),
  example: "lei",
});

const IdValueSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .openapi({ description: "The ID", example: "5493006W3QUS5LMH6R84" });

const IdentifierSchema = z
  .object({
    id_type: z.string().openapi({ example: "wikidata" }),
    id_value: z.string().openapi({ example: "Q53268" }),
  })
  .openapi("Identifier");

const EntitySchema = z
  .object({
    id_type: z.string().openapi({
      description: "Type of the primary ID: the official number when the entity has one",
      example: "jp.legal_entity_number",
    }),
    id_value: z.string().openapi({ description: "The primary ID", example: "1180301018771" }),
    kind: z
      .string()
      .openapi({ description: "organization, area or place", example: "organization" }),
    identifiers: z.array(IdentifierSchema).openapi({
      description:
        "Every ID of the entity, the primary ID included. An entity can have more than one ID of a type",
    }),
  })
  .openapi("Entity");

const ResponseSchema = z
  .object({
    results: z.array(EntitySchema).openapi({
      description: "Entities that have the ID. Usually one. Empty when no entity has it",
    }),
    source: SourceSchema,
  })
  .openapi("LookupResponse");

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

const errors = {
  400: json(ErrorSchema, "invalid_request"),
  401: json(ErrorSchema, "invalid_key"),
  429: json(ErrorSchema, "rate_limited"),
  500: json(ErrorSchema, "internal"),
};

const lookupRoute = createRoute({
  method: "get",
  path: "/v1/entities/lookup",
  summary: "Look up an entity by any of its IDs",
  description:
    "Pass a corporate number, an LEI, a Wikidata item, a municipality code or another ID, and get the primary ID and every other ID of the same company, area or place.",
  request: {
    query: z.object({
      id_type: IdTypeSchema.openapi({ param: { name: "id_type", in: "query" } }),
      id_value: IdValueSchema.openapi({ param: { name: "id_value", in: "query" } }),
    }),
  },
  responses: { 200: json(ResponseSchema, "Entities that have the ID"), ...errors },
});

const batchRoute = createRoute({
  method: "post",
  path: "/v1/entities/batch",
  summary: `Look up entities by up to ${BATCH_MAX} IDs`,
  description: "Each item of results is the answer of /v1/entities/lookup, in the order of ids.",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z
            .object({
              ids: z
                .array(z.object({ id_type: IdTypeSchema, id_value: IdValueSchema }))
                .min(1)
                .max(BATCH_MAX),
            })
            .openapi("BatchRequest"),
        },
      },
    },
  },
  responses: {
    200: json(
      z.object({ results: z.array(ResponseSchema), source: SourceSchema }).openapi("BatchResponse"),
      "One answer per ID",
    ),
    ...errors,
  },
});

const DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Queria Entity Resolver</title>
</head>
<body>
<script id="api-reference" data-url="/openapi.json"></script>
<script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.74.0"></script>
</body>
</html>`;

/** files は索引のファイルの読み方。テストは手元のファイルを渡す */
export const makeApp = (files: (env: Env) => Files) => {
  const open = indexOpener();
  const app = apiApp<{ Bindings: Env }>("entity-resolver");
  const indexOf = async (env: Env, waitUntil?: (p: Promise<unknown>) => void): Promise<Index> => {
    try {
      return await open(files(env), waitUntil);
    } catch (cause) {
      throw new Unavailable("cannot read the index", { cause });
    }
  };

  app.openapi(lookupRoute, async (c) => {
    const index = await indexOf(c.env, waitUntilOf(c));
    const [results = []] = await resolve(index, [c.req.valid("query")]);
    return c.json({ results, source: sourceOf(index.version) }, 200, CACHED);
  });

  app.openapi(batchRoute, async (c) => {
    const index = await indexOf(c.env, waitUntilOf(c));
    const source = sourceOf(index.version);
    const found = await resolve(index, c.req.valid("json").ids);
    const results = found.map((entities) => ({ results: entities, source }));
    return c.json({ results, source }, 200, { "Cache-Control": "no-store" });
  });

  app.openAPIRegistry.registerComponent("securitySchemes", "ApiKeyQuery", {
    type: "apiKey",
    in: "query",
    name: "key",
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "ApiKeyBearer", {
    type: "http",
    scheme: "bearer",
  });
  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    security: [{ ApiKeyQuery: [] }, { ApiKeyBearer: [] }],
    info: {
      title: "Queria Entity Resolver",
      version: "0.1.0",
      description: "Convert between the IDs of companies, areas and places.",
    },
  });
  // The specification as a page
  app.get("/", (c) => c.redirect("/docs", 302));
  app.get("/docs", (c) => c.html(DOCS_HTML, 200, CACHED));
  return app;
};

export default makeApp((env) => bucketFiles(env.INDEX));
