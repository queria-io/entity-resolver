// 番号の種類と、番号の書き方のそろえ方

/** 受ける番号の種類。index/entities.sql が作る id_type と同じ */
export const ID_TYPES = {
  "jp.legal_entity_number": "Corporate number of Japan (13 digits)",
  "jp.edinet_code": "EDINET code of Japan (E02144)",
  "jp.securities_code": "Securities code of Japan (4 or 5 characters)",
  "us.cik": "CIK of the SEC (with or without the leading zeros)",
  "us.ein": "Employer Identification Number of the United States (9 digits)",
  "us.ticker": "Ticker symbol in the United States",
  lei: "Legal Entity Identifier",
  isin: "International Securities Identification Number",
  ror: "Research Organization Registry ID, without the URL",
  "jp.local_government_code":
    "Local government code of Japan (6 digits, or 5 without the check digit, or 2 for a prefecture)",
  iso_3166_2: "ISO 3166-2 code (JP-13)",
  geonameid: "GeoNames ID",
  osm_relation: "OpenStreetMap relation ID (prefectures and municipalities)",
  "jp.station_group_code": "Station group code of the National Land Numerical Information of Japan",
  "jp.school_code": "School code of Japan",
  gers: "GERS ID of Overture Maps",
  fsq_place_id: "Foursquare place ID",
  alltheplaces: "AllThePlaces ID",
  wikidata: "Wikidata item (Q53268)",
  queria_place_id: "place_id of the Queria Places API",
} as const;

export type IdType = keyof typeof ID_TYPES;

const upper = (value: string) => value.toUpperCase();
const lower = (value: string) => value.toLowerCase();

const WRITING: Partial<Record<IdType, (value: string) => string>> = {
  "jp.edinet_code": upper,
  "jp.securities_code": upper,
  "us.cik": (value) => value.padStart(10, "0"),
  "us.ein": (value) => value.replace("-", ""),
  "us.ticker": upper,
  lei: upper,
  isin: upper,
  ror: lower,
  iso_3166_2: upper,
  "jp.school_code": upper,
  gers: lower,
  fsq_place_id: lower,
  wikidata: upper,
  queria_place_id: lower,
};

/** 索引のキー。大文字・小文字と先頭の 0 の違いをそろえる */
export const keyOf = (type: IdType, value: string): string =>
  `${type} ${(WRITING[type] ?? String)(value.trim())}`;
