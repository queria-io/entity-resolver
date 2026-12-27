-- 会社・地域・場所の番号の対応表 (company_identifiers・area_identifiers・places・place_identifiers) を、
-- 1 行が 1 つのものの表 entities と、番号からものを引く表 identifiers にまとめる。
-- 名前や位置では対応させない。元の表にある対応だけを使う。
-- 正の番号 (id_type・id_value) は、公的な番号があればそれ、無ければ場所の出典の ID にする

-- 都道府県と市区町村。place_id は、同じ団体コードの場所の ID
CREATE TEMP TABLE area AS
SELECT area_id_type, area_id, max(id_value) FILTER (id_type = 'jp.local_government_code') AS code,
    max(id_value) FILTER (id_type = 'jp.legal_entity_number') AS legal_entity_number
FROM area_identifiers GROUP BY ALL HAVING code IS NOT NULL;

CREATE TEMP TABLE member AS
WITH place AS (
    SELECT place_id, CASE
            WHEN kind IN ('prefecture', 'city') THEN 'jp.local_government_code'
            WHEN source = 'station' THEN 'jp.station_group_code'
            WHEN source = 'school' THEN 'jp.school_code'
            WHEN source = 'overture' THEN 'gers'
            WHEN source = 'wikidata' THEN 'wikidata'
            ELSE 'queria_place_id' END AS type,
        CASE WHEN kind IN ('prefecture', 'city') THEN local_government_code
            WHEN source IN ('station', 'school', 'overture', 'wikidata') THEN source_id
            ELSE place_id END AS value,
        if(kind IN ('prefecture', 'city'), 'area', 'place') AS kind
    FROM places
    WHERE place_id IN (SELECT place_id FROM place_identifiers)
),
-- CIK と法人番号の対応が 1 対 1 に決まる会社は、日本の会社の 1 行にまとめる
both_countries AS (
    SELECT id_value AS cik, company_id AS legal_entity_number
    FROM company_identifiers
    WHERE company_id_type = 'jp.legal_entity_number' AND id_type = 'us.cik'
    QUALIFY count(*) OVER (PARTITION BY id_value) = 1
),
company_member AS (
    SELECT if(b.cik IS NULL, c.company_id_type, 'jp.legal_entity_number') AS type,
        coalesce(b.legal_entity_number, c.company_id) AS value,
        c.company_id_type, c.company_id, c.id_type, c.id_value
    FROM company_identifiers AS c
    LEFT JOIN both_countries AS b ON c.company_id_type = 'us.cik' AND b.cik = c.company_id
),
-- 自治体の法人番号を持つ会社の行は、その市区町村と同じものとして扱う
company AS (
    SELECT c.company_id_type, c.company_id, c.id_type, c.id_value,
        if(a.code IS NULL, c.type, 'jp.local_government_code') AS type,
        coalesce(a.code, c.value) AS value,
        if(a.code IS NULL, 'organization', 'area') AS kind
    FROM company_member AS c
    LEFT JOIN area AS a ON c.type = 'jp.legal_entity_number' AND a.legal_entity_number = c.value
)
SELECT type, value, kind, i.id_type, i.id_value
FROM place JOIN place_identifiers AS i USING (place_id)
UNION SELECT type, value, kind, 'queria_place_id', place_id FROM place
UNION SELECT 'jp.local_government_code', a.code, 'area', i.id_type, i.id_value
FROM area AS a JOIN area_identifiers AS i USING (area_id_type, area_id)
UNION SELECT type, value, kind, id_type, id_value FROM company
UNION SELECT type, value, kind, company_id_type, company_id FROM company;

-- 番号が無いときに届け出に書かれる仮の EIN (同じ数字の並びと 000000001) は、番号として扱わない
DELETE FROM member WHERE id_type = 'us.ein' AND (rtrim(id_value, left(id_value, 1)) = '' OR id_value = '000000001');

CREATE TABLE entities AS
SELECT type || ' ' || value AS entity, type AS id_type, value AS id_value, any_value(kind) AS kind,
    to_json(list({'id_type': m.id_type, 'id_value': m.id_value} ORDER BY m.id_type, m.id_value))::VARCHAR AS identifiers
FROM member AS m GROUP BY type, value;

-- 5 桁の団体コード、都道府県の 2 桁のコード、4 桁の証券コードでも引けるようにする
CREATE TABLE identifiers AS
SELECT DISTINCT id_type || ' ' || id_value AS identifier, type || ' ' || value AS entity FROM member
UNION SELECT id_type || ' ' || left(id_value, 5), type || ' ' || value
FROM member WHERE id_type = 'jp.local_government_code'
UNION SELECT id_type || ' ' || left(id_value, 2), type || ' ' || value
FROM member WHERE id_type = 'jp.local_government_code' AND substr(id_value, 3, 3) = '000'
UNION SELECT id_type || ' ' || left(id_value, 4), type || ' ' || value
FROM member WHERE id_type = 'jp.securities_code' AND length(id_value) = 5 AND id_value LIKE '%0';
