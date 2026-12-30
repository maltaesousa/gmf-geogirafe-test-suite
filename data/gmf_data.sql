-- Demo edit tables

\restrict gxZ3jq7bNlXzXBsarz0yozIskC2LHEIFggC0Cx6F3w9wKDcFxR7lAusEdpB6Xg6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

CREATE SCHEMA demo;

CREATE TYPE demo.state_enum AS ENUM (
    'OPEN',
    'CLOSED',
    'UNKNOWN'
);

CREATE TABLE demo.demo01_edit_point (
    id integer CONSTRAINT demo01_edit_point_idobj_not_null NOT NULL,
    details text NOT NULL,
    geom public.geometry(Point,2056),
    code character varying(3),
    parent_ref uuid,
    status character varying(10),
    state demo.state_enum DEFAULT 'UNKNOWN'::demo.state_enum,
    born_when timestamp with time zone
);

CREATE SEQUENCE demo.demo01_edit_point_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE demo.demo01_edit_point_idobj_seq OWNED BY demo.demo01_edit_point.id;

CREATE TABLE demo.demo02_edit_line (
    id integer CONSTRAINT demo02_edit_line_idobj_not_null NOT NULL,
    details text,
    geom public.geometry(LineString,2056),
    code character varying(3),
    parent_ref uuid,
    status character varying(10),
    state demo.state_enum DEFAULT 'UNKNOWN'::demo.state_enum,
    born_when timestamp with time zone
);

CREATE SEQUENCE demo.demo02_edit_line_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE demo.demo02_edit_line_idobj_seq OWNED BY demo.demo02_edit_line.id;

CREATE TABLE demo.demo03_edit_polygon (
    id integer CONSTRAINT demo03_edit_polygon_idobj_not_null NOT NULL,
    details text,
    geom public.geometry(Polygon,2056),
    code character varying(3),
    parent_ref uuid,
    status character varying(10),
    state demo.state_enum DEFAULT 'UNKNOWN'::demo.state_enum,
    born_when timestamp with time zone
);

CREATE SEQUENCE demo.demo03_edit_polygon_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE demo.demo03_edit_polygon_idobj_seq OWNED BY demo.demo03_edit_polygon.id;

CREATE TABLE demo.demo04_edit_multiline (
    id integer CONSTRAINT demo04_edit_multiline_idobj_not_null NOT NULL,
    details text,
    geom public.geometry(MultiLineString,2056),
    code character varying(3),
    parent_ref uuid,
    status character varying(10),
    state demo.state_enum DEFAULT 'UNKNOWN'::demo.state_enum,
    born_when timestamp with time zone
);

CREATE SEQUENCE demo.demo04_edit_multiline_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE demo.demo04_edit_multiline_idobj_seq OWNED BY demo.demo04_edit_multiline.id;

CREATE TABLE demo.demo05_edit_multipolygon (
    id integer CONSTRAINT demo05_edit_multipolygon_idobj_not_null NOT NULL,
    details text,
    geom public.geometry(MultiPolygon,2056),
    code character varying(3),
    parent_ref uuid,
    status character varying(10),
    state demo.state_enum DEFAULT 'UNKNOWN'::demo.state_enum,
    born_when timestamp with time zone
);

CREATE SEQUENCE demo.demo05_edit_multipolygon_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE demo.demo05_edit_multipolygon_idobj_seq OWNED BY demo.demo05_edit_multipolygon.id;

CREATE TABLE demo.demo06_edit_parent (
    id uuid DEFAULT uuidv4() NOT NULL,
    parent_name character varying(256),
    geom public.geometry(Polygon,2056)
);

ALTER TABLE ONLY demo.demo01_edit_point ALTER COLUMN id SET DEFAULT nextval('demo.demo01_edit_point_idobj_seq'::regclass);

ALTER TABLE ONLY demo.demo02_edit_line ALTER COLUMN id SET DEFAULT nextval('demo.demo02_edit_line_idobj_seq'::regclass);

