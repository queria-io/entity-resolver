# Queria Entity Resolver

会社・地域・場所の番号を相互に変換する API です。法人番号・LEI・Wikidata・全国地方公共団体コードなど、どの番号を渡しても、同じものの正の番号と、ほかの番号の一覧を返します。

```bash
curl -H "Authorization: Bearer $QUERIA_API_KEY" \
  "https://entity-resolver.queria.io/v1/entities/lookup?id_type=lei&id_value=5493006W3QUS5LMH6R84"
```

```json
{
  "results": [
    {
      "id_type": "jp.legal_entity_number",
      "id_value": "1180301018771",
      "kind": "organization",
      "identifiers": [
        { "id_type": "jp.edinet_code", "id_value": "E02144" },
        { "id_type": "jp.legal_entity_number", "id_value": "1180301018771" },
        { "id_type": "lei", "id_value": "5493006W3QUS5LMH6R84" }
      ]
    }
  ],
  "source": { "dataset": "...", "version": "...", "attribution": "..." }
}
```

（`identifiers` は一部だけを載せています）

| 口 | 内容 |
| --- | --- |
| `GET /v1/entities/lookup` | `id_type` と `id_value` の番号が付いたものを `results` に返す |
| `POST /v1/entities/batch` | 本文の `ids` に 100 件まで番号を渡す。`results` には、番号ごとの `lookup` の応答を同じ順に並べる |
| `GET /openapi.json` | 仕様書。`/docs` で読みやすい形で開ける |

- `results` の `id_type` と `id_value` は、そのものの正の番号です。法人番号のような公的な番号があればそれを使い、公的な番号の無い店や施設は、Overture・Wikidata の ID か Queria Places の `place_id` を使います
- 1 つの番号が 2 つ以上のものに付くことがあるので、`results` は配列です。該当するものが無ければ空の配列を返します
- 1 つのものに、同じ種類の番号が 2 つ以上付くこともあります
- 知らない `id_type` とパラメータは 400（`invalid_request`）です
- 名前や住所からは引けません

## 番号の種類

| 対象 | `id_type` |
| --- | --- |
| 会社 | `jp.legal_entity_number`・`jp.edinet_code`・`jp.securities_code`・`us.cik`・`us.ein`・`us.ticker`・`lei`・`isin`・`ror`・`wikidata` |
| 都道府県・市区町村 | `jp.local_government_code`・`jp.legal_entity_number`・`iso_3166_2`・`geonameid`・`osm_relation`・`wikidata` |
| 駅・学校・店・施設 | `jp.station_group_code`・`jp.school_code`・`gers`・`fsq_place_id`・`alltheplaces`・`wikidata`・`queria_place_id` |

次の書き方の違いは、どちらでも引けます。

- 英字の大文字と小文字
- 全国地方公共団体コードの 6 桁と、検査数字の無い 5 桁。都道府県は 2 桁も
- 証券コードの 4 桁と 5 桁
- CIK の先頭の 0 の有無、EIN のハイフンの有無

会社は、日本と米国の会社のうち、ほかの番号との対応が分かっているものだけです。対応は、Queria の公開データセット `company_profile`・`area_profile`・`places` の対応表にあるものを使います。名前や位置が似ていても、対応表に無いものは結び付けません。

## 仕組み

- `index/tables.py` が公開中の対応表を読み、`index/entities.sql` で 1 つのものを 1 行にまとめます。自治体の法人番号は、その市区町村と同じものとして扱います。日本と米国の両方の番号を持つ会社は 1 つにまとめ、法人番号を正の番号にします
- `index/sdb.config.ts` が、その表から索引を作って R2 に置きます。`.github/workflows/index.yml` が毎日作り直します
- Worker（`src/`）は索引だけを読みます。1 回の問い合わせで、番号からものを引き、ものから番号の一覧を引きます

## セルフホスト

自分の Cloudflare アカウントの Worker として、同じ API を動かせます。Node.js・pnpm・[uv](https://docs.astral.sh/uv/) を使います。

```bash
pnpm install
pnpm exec cf auth login
pnpm exec cf r2 buckets create --name entity-resolver-index
```

R2 の [API トークン](https://developers.cloudflare.com/r2/api/tokens/)（S3 互換）を作り、環境変数に入れます。

```bash
export CLOUDFLARE_ACCOUNT_ID=…
export R2_ACCESS_KEY_ID=…
export R2_SECRET_ACCESS_KEY=…
```

索引を作って、デプロイします。

```bash
pnpm tables      # 公開中の対応表を data.queria.io から読む
pnpm index       # 索引を作り、自分のバケットに置く（約 430 MB）
pnpm self-host
```

`https://entity-resolver.<アカウントのサブドメイン>.workers.dev` で API が動きます。対応表を新しくするときは、`pnpm tables` と `pnpm index` をもう一度実行します。API キーの照合と回数の上限は無いので、外に公開するときは Cloudflare の WAF などで上限を設定します。

## 開発

```bash
pnpm install
pnpm index:test   # テストの表と索引を作り直す (uv が要る)
pnpm test && pnpm typecheck && pnpm check
```

`main` に入った変更は stg に、`production` に入った変更は本番に出ます。`index/` の列や引き方を変えたら、PR のブランチで Index を手動で実行し、新しい形の索引を置いてからマージします。

## ライセンス

コードは [FSL-1.1-MIT](LICENSE.md) です。データのライセンスは、元のデータセットの説明を見てください。
