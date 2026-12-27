import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { type Env, makeApp } from "../src/index";
import { ID_TYPES } from "../src/identifiers";
import type { Entity } from "../src/resolve";

const at = (path: string) => fileURLToPath(new URL("index/", import.meta.url).href) + path;

const app = makeApp(() => ({
  files: (path) =>
    readFile(at(path)).then(
      (b) => new Uint8Array(b).buffer,
      () => null,
    ),
  range: async (path, offset, length) =>
    new Uint8Array((await readFile(at(path))).subarray(offset, offset + length)).buffer,
}));
const env = {} as Env;

const get = (query: string) => app.request(`/v1/entities/lookup?${query}`, {}, env);
const lookup = async (type: string, value: string) =>
  (await (
    await get(new URLSearchParams({ id_type: type, id_value: value }).toString())
  ).json()) as {
    results: Entity[];
  };
const post = (body: unknown) =>
  app.request(
    "/v1/entities/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    env,
  );

describe("/v1/entities/lookup", () => {
  it.each([
    ["lei", "5493006W3QUS5LMH6R84"],
    ["lei", "5493006w3qus5lmh6r84"],
    ["jp.legal_entity_number", "1180301018771"],
    ["jp.securities_code", "7203"],
    ["jp.securities_code", "72030"],
    ["wikidata", "q53268"],
    ["us.cik", "1094517"],
    ["us.ticker", "tm"],
  ])("%s %s から会社を引く", async (type, value) => {
    expect((await lookup(type, value)).results).toEqual([
      {
        id_type: "jp.legal_entity_number",
        id_value: "1180301018771",
        kind: "organization",
        identifiers: [
          { id_type: "jp.legal_entity_number", id_value: "1180301018771" },
          { id_type: "jp.securities_code", id_value: "72030" },
          { id_type: "lei", id_value: "5493006W3QUS5LMH6R84" },
          { id_type: "us.cik", id_value: "0001094517" },
          { id_type: "us.ticker", id_value: "TM" },
          { id_type: "wikidata", id_value: "Q53268" },
        ],
      },
    ]);
  });

  it.each([
    ["jp.local_government_code", "13104"],
    ["jp.local_government_code", "131041"],
    ["jp.legal_entity_number", "7000020131041"],
    ["geonameid", "1852083"],
    ["ror", "00000000a"],
    ["queria_place_id", "00000000-0000-5000-8000-000000000001"],
  ])("%s %s から市区町村を 1 つだけ引く", async (type, value) => {
    const { results } = await lookup(type, value);
    expect(results.map((e) => [e.id_type, e.id_value, e.kind])).toEqual([
      ["jp.local_government_code", "131041", "area"],
    ]);
    expect(results[0]?.identifiers.map((i) => i.id_type)).toEqual([
      "geonameid",
      "jp.legal_entity_number",
      "jp.local_government_code",
      "queria_place_id",
      "ror",
      "wikidata",
    ]);
  });

  it.each(["13", "13000", "130001"])("団体コード %s から都道府県を引く", async (value) => {
    const { results } = await lookup("jp.local_government_code", value);
    expect(results.map((e) => e.id_value)).toEqual(["130001"]);
  });

  it("CIK は先頭の 0 が無くても引ける。仮の EIN は番号として扱わない", async () => {
    const { results } = await lookup("us.cik", "320193");
    expect(results[0]?.identifiers.map((i) => i.id_type)).toEqual(["us.cik", "us.ticker"]);
    expect((await lookup("us.ein", "00-0000000")).results).toEqual([]);
  });

  it("公的な番号の無い場所の正の ID は、出典の ID か place_id にする", async () => {
    expect((await lookup("wikidata", "Q1")).results[0]).toMatchObject({
      id_type: "queria_place_id",
      kind: "place",
    });
    const stores = await lookup("fsq_place_id", "000000000000000000000001");
    expect(stores.results.map((e) => e.id_type)).toEqual(["gers", "gers"]);
  });

  it("無い番号は空の配列。種類が違えば同じ値でも引かない", async () => {
    expect((await lookup("lei", "X")).results).toEqual([]);
    expect((await lookup("isin", "Q53268")).results).toEqual([]);
  });

  it.each(["id_type=unknown&id_value=1", "id_type=lei", "id_type=lei&id_value=", "q=1"])(
    "%s は 400",
    async (query) => {
      const res = await get(query);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
    },
  );
});

describe("/v1/entities/batch", () => {
  it("単件と同じ応答を、入力の順に返す", async () => {
    const ids = [
      { id_type: "ror", id_value: "00000000a" },
      { id_type: "lei", id_value: "X" },
      { id_type: "jp.station_group_code", id_value: "003766" },
      { id_type: "ror", id_value: "00000000a" },
    ];
    const { results } = (await (await post({ ids })).json()) as { results: unknown[] };
    expect(results).toEqual(
      await Promise.all(ids.map(({ id_type, id_value }) => lookup(id_type, id_value))),
    );
  });

  it("0 件・101 件・知らないキーは 400", async () => {
    const id = { id_type: "lei", id_value: "X" };
    const bodies = [
      { ids: [] },
      { ids: Array.from({ length: 101 }, () => id) },
      { ids: [id], other: 1 },
    ];
    for (const body of bodies) expect((await post(body)).status).toBe(400);
  });
});

it("仕様書に、口と番号の種類を全部載せる", async () => {
  const spec = (await (await app.request("/openapi.json", {}, env)).json()) as {
    paths: object;
    components: { schemas: { IdType: { enum: string[] } } };
  };
  expect(Object.keys(spec.paths)).toEqual(["/v1/entities/lookup", "/v1/entities/batch"]);
  expect(spec.components.schemas.IdType.enum).toEqual(Object.keys(ID_TYPES));
});

it("仕様書のページを出す", async () => {
  const page = await app.request("/docs", {}, env);
  expect(page.headers.get("content-type")).toContain("text/html");
  expect(await page.text()).toContain('data-url="/openapi.json"');
  expect((await app.request("/", {}, env)).headers.get("location")).toBe("/docs");
});
