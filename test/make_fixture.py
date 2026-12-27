# /// script
# requires-python = ">=3.11"
# dependencies = ["duckdb"]
# ///
"""テストの索引の元になる表を、本番と同じ SQL で test/fixture/ に作る (pnpm index:test)"""

import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "index"))
import tables  # noqa: E402

STATION = "9e393e15-cdb7-576e-8f7a-667184a7e349"
CITY = "00000000-0000-5000-8000-000000000001"
CLINIC = "00000000-0000-5000-8000-000000000002"
STORES = ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"]

TABLES = {
    "company_identifiers (company_id_type, company_id, id_type, id_value)": [
        ("jp.legal_entity_number", "1180301018771", "lei", "5493006W3QUS5LMH6R84"),
        ("jp.legal_entity_number", "1180301018771", "jp.securities_code", "72030"),
        ("jp.legal_entity_number", "1180301018771", "wikidata", "Q53268"),
        ("jp.legal_entity_number", "1180301018771", "us.cik", "0001094517"),
        ("us.cik", "0001094517", "us.ticker", "TM"),
        ("us.cik", "0000320193", "us.ein", "000000000"),
        ("us.cik", "0000320193", "us.ticker", "AAPL"),
        ("jp.legal_entity_number", "7000020131041", "ror", "00000000a"),
    ],
    "area_identifiers (area_id_type, area_id, id_type, id_value)": [
        ("jp.city", "13104", "jp.local_government_code", "131041"),
        ("jp.city", "13104", "jp.legal_entity_number", "7000020131041"),
        ("jp.city", "13104", "wikidata", "Q179645"),
        ("jp.prefecture", "13", "jp.local_government_code", "130001"),
        ("jp.prefecture", "13", "iso_3166_2", "JP-13"),
    ],
    "places (place_id, source, source_id, kind, local_government_code)": [
        (CITY, "city", "131041", "city", "131041"),
        (STATION, "station", "003766", "station", "131041"),
        (CLINIC, "medical_net", "1", "poi", "131041"),
        (STORES[0], "overture", STORES[0], "poi", "131041"),
        (STORES[1], "overture", STORES[1], "poi", "131041"),
    ],
    "place_identifiers (place_id, id_type, id_value)": [
        (CITY, "jp.local_government_code", "131041"),
        (CITY, "geonameid", "1852083"),
        (STATION, "jp.station_group_code", "003766"),
        (CLINIC, "wikidata", "Q1"),
        (STORES[0], "gers", STORES[0]),
        (STORES[1], "gers", STORES[1]),
        (STORES[0], "fsq_place_id", "000000000000000000000001"),
        (STORES[1], "fsq_place_id", "000000000000000000000001"),
    ],
}


def main() -> None:
    con = duckdb.connect()
    for name, rows in TABLES.items():
        con.execute(f"CREATE TABLE {name.replace(',', ' VARCHAR,').replace(')', ' VARCHAR)')}")
        table = name.split()[0]
        con.executemany(f"INSERT INTO {table} VALUES ({', '.join('?' * len(rows[0]))})", rows)
    tables.write(con, ROOT / "test/fixture", "places@test")


main()