ALTER TABLE ONLY demo.demo03_edit_polygon ALTER COLUMN id SET DEFAULT nextval('demo.demo03_edit_polygon_idobj_seq'::regclass);

ALTER TABLE ONLY demo.demo04_edit_multiline ALTER COLUMN id SET DEFAULT nextval('demo.demo04_edit_multiline_idobj_seq'::regclass);

ALTER TABLE ONLY demo.demo05_edit_multipolygon ALTER COLUMN id SET DEFAULT nextval('demo.demo05_edit_multipolygon_idobj_seq'::regclass);

COPY demo.demo01_edit_point (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	Girafe 2.0	01010000200808000011A8B6DA44844341F1AFDCC5367A3241	\N	\N	\N	UNKNOWN	\N
2	THE BEST	0101000020080800002B60B3BB457B434129833B123F903241	\N	\N	\N	CLOSED	\N
3	test	0101000020080800002F9BAB4751874341395CE10E9B683241	\N	\N	\N	CLOSED	\N
5	ttes	010100002008080000F600129736794341BB19CC2E657A3241	\N	\N	\N	OPEN	\N
4	ttes	010100002008080000467C277E478043410FD4299BA99D3241	TRE	\N	\N	CLOSED	2026-11-12 16:17:10+01
\.

COPY demo.demo02_edit_line (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	test2	0102000020080800000400000008B51A607F794341EEE5F4BB1F9032414C1715C5067E4341821FF9DE8E813241AA612F3B8387434126E2E6951B8532410279C5EB3989434172960F4B716F3241	\N	\N	\N	UNKNOWN	\N
2	test 2	01020000200808000003000000109E01C2EC554341320199222A493241109129B932584341F8F8F0C8294F324152F5964B6F5C4341ECB5EBF2FD493241	\N	\N	\N	UNKNOWN	\N
\.

COPY demo.demo03_edit_polygon (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	C'est des détails	010300002008080000010000000700000078A42D65F77A43412E3DE694695332411421590A60794341B60AAC0DF8443241E25D21157F7C4341AA9E6D63174532415883536FE77D4341823436CCB84A3241CC95477DF18143419E2F94290C4D3241840DD17FAD824341E28EF3FE6859324178A42D65F77A43412E3DE69469533241	\N	\N	\N	UNKNOWN	\N
3	New area	01030000200808000001000000050000007084093C0DAB434121CAFDF974983141FEEEB2070DAB4341AC43CECF05983141B9F07EE56AAC43418F405547039831411DCB2D186BAC4341BEDB8771729831417084093C0DAB434121CAFDF974983141	\N	\N	\N	UNKNOWN	\N
4	test 3	0103000020080800000100000004000000EEAA7170E86443412AEC81D9166532419CA118BD26634341EA46BD98E25832413511DF0225694341B1E0DEF1C75B3241EEAA7170E86443412AEC81D916653241	\N	\N	\N	UNKNOWN	\N
5		01030000200808000001000000050000002E8F5EA2537043411C8AA89617683241E6B07C0DB4724341DDA0285D6F6C3241CC607DD463754341FDF3034C20693241DE88869999724341F80C16B0A56032412E8F5EA2537043411C8AA89617683241	\N	\N	\N	UNKNOWN	\N
6		0103000020080800000100000004000000A3BD7D7EAC4F4341AD4F03E97C43324116205715C6524341308103762C4C32414DC3FE28B453434136FDF0F747433241A3BD7D7EAC4F4341AD4F03E97C433241	\N	\N	\N	UNKNOWN	\N
7	Yes !	010300002008080000010000000D0000006CA9DA732B96434140E9E9A97EC43241F1A2DD6EEB7E43414434E4B949C43241E7CBBBA15E7D4341DC32BAB4F7953241FF4CDA6BB1904341F821E1954EA032417AA6D550099243415C9A0112917D32412ED7F5FDAD7D434134709D210D7A3241D7D569B64C7E4341043D7C30EB6F3241E3D697E9059E4341BDE5BC8031723241620BEEE745964341A0FB13570FAB32417BE6347D1F82434135FF682610A53241977A097A4283434128AA9938B5B83241A5C544EEFF934341A03FE66865BB32416CA9DA732B96434140E9E9A97EC43241	\N	\N	\N	UNKNOWN	\N
\.

COPY demo.demo04_edit_multiline (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	multi	01050000200808000002000000010200000003000000E6839DAD3B7743418A685680DD7E324196B2C90EA97A434136773C68E3773241AA67655AD877434162045508D4743241010200000004000000A4314605E8774341F20E0CE40683324128D359C6647E434102A461B6CE7532418623AA5B367843414A2F73433D6D324128D6F4558F7643414609F7AA80723241	\N	\N	\N	UNKNOWN	\N
\.

COPY demo.demo05_edit_multipolygon (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	12	0106000020080800000200000001030000000200000005000000A00BCA6C2B7D43411A82142AE5653241A641E9C11B7D4341123C5218C1603241B09AE91F9E7F4341123C5218C1603241A42EAB75BD7F43416E76C9D109653241A00BCA6C2B7D43411A82142AE56532410500000034DD03F99E7D434192BA84D0AB643241C87266745F7F4341BFCFEE4E36643241D14315F4477F4341CAB3DB1A7D6132417F629E98817D434149E693058161324134DD03F99E7D434192BA84D0AB6432410103000000010000000500000040ABD61A267E4341EF7FE8F7B8633241C7AE3D85127E43418BFC139D2162324182C156B2C67E43419D9E719CF261324101F40E9DCA7E4341F21A7822B163324140ABD61A267E4341EF7FE8F7B8633241	\N	\N	\N	UNKNOWN	\N
\.

COPY demo.demo06_edit_parent (id, parent_name, geom) FROM stdin;
3197cfb3-621e-4ee4-8dac-71e99a8c28e7	The first parent	\N
83a48a71-ee4a-4d85-b66d-1947f4ea5401	The great parent	0103000020080800000100000005000000890364B6DC394341DAB376BD8CD032413C5A3C691CC143414A1712E259CF3241BBBE2A209DBE4341AEE6520B87313241C3802396CA38434143EAD882CF2A3241890364B6DC394341DAB376BD8CD03241
\.

SELECT pg_catalog.setval('demo.demo01_edit_point_idobj_seq', 5, true);

SELECT pg_catalog.setval('demo.demo02_edit_line_idobj_seq', 2, true);

SELECT pg_catalog.setval('demo.demo03_edit_polygon_idobj_seq', 7, true);

SELECT pg_catalog.setval('demo.demo04_edit_multiline_idobj_seq', 1, true);

SELECT pg_catalog.setval('demo.demo05_edit_multipolygon_idobj_seq', 1, true);

ALTER TABLE ONLY demo.demo01_edit_point
    ADD CONSTRAINT demo01_edit_point_pkey PRIMARY KEY (id);

ALTER TABLE ONLY demo.demo02_edit_line
    ADD CONSTRAINT demo02_edit_line_pkey PRIMARY KEY (id);

ALTER TABLE ONLY demo.demo03_edit_polygon
    ADD CONSTRAINT demo03_edit_polygon_pkey PRIMARY KEY (id);

ALTER TABLE ONLY demo.demo04_edit_multiline
    ADD CONSTRAINT demo04_edit_multiline_pkey PRIMARY KEY (id);

ALTER TABLE ONLY demo.demo05_edit_multipolygon
    ADD CONSTRAINT demo05_edit_multipolygon_pkey PRIMARY KEY (id);

ALTER TABLE ONLY demo.demo06_edit_parent
    ADD CONSTRAINT demo06_edit_parent_pkey PRIMARY KEY (id);

CREATE INDEX fki_demo01_demo06 ON demo.demo01_edit_point USING btree (parent_ref);

CREATE INDEX fki_demo01_demo06_parent_link ON demo.demo01_edit_point USING btree (parent_ref);

ALTER TABLE ONLY demo.demo01_edit_point
    ADD CONSTRAINT demo01_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id);

ALTER TABLE ONLY demo.demo02_edit_line
    ADD CONSTRAINT demo02_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;

ALTER TABLE ONLY demo.demo03_edit_polygon
    ADD CONSTRAINT demo03_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;

ALTER TABLE ONLY demo.demo04_edit_multiline
    ADD CONSTRAINT demo04_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;

ALTER TABLE ONLY demo.demo05_edit_multipolygon
    ADD CONSTRAINT demo05_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;

\unrestrict gxZ3jq7bNlXzXBsarz0yozIskC2LHEIFggC0Cx6F3w9wKDcFxR7lAusEdpB6Xg6

-- OGC servers and editable layers

SELECT pg_catalog.set_config('search_path', 'public', false);

INSERT INTO main.ogc_server (
    name, description, url, type, image_type, auth, wfs_support, is_single_tile,
    map_protocol, query_protocol, query_auth, edit_protocol, edit_auth, ogc_api_forward_path
) VALUES (
    'qgisserver', 'QGIS Server with gmf_project.qgs',
    'config://qgisserver/?MAP=/etc/qgisserver/project.qgs',
    'qgisserver', 'image/png', 'Standard auth', true, false,
    'WMS', 'WFS/GetFeature', 'Standard auth', 'OGC API - Features', 'Standard auth',
    true
);

INSERT INTO main.restrictionarea (name, readwrite) VALUES ('demo_edit', true);

INSERT INTO main.role_restrictionarea (role_id, restrictionarea_id)
SELECT ro.id, r.id FROM main.role ro, main.restrictionarea r
WHERE ro.name = 'role_admin' AND r.name = 'demo_edit';

DO $$
DECLARE
    layer_name text;
BEGIN
    FOREACH layer_name IN ARRAY ARRAY[
        'demo01_edit_point',
        'demo02_edit_line',
        'demo03_edit_polygon',
        'demo04_edit_multiline',
        'demo05_edit_multipolygon',
        'demo06_edit_parent'
    ] LOOP
        WITH item AS (
            INSERT INTO main.treeitem (type, name) VALUES ('l_wms', layer_name) RETURNING id
        ), layer AS (
            INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
        )
        INSERT INTO main.layer_wms (id, ogc_server_id, layer)
        SELECT layer.id, (SELECT id FROM main.ogc_server WHERE ogc_server.name = 'qgisserver'), layer_name
        FROM layer;

        INSERT INTO main.layer_restrictionarea (layer_id, restrictionarea_id)
        SELECT l.id, r.id FROM main.treeitem l, main.restrictionarea r
        WHERE l.name = layer_name AND l.type = 'l_wms' AND r.name = 'demo_edit';
    END LOOP;
END $$;

INSERT INTO main.ogc_server (
    name, description, url, type, image_type, auth, wfs_support, is_single_tile,
    map_protocol, query_protocol, query_auth, edit_protocol, edit_auth, ogc_api_forward_path
) VALUES (
    'qgisserver_bis', 'QGIS Server with gmf_project_bis.qgs',
    'config://qgisserver/?MAP=/etc/qgisserver/project_bis.qgs',
    'qgisserver', 'image/png', 'Standard auth', true, false,
    'WMS', 'WFS/GetFeature', 'Standard auth', 'OGC API - Features', 'Standard auth', true
);

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wms', 'demo_project_bis') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT layer.id, (SELECT id FROM main.ogc_server WHERE name = 'qgisserver_bis'), 'demo_project_bis'
FROM layer;

-- Theme demo

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 1, true FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'theme' AND g.name = 'demo' AND i.type = 'group' AND i.name = 'demo_group';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo';

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wms', 'demo_private') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, false FROM item RETURNING id
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT layer.id, (SELECT id FROM main.ogc_server WHERE name = 'qgisserver'), 'demo06_edit_parent'
FROM layer;

INSERT INTO main.metadata (name, value, item_id)
SELECT 'disclaimer', 'Demo private data disclaimer', id FROM main.treeitem
WHERE type = 'l_wms' AND name = 'demo_private';

INSERT INTO main.layer_restrictionarea (layer_id, restrictionarea_id)
SELECT l.id, r.id FROM main.treeitem l, main.restrictionarea r
WHERE l.name = 'demo_private' AND l.type = 'l_wms' AND r.name = 'demo_edit';

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 1 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'group' AND g.name = 'demo_group' AND i.type = 'l_wms' AND i.name = 'demo_private';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'demo_private';

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wms', 'demo_mapserver') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT layer.id, (SELECT id FROM main.ogc_server WHERE name = 'MapServer'), 'demo_parent'
FROM layer;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 2 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'group' AND g.name = 'demo_group' AND i.type = 'l_wms' AND i.name = 'demo_mapserver';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'demo_mapserver';

-- Background layer

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wmts', 'demo_swissimage') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_wmts (id, url, layer, image_type)
SELECT id, 'https://wmts.geo.admin.ch/EPSG/2056/1.0.0/WMTSCapabilities.xml', 'ch.swisstopo.swissimage-product', 'image/jpeg'
FROM layer;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'group' AND g.name = 'background' AND i.type = 'l_wmts' AND i.name = 'demo_swissimage';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wmts' AND l.name = 'demo_swissimage';

-- Search, print and admin user

CREATE EXTENSION IF NOT EXISTS pg_trgm;

INSERT INTO main.tsearch (label, layer_name, public, ts, the_geom, interface_id, actions)
SELECT parent_name, 'demo_edit_layers', true, to_tsvector('english', parent_name), geom, NULL,
    '[{"action": "add_layer", "data": "demo06_edit_parent"}]'
FROM demo.demo06_edit_parent WHERE parent_name = 'The great parent';

INSERT INTO main.tsearch (label, layer_name, public, ts, the_geom, interface_id)
SELECT details, 'demo_edit_layers', true, to_tsvector('english', details), geom, NULL
FROM demo.demo01_edit_point WHERE details = 'Girafe 2.0';

INSERT INTO main.functionality (name, value)
VALUES ('print_template', '1 A4 portrait'), ('print_template', '2 A4 landscape'), ('print_template', '5 A0 portrait');

INSERT INTO main.role_functionality (role_id, functionality_id)
SELECT r.id, f.id FROM main.role r, main.functionality f WHERE f.name = 'print_template';

UPDATE main_static."user" SET is_password_changed = TRUE WHERE username = 'admin';

-- Group of the editable layers

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_edit_layers') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 1 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'theme' AND g.name = 'demo' AND i.type = 'group' AND i.name = 'demo_edit_layers';

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, o.ordering
FROM main.treeitem g, main.treeitem i,
    (VALUES
        ('demo01_edit_point', 0),
        ('demo02_edit_line', 1),
        ('demo03_edit_polygon', 2),
        ('demo04_edit_multiline', 3),
        ('demo05_edit_multipolygon', 4),
        ('demo06_edit_parent', 5)
    ) AS o (name, ordering)
WHERE g.type = 'group' AND g.name = 'demo_edit_layers' AND i.type = 'l_wms' AND i.name = o.name;

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name IN (
    'demo01_edit_point', 'demo02_edit_line', 'demo03_edit_polygon',
    'demo04_edit_multiline', 'demo05_edit_multipolygon', 'demo06_edit_parent'
);

-- Theme demo_bis

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_bis') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 2, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'theme' AND g.name = 'demo_bis' AND i.type = 'group' AND i.name = 'demo_edit_layers';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_bis';

INSERT INTO main.tsearch (label, layer_name, public, ts, actions)
VALUES
    ('Theme demo_bis', 'themes', true, to_tsvector('english', 'Theme demo_bis'),
        '[{"action": "add_theme", "data": "demo_bis"}]'),
    ('Group demo_edit_layers', 'groups', true, to_tsvector('english', 'Group demo_edit_layers'),
        '[{"action": "add_group", "data": "demo_edit_layers"}]');

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_project_bis_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 1 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'theme' AND g.name = 'demo_bis' AND i.type = 'group' AND i.name = 'demo_project_bis_group';

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'group' AND g.name = 'demo_project_bis_group' AND i.type = 'l_wms' AND i.name = 'demo_project_bis';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'demo_project_bis';

-- Restrictions

CREATE TABLE demo.demo_restriction (
    id integer PRIMARY KEY,
    name text NOT NULL,
    geom geometry(Point, 2056) NOT NULL
);

INSERT INTO demo.demo_restriction (id, name, geom)
VALUES
    (1, 'Ouest', ST_SetSRID(ST_MakePoint(2555000, 1207500), 2056)),
    (2, 'Est', ST_SetSRID(ST_MakePoint(2565000, 1207500), 2056)),
    (3, 'Hors zone', ST_SetSRID(ST_MakePoint(2575000, 1207500), 2056));

INSERT INTO main.role (name, description)
VALUES ('role_est', 'Demo of the restriction areas'), ('role_ouest', 'Demo of the restriction areas');

INSERT INTO main_static."user" (type, username, display_name, password, email, is_password_changed, deactivated, settings_role_id, tech_data)
SELECT 'user', u.username, u.username, u.password, u.username || '@example.com', true, false, r.id, ''
FROM main.role r, (VALUES
    ('est', 'role_est', '$6$testsuiteest$1/.uJSFd0vy1.VpvdG8OaCGvaBk.0GYzPqR62R5eaqO6Gd.xesWpr2/G0Bb32cBi4tmahrOYkOTLuz16U5.KS0'),
    ('ouest', 'role_ouest', '$6$testsuiteouest$8npI40SEyk.yE8LDZYurE7uvkmknerBhRfExwkGnN2tDiODm9x/mHXbyHWwYUb3weIvijqnyFpgnQmuwE3rqZ1'),
    ('multi', 'role_est', '$6$testsuitemulti$2n4Btwq9f0eGv0nrCk3C1BF1aq96eUDd13OyC7Q9/y7brMJSaLqY4c2vELcMEQCdv4yoGLPHQbgSPOLX/M.0h.')
) AS u (username, settings_role, password)
WHERE r.name = u.settings_role;

INSERT INTO main_static.user_role (user_id, role_id)
SELECT u.id, r.id FROM main_static."user" u, main.role r
WHERE (u.username, r.name) IN (
    ('est', 'role_est'), ('ouest', 'role_ouest'), ('multi', 'role_est'), ('multi', 'role_ouest')
);

INSERT INTO main.restrictionarea (name, readwrite, area)
VALUES
    ('demo_ouest', false, ST_Multi(ST_MakeEnvelope(2550000, 1200000, 2560000, 1215000, 2056))),
    ('demo_est', false, ST_Multi(ST_MakeEnvelope(2560000, 1200000, 2570000, 1215000, 2056)));

INSERT INTO main.role_restrictionarea (role_id, restrictionarea_id)
SELECT ro.id, ra.id FROM main.role ro, main.restrictionarea ra
WHERE (ro.name, ra.name) IN (('role_est', 'demo_est'), ('role_ouest', 'demo_ouest'));

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wms', 'demo_restriction') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, false FROM item RETURNING id
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT layer.id, (SELECT id FROM main.ogc_server WHERE name = 'MapServer'), 'demo_restriction'
FROM layer;

INSERT INTO main.layer_restrictionarea (layer_id, restrictionarea_id)
SELECT l.id, r.id FROM main.treeitem l, main.restrictionarea r
WHERE l.type = 'l_wms' AND l.name = 'demo_restriction' AND r.name IN ('demo_est', 'demo_ouest');

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_restriction_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_restriction_theme') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 3, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE (g.type, g.name, i.type, i.name) IN (
    ('theme', 'demo_restriction_theme', 'group', 'demo_restriction_group'),
    ('group', 'demo_restriction_group', 'l_wms', 'demo_restriction')
);

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_restriction_theme';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'demo_restriction';

-- Pytree testing area

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wms', 'pytree testing area') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT layer.id, (SELECT id FROM main.ogc_server WHERE name = 'MapServer'), 'pytree_testing_area'
FROM layer;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_pytree_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_pytree') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 4, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE (g.type, g.name, i.type, i.name) IN (
    ('theme', 'demo_pytree', 'group', 'demo_pytree_group'),
    ('group', 'demo_pytree_group', 'l_wms', 'pytree testing area')
);

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_pytree';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'pytree testing area';

-- Disclaimers of a theme and of a group

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_disclaimer_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_disclaimer') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 5, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, v.ordering
FROM (VALUES
    ('theme', 'demo_disclaimer', 'group', 'demo_disclaimer_group', 0),
    ('group', 'demo_disclaimer_group', 'l_wms', 'demo_mapserver', 0),
    ('group', 'demo_disclaimer_group', 'l_wms', 'pytree testing area', 1)
) AS v (parent_type, parent_name, item_type, item_name, ordering)
JOIN main.treeitem g ON g.type = v.parent_type AND g.name = v.parent_name
JOIN main.treeitem i ON i.type = v.item_type AND i.name = v.item_name;

INSERT INTO main.metadata (name, value, item_id)
SELECT 'disclaimer', v.value, i.id
FROM (VALUES
    ('demo_disclaimer', 'Demo theme disclaimer: https://geomapfish.org/'),
    ('demo_disclaimer_group', 'Demo group disclaimer')
) AS v (name, value)
JOIN main.treeitem i ON i.name = v.name;

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_disclaimer';

-- Time layers: one bar of 20 m per date, side by side and higher and higher

CREATE TABLE demo.demo_time (
    id serial PRIMARY KEY,
    series text NOT NULL,
    name text NOT NULL,
    date timestamp NOT NULL,
    geom geometry(Polygon, 2056) NOT NULL
);

INSERT INTO demo.demo_time (series, name, date, geom)
SELECT s.series, to_char(d.date, s.format), d.date,
    ST_MakeEnvelope(2550000 + 20 * (d.n - 1), 1205000, 2550000 + 20 * d.n, 1205100 + 5 * d.n, 2056)
FROM (VALUES
    ('year', 'YYYY', '2015-01-01', '2024-01-01', '1 year'),
    ('month', 'YYYY-MM', '2024-01-01', '2024-12-01', '1 month'),
    ('day', 'YYYY-MM-DD', '2024-06-01', '2024-06-30', '1 day'),
    ('hour', 'YYYY-MM-DD HH24:MI', '2024-06-01', '2024-06-03', '1 hour')
) AS s (series, format, first, last, step),
    generate_series(s.first::timestamp, s.last::timestamp, s.step::interval) WITH ORDINALITY AS d (date, n);

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_time') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 6, true FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_time_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

INSERT INTO main.treeitem (type, name)
VALUES
    ('l_wms', 'demo_time_year'), ('l_wms', 'demo_time_month'), ('l_wms', 'demo_time_day'),
    ('l_wms', 'demo_time_day_picker'), ('l_wms', 'demo_time_range_hour'), ('l_wms', 'demo_time_range_minute');

INSERT INTO main.layer (id, public)
SELECT id, true FROM main.treeitem WHERE type = 'l_wms' AND name LIKE 'demo\_time\_%';

INSERT INTO main.layer_wms (id, ogc_server_id, layer, time_mode, time_widget)
SELECT i.id, s.id, i.name,
    CASE WHEN i.name LIKE '%\_range\_%' THEN 'range' ELSE 'value' END,
    CASE WHEN i.name IN ('demo_time_day_picker', 'demo_time_range_minute') THEN 'datepicker' ELSE 'slider' END
FROM main.treeitem i, main.ogc_server s
WHERE i.type = 'l_wms' AND i.name LIKE 'demo\_time\_%' AND s.name = 'MapServer';

-- The queries are filtered on this attribute
INSERT INTO main.metadata (name, value, item_id)
SELECT 'timeAttribute', 'date', id FROM main.treeitem WHERE type = 'l_wms' AND name LIKE 'demo\_time\_%';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, i.id FROM main.interface f, main.treeitem i
WHERE f.name IN ('desktop', 'mobile') AND i.type = 'l_wms' AND i.name LIKE 'demo\_time\_%';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_time';

-- The layer of another OGC server makes the group mixed: each layer has its own time widget, not the group
INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, v.ordering
FROM (VALUES
    ('theme', 'demo_time', 'group', 'demo_time_group', 0),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_year', 0),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_month', 1),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_day', 2),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_day_picker', 3),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_range_hour', 4),
    ('group', 'demo_time_group', 'l_wms', 'demo_time_range_minute', 5),
    ('group', 'demo_time_group', 'l_wms', 'demo06_edit_parent', 6)
) AS v (parent_type, parent_name, item_type, item_name, ordering)
JOIN main.treeitem g ON g.type = v.parent_type AND g.name = v.parent_name
JOIN main.treeitem i ON i.type = v.item_type AND i.name = v.item_name;

