# CLAUDE.md

Queria Entity Resolver。会社・地域・場所の番号を相互に変換する Cloudflare Worker。使い方と仕組みは [README.md](README.md) が正。

- 番号だけを受ける。名前・住所・座標からの検索は入れない
- 対応は元のデータセットの対応表にあるものだけを使う。ここで新しく対応させない。対応の誤りは元のデータセットで直す
- 番号の種類の名前は queria-io/vocabulary に合わせる。足すときは `src/identifiers.ts` の `ID_TYPES`、`index/entities.sql`、README の表を一緒に直す
- 列や引き方を変えたら `pnpm index:test` で `src/sdb.generated.ts` とテストの索引を作り直す
- `pnpm test`・`pnpm typecheck`・`pnpm check` を通してから PR を出す
- `main` への直接コミットはしない。PR にして出し、マージは人間が行う。コミットメッセージは Conventional Commits
