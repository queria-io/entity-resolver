// 索引の置き場 (R2)。使用中のバージョンを読み、番号からものを引く
import { createClient, loadManifest, type Manifest } from "static-db-builder/client";

import { search } from "./sdb.generated";

/** 索引のファイルの読み方。path は置き場からのパス */
export type Files = {
  files: (path: string) => Promise<ArrayBuffer | null>;
  range: (path: string, offset: number, length: number) => Promise<ArrayBuffer>;
};

export const bucketFiles = (bucket: R2Bucket): Files => ({
  files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
  range: async (path, offset, length) => {
    const file = await bucket.get(path, { range: { offset, length } });
    if (!file) throw new Error(`missing ${path}`);
    return file.arrayBuffer();
  },
});

/** 使用中のバージョンを確かめ直す間隔 (ミリ秒) */
const MAX_AGE = 60_000;

/**
 * 索引を開く関数を作る。読み終えた目録だけを覚えて使い回し、途中の Promise はリクエストの間で使い回さない。
 * 古い目録では先に答え、使用中のバージョンは裏で確かめ直す
 */
export const indexOpener = (now: () => number = Date.now) => {
  const memory = new Map<string, unknown>();
  let kept: { manifest: Manifest; at: number } | undefined;
  return async (io: Files, waitUntil?: (p: Promise<unknown>) => void) => {
    const load = async () => {
      const manifest = await loadManifest(search.destination, io.files);
      kept = { manifest, at: now() };
      return manifest;
    };
    if (kept && waitUntil && now() - kept.at > MAX_AGE) {
      kept = { ...kept, at: now() };
      waitUntil(load().catch((e: unknown) => console.error("cannot refresh the index", e)));
    }
    const manifest = kept?.manifest ?? (await load());
    const db = await createClient(search, { ...io, manifest, memory });
    return { version: manifest.sourceVersion, db };
  };
};

export type Index = Awaited<ReturnType<ReturnType<typeof indexOpener>>>;