-- COG layer

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_cog', 'demo_cog') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_cog (id, url)
SELECT id, 'https://sitn.ne.ch/geodata/pointclouds/Aeriallidar/Swisssurface3d/05_Grid/mns/swisstopo_swisssurface3d_mns_50cm_shaded.cog.tif'
FROM layer;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_cog_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_cog_theme') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 7, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE (g.type, g.name, i.type, i.name) IN (
    ('theme', 'demo_cog_theme', 'group', 'demo_cog_group'),
    ('group', 'demo_cog_group', 'l_cog', 'demo_cog')
);

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_cog_theme';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_cog' AND l.name = 'demo_cog';

-- Exclusive group, in a theme with its own default background

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('l_wmts', 'demo_pixelkarte') RETURNING id
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item RETURNING id
)
INSERT INTO main.layer_wmts (id, url, layer, image_type)
SELECT id, 'https://wmts.geo.admin.ch/EPSG/2056/1.0.0/WMTSCapabilities.xml', 'ch.swisstopo.pixelkarte-grau', 'image/jpeg'
FROM layer;

WITH item AS (
    INSERT INTO main.treeitem (type, name)
    VALUES ('l_wms', 'demo_exclusive_points'), ('l_wms', 'demo_exclusive_lines'), ('l_wms', 'demo_exclusive_polygons')
    RETURNING id, name
), layer AS (
    INSERT INTO main.layer (id, public) SELECT id, true FROM item
)
INSERT INTO main.layer_wms (id, ogc_server_id, layer)
SELECT id, (SELECT id FROM main.ogc_server WHERE name = 'MapServer'), name FROM item;

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('group', 'demo_exclusive_group') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.layergroup (id) SELECT id FROM grp;

