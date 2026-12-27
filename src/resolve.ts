import { type IdType, keyOf } from "./identifiers";
import type { Rows } from "./sdb.generated";
import type { Index } from "./source";

export type Identifier = { id_type: string; id_value: string };

const entityOf = ({ id_type, id_value, kind, identifiers }: Rows["entities"]) => ({
  id_type,
  id_value,
  kind,
  identifiers: JSON.parse(identifiers) as Identifier[],
});

export type Entity = ReturnType<typeof entityOf>;

/** 番号ごとの、その番号が付いたもの。渡した番号と同じ順・同じ数で返す */
export const resolve = async (
  { db }: Index,
  ids: readonly { id_type: IdType; id_value: string }[],
): Promise<Entity[][]> => {
  const keys = ids.map((id) => keyOf(id.id_type, id.id_value));
  const links = await db.identifiers.byIdentifier.many([...new Set(keys)]);
  const rows = links.length
    ? await db.entities.byEntity.many([...new Set(links.map((l) => l.entity))])
    : [];
  const entities = new Map(rows.map((row) => [row.entity, entityOf(row)]));
  const linked = Map.groupBy(links, (l) => l.identifier);
  return keys.map((key) =>
    (linked.get(key) ?? [])
      .map((l) => l.entity)
      .toSorted()
      .flatMap((entity) => entities.get(entity) ?? []),
  );
};
