# /// script
# requires-python = ">=3.11"
# dependencies = ["duckdb"]
# ///
"""公開中の対応表から、索引の元になる entities.parquet と identifiers.parquet を作る。

uv run index/tables.py <フォルダー>
"""

import sys
from pathlib import Path
from urllib.request import Request, urlopen

import duckdb

DATASETS = "https://data.queria.io/datasets/queria"
TABLES = {
    "company_identifiers": ("company_profile", "profile"),
    "area_identifiers": ("area_profile", "profile"),
    "places": ("places", "search"),
    "place_identifiers": ("places", "search"),
}
SQL = Path(__file__).with_name("entities.sql")


def main_version(dataset: str) -> str:
    with urlopen(Request(f"{DATASETS}/{dataset}/refs/heads/main", headers={"User-Agent": "entity-resolver"})) as r:
        return r.read().decode().strip()


def write(con: duckdb.DuckDBPyConnection, folder: Path, version: str) -> None:
    """con にある元の表から索引の表を作り、folder に書く"""
    con.execute(SQL.read_text())
    folder.mkdir(parents=True, exist_ok=True)
    for table, key in (("entities", "entity"), ("identifiers", "identifier, entity")):
        con.execute(f"COPY (SELECT * FROM {table} ORDER BY {key}) TO '{folder}/{table}.parquet' (COMPRESSION zstd)")
    (folder / "VERSION").write_text(version)


def main(folder: Path) -> None:
    con = duckdb.connect()
    con.execute("INSTALL ducklake; LOAD ducklake; INSTALL httpfs; LOAD httpfs")
    datasets = dict.fromkeys(dataset for dataset, _ in TABLES.values())
    versions = {dataset: main_version(dataset) for dataset in datasets}
    for dataset, version in versions.items():
        root = f"{DATASETS}/{dataset}"
        con.execute(
            f"ATTACH 'ducklake:{root}/versions/{version}/metadata.db' AS up_{dataset} "
            f"(READ_ONLY, DATA_PATH '{root}/tables/', OVERRIDE_DATA_PATH true)"
        )
    for table, (dataset, schema) in TABLES.items():
        con.execute(f"CREATE TABLE {table} AS SELECT * FROM up_{dataset}.{schema}.{table}")
    write(con, folder, " ".join(f"{d}@{v}" for d, v in versions.items()))
    print(con.sql("SELECT kind, id_type, count(*) AS entities FROM entities GROUP BY ALL ORDER BY 3 DESC"))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