INSERT INTO main.metadata (name, value, item_id)
SELECT 'exclusiveGroup', 'true', id FROM main.treeitem WHERE type = 'group' AND name = 'demo_exclusive_group';

WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_exclusive') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 8, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, v.ordering
FROM (VALUES
    ('group', 'background', 'l_wmts', 'demo_pixelkarte', 1),
    ('theme', 'demo_exclusive', 'group', 'demo_exclusive_group', 0),
    ('group', 'demo_exclusive_group', 'l_wms', 'demo_exclusive_points', 0),
    ('group', 'demo_exclusive_group', 'l_wms', 'demo_exclusive_lines', 1),
    ('group', 'demo_exclusive_group', 'l_wms', 'demo_exclusive_polygons', 2)
) AS v (group_type, group_name, item_type, item_name, ordering)
JOIN main.treeitem g ON g.type = v.group_type AND g.name = v.group_name
JOIN main.treeitem i ON i.type = v.item_type AND i.name = v.item_name;

WITH f AS (
    INSERT INTO main.functionality (name, value) VALUES ('default_basemap', 'demo_pixelkarte') RETURNING id
)
INSERT INTO main.theme_functionality (theme_id, functionality_id)
SELECT t.id, f.id FROM main.treeitem t, f WHERE t.type = 'theme' AND t.name = 'demo_exclusive';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_exclusive';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile')
    AND (l.type = 'l_wmts' AND l.name = 'demo_pixelkarte' OR l.type = 'l_wms' AND l.name LIKE 'demo\_exclusive\_%');
