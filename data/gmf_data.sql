-- Demo data (dump of the demo schema of the SITN, tables edited through gmf_project.qgs) and GeoMapFish
-- admin configuration, loaded before gmf_theme.sql.

--
-- PostgreSQL database dump
--

\restrict gxZ3jq7bNlXzXBsarz0yozIskC2LHEIFggC0Cx6F3w9wKDcFxR7lAusEdpB6Xg6

-- Dumped from database version 18.1
-- Dumped by pg_dump version 18.4

-- Started on 2026-12-18 14:11:56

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

--
-- TOC entry 32 (class 2615 OID 10970564)
-- Name: demo; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA demo;


--
-- TOC entry 4620 (class 1247 OID 28842181)
-- Name: state_enum; Type: TYPE; Schema: demo; Owner: -
--

CREATE TYPE demo.state_enum AS ENUM (
    'OPEN',
    'CLOSED',
    'UNKNOWN'
);


--
-- TOC entry 2040 (class 1259 OID 10970566)
-- Name: demo01_edit_point; Type: TABLE; Schema: demo; Owner: -
--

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


--
-- TOC entry 2039 (class 1259 OID 10970565)
-- Name: demo01_edit_point_idobj_seq; Type: SEQUENCE; Schema: demo; Owner: -
--

CREATE SEQUENCE demo.demo01_edit_point_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 11283 (class 0 OID 0)
-- Dependencies: 2039
-- Name: demo01_edit_point_idobj_seq; Type: SEQUENCE OWNED BY; Schema: demo; Owner: -
--

ALTER SEQUENCE demo.demo01_edit_point_idobj_seq OWNED BY demo.demo01_edit_point.id;


--
-- TOC entry 2042 (class 1259 OID 10970576)
-- Name: demo02_edit_line; Type: TABLE; Schema: demo; Owner: -
--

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


--
-- TOC entry 2041 (class 1259 OID 10970575)
-- Name: demo02_edit_line_idobj_seq; Type: SEQUENCE; Schema: demo; Owner: -
--

CREATE SEQUENCE demo.demo02_edit_line_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 11284 (class 0 OID 0)
-- Dependencies: 2041
-- Name: demo02_edit_line_idobj_seq; Type: SEQUENCE OWNED BY; Schema: demo; Owner: -
--

ALTER SEQUENCE demo.demo02_edit_line_idobj_seq OWNED BY demo.demo02_edit_line.id;


--
-- TOC entry 2044 (class 1259 OID 10970586)
-- Name: demo03_edit_polygon; Type: TABLE; Schema: demo; Owner: -
--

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


--
-- TOC entry 2043 (class 1259 OID 10970585)
-- Name: demo03_edit_polygon_idobj_seq; Type: SEQUENCE; Schema: demo; Owner: -
--

CREATE SEQUENCE demo.demo03_edit_polygon_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 11285 (class 0 OID 0)
-- Dependencies: 2043
-- Name: demo03_edit_polygon_idobj_seq; Type: SEQUENCE OWNED BY; Schema: demo; Owner: -
--

ALTER SEQUENCE demo.demo03_edit_polygon_idobj_seq OWNED BY demo.demo03_edit_polygon.id;


--
-- TOC entry 2046 (class 1259 OID 10970596)
-- Name: demo04_edit_multiline; Type: TABLE; Schema: demo; Owner: -
--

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


--
-- TOC entry 2045 (class 1259 OID 10970595)
-- Name: demo04_edit_multiline_idobj_seq; Type: SEQUENCE; Schema: demo; Owner: -
--

CREATE SEQUENCE demo.demo04_edit_multiline_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 11286 (class 0 OID 0)
-- Dependencies: 2045
-- Name: demo04_edit_multiline_idobj_seq; Type: SEQUENCE OWNED BY; Schema: demo; Owner: -
--

ALTER SEQUENCE demo.demo04_edit_multiline_idobj_seq OWNED BY demo.demo04_edit_multiline.id;


--
-- TOC entry 2048 (class 1259 OID 10970606)
-- Name: demo05_edit_multipolygon; Type: TABLE; Schema: demo; Owner: -
--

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


--
-- TOC entry 2047 (class 1259 OID 10970605)
-- Name: demo05_edit_multipolygon_idobj_seq; Type: SEQUENCE; Schema: demo; Owner: -
--

CREATE SEQUENCE demo.demo05_edit_multipolygon_idobj_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 11287 (class 0 OID 0)
-- Dependencies: 2047
-- Name: demo05_edit_multipolygon_idobj_seq; Type: SEQUENCE OWNED BY; Schema: demo; Owner: -
--

ALTER SEQUENCE demo.demo05_edit_multipolygon_idobj_seq OWNED BY demo.demo05_edit_multipolygon.id;


--
-- TOC entry 2097 (class 1259 OID 28842193)
-- Name: demo06_edit_parent; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.demo06_edit_parent (
    id uuid DEFAULT uuidv4() NOT NULL,
    parent_name character varying(256),
    geom public.geometry(Polygon,2056)
);


--
-- TOC entry 11012 (class 2604 OID 10970569)
-- Name: demo01_edit_point id; Type: DEFAULT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo01_edit_point ALTER COLUMN id SET DEFAULT nextval('demo.demo01_edit_point_idobj_seq'::regclass);


--
-- TOC entry 11014 (class 2604 OID 10970579)
-- Name: demo02_edit_line id; Type: DEFAULT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo02_edit_line ALTER COLUMN id SET DEFAULT nextval('demo.demo02_edit_line_idobj_seq'::regclass);


--
-- TOC entry 11016 (class 2604 OID 10970589)
-- Name: demo03_edit_polygon id; Type: DEFAULT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo03_edit_polygon ALTER COLUMN id SET DEFAULT nextval('demo.demo03_edit_polygon_idobj_seq'::regclass);


--
-- TOC entry 11018 (class 2604 OID 10970599)
-- Name: demo04_edit_multiline id; Type: DEFAULT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo04_edit_multiline ALTER COLUMN id SET DEFAULT nextval('demo.demo04_edit_multiline_idobj_seq'::regclass);


--
-- TOC entry 11020 (class 2604 OID 10970609)
-- Name: demo05_edit_multipolygon id; Type: DEFAULT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo05_edit_multipolygon ALTER COLUMN id SET DEFAULT nextval('demo.demo05_edit_multipolygon_idobj_seq'::regclass);


--
-- TOC entry 11268 (class 0 OID 10970566)
-- Dependencies: 2040
-- Data for Name: demo01_edit_point; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo01_edit_point (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	Girafe 2.0	01010000200808000011A8B6DA44844341F1AFDCC5367A3241	\N	\N	\N	UNKNOWN	\N
2	Stéphane Malta THE BEST	0101000020080800002B60B3BB457B434129833B123F903241	\N	\N	\N	CLOSED	\N
3	test	0101000020080800002F9BAB4751874341395CE10E9B683241	\N	\N	\N	CLOSED	\N
5	ttes	010100002008080000F600129736794341BB19CC2E657A3241	\N	\N	\N	OPEN	\N
4	ttes	010100002008080000467C277E478043410FD4299BA99D3241	TRE	\N	\N	CLOSED	2026-11-12 16:17:10+01
\.


--
-- TOC entry 11270 (class 0 OID 10970576)
-- Dependencies: 2042
-- Data for Name: demo02_edit_line; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo02_edit_line (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	test2	0102000020080800000400000008B51A607F794341EEE5F4BB1F9032414C1715C5067E4341821FF9DE8E813241AA612F3B8387434126E2E6951B8532410279C5EB3989434172960F4B716F3241	\N	\N	\N	UNKNOWN	\N
2	test 2	01020000200808000003000000109E01C2EC554341320199222A493241109129B932584341F8F8F0C8294F324152F5964B6F5C4341ECB5EBF2FD493241	\N	\N	\N	UNKNOWN	\N
\.


--
-- TOC entry 11272 (class 0 OID 10970586)
-- Dependencies: 2044
-- Data for Name: demo03_edit_polygon; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo03_edit_polygon (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	C'est des détails	010300002008080000010000000700000078A42D65F77A43412E3DE694695332411421590A60794341B60AAC0DF8443241E25D21157F7C4341AA9E6D63174532415883536FE77D4341823436CCB84A3241CC95477DF18143419E2F94290C4D3241840DD17FAD824341E28EF3FE6859324178A42D65F77A43412E3DE69469533241	\N	\N	\N	UNKNOWN	\N
3	New area	01030000200808000001000000050000007084093C0DAB434121CAFDF974983141FEEEB2070DAB4341AC43CECF05983141B9F07EE56AAC43418F405547039831411DCB2D186BAC4341BEDB8771729831417084093C0DAB434121CAFDF974983141	\N	\N	\N	UNKNOWN	\N
4	test 3	0103000020080800000100000004000000EEAA7170E86443412AEC81D9166532419CA118BD26634341EA46BD98E25832413511DF0225694341B1E0DEF1C75B3241EEAA7170E86443412AEC81D916653241	\N	\N	\N	UNKNOWN	\N
5		01030000200808000001000000050000002E8F5EA2537043411C8AA89617683241E6B07C0DB4724341DDA0285D6F6C3241CC607DD463754341FDF3034C20693241DE88869999724341F80C16B0A56032412E8F5EA2537043411C8AA89617683241	\N	\N	\N	UNKNOWN	\N
6		0103000020080800000100000004000000A3BD7D7EAC4F4341AD4F03E97C43324116205715C6524341308103762C4C32414DC3FE28B453434136FDF0F747433241A3BD7D7EAC4F4341AD4F03E97C433241	\N	\N	\N	UNKNOWN	\N
7	Yes !	010300002008080000010000000D0000006CA9DA732B96434140E9E9A97EC43241F1A2DD6EEB7E43414434E4B949C43241E7CBBBA15E7D4341DC32BAB4F7953241FF4CDA6BB1904341F821E1954EA032417AA6D550099243415C9A0112917D32412ED7F5FDAD7D434134709D210D7A3241D7D569B64C7E4341043D7C30EB6F3241E3D697E9059E4341BDE5BC8031723241620BEEE745964341A0FB13570FAB32417BE6347D1F82434135FF682610A53241977A097A4283434128AA9938B5B83241A5C544EEFF934341A03FE66865BB32416CA9DA732B96434140E9E9A97EC43241	\N	\N	\N	UNKNOWN	\N
\.


--
-- TOC entry 11274 (class 0 OID 10970596)
-- Dependencies: 2046
-- Data for Name: demo04_edit_multiline; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo04_edit_multiline (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	multi	01050000200808000002000000010200000003000000E6839DAD3B7743418A685680DD7E324196B2C90EA97A434136773C68E3773241AA67655AD877434162045508D4743241010200000004000000A4314605E8774341F20E0CE40683324128D359C6647E434102A461B6CE7532418623AA5B367843414A2F73433D6D324128D6F4558F7643414609F7AA80723241	\N	\N	\N	UNKNOWN	\N
\.


--
-- TOC entry 11276 (class 0 OID 10970606)
-- Dependencies: 2048
-- Data for Name: demo05_edit_multipolygon; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo05_edit_multipolygon (id, details, geom, code, parent_ref, status, state, born_when) FROM stdin;
1	12	0106000020080800000200000001030000000200000005000000A00BCA6C2B7D43411A82142AE5653241A641E9C11B7D4341123C5218C1603241B09AE91F9E7F4341123C5218C1603241A42EAB75BD7F43416E76C9D109653241A00BCA6C2B7D43411A82142AE56532410500000034DD03F99E7D434192BA84D0AB643241C87266745F7F4341BFCFEE4E36643241D14315F4477F4341CAB3DB1A7D6132417F629E98817D434149E693058161324134DD03F99E7D434192BA84D0AB6432410103000000010000000500000040ABD61A267E4341EF7FE8F7B8633241C7AE3D85127E43418BFC139D2162324182C156B2C67E43419D9E719CF261324101F40E9DCA7E4341F21A7822B163324140ABD61A267E4341EF7FE8F7B8633241	\N	\N	\N	UNKNOWN	\N
\.


--
-- TOC entry 11277 (class 0 OID 28842193)
-- Dependencies: 2097
-- Data for Name: demo06_edit_parent; Type: TABLE DATA; Schema: demo; Owner: -
--

COPY demo.demo06_edit_parent (id, parent_name, geom) FROM stdin;
3197cfb3-621e-4ee4-8dac-71e99a8c28e7	The first parent	\N
83a48a71-ee4a-4d85-b66d-1947f4ea5401	The great parent	0103000020080800000100000005000000890364B6DC394341DAB376BD8CD032413C5A3C691CC143414A1712E259CF3241BBBE2A209DBE4341AEE6520B87313241C3802396CA38434143EAD882CF2A3241890364B6DC394341DAB376BD8CD03241
\.


--
-- TOC entry 11288 (class 0 OID 0)
-- Dependencies: 2039
-- Name: demo01_edit_point_idobj_seq; Type: SEQUENCE SET; Schema: demo; Owner: -
--

SELECT pg_catalog.setval('demo.demo01_edit_point_idobj_seq', 5, true);


--
-- TOC entry 11289 (class 0 OID 0)
-- Dependencies: 2041
-- Name: demo02_edit_line_idobj_seq; Type: SEQUENCE SET; Schema: demo; Owner: -
--

SELECT pg_catalog.setval('demo.demo02_edit_line_idobj_seq', 2, true);


--
-- TOC entry 11290 (class 0 OID 0)
-- Dependencies: 2043
-- Name: demo03_edit_polygon_idobj_seq; Type: SEQUENCE SET; Schema: demo; Owner: -
--

SELECT pg_catalog.setval('demo.demo03_edit_polygon_idobj_seq', 7, true);


--
-- TOC entry 11291 (class 0 OID 0)
-- Dependencies: 2045
-- Name: demo04_edit_multiline_idobj_seq; Type: SEQUENCE SET; Schema: demo; Owner: -
--

SELECT pg_catalog.setval('demo.demo04_edit_multiline_idobj_seq', 1, true);


--
-- TOC entry 11292 (class 0 OID 0)
-- Dependencies: 2047
-- Name: demo05_edit_multipolygon_idobj_seq; Type: SEQUENCE SET; Schema: demo; Owner: -
--

SELECT pg_catalog.setval('demo.demo05_edit_multipolygon_idobj_seq', 1, true);


--
-- TOC entry 11024 (class 2606 OID 10970574)
-- Name: demo01_edit_point demo01_edit_point_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo01_edit_point
    ADD CONSTRAINT demo01_edit_point_pkey PRIMARY KEY (id);


--
-- TOC entry 11028 (class 2606 OID 10970584)
-- Name: demo02_edit_line demo02_edit_line_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo02_edit_line
    ADD CONSTRAINT demo02_edit_line_pkey PRIMARY KEY (id);


--
-- TOC entry 11030 (class 2606 OID 10970594)
-- Name: demo03_edit_polygon demo03_edit_polygon_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo03_edit_polygon
    ADD CONSTRAINT demo03_edit_polygon_pkey PRIMARY KEY (id);


--
-- TOC entry 11032 (class 2606 OID 10970604)
-- Name: demo04_edit_multiline demo04_edit_multiline_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo04_edit_multiline
    ADD CONSTRAINT demo04_edit_multiline_pkey PRIMARY KEY (id);


--
-- TOC entry 11034 (class 2606 OID 10970614)
-- Name: demo05_edit_multipolygon demo05_edit_multipolygon_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo05_edit_multipolygon
    ADD CONSTRAINT demo05_edit_multipolygon_pkey PRIMARY KEY (id);


--
-- TOC entry 11036 (class 2606 OID 28842199)
-- Name: demo06_edit_parent demo06_edit_parent_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo06_edit_parent
    ADD CONSTRAINT demo06_edit_parent_pkey PRIMARY KEY (id);


--
-- TOC entry 11025 (class 1259 OID 28856418)
-- Name: fki_demo01_demo06; Type: INDEX; Schema: demo; Owner: -
--

CREATE INDEX fki_demo01_demo06 ON demo.demo01_edit_point USING btree (parent_ref);


--
-- TOC entry 11026 (class 1259 OID 28842213)
-- Name: fki_demo01_demo06_parent_link; Type: INDEX; Schema: demo; Owner: -
--

CREATE INDEX fki_demo01_demo06_parent_link ON demo.demo01_edit_point USING btree (parent_ref);


--
-- TOC entry 11037 (class 2606 OID 28856413)
-- Name: demo01_edit_point demo01_demo06; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo01_edit_point
    ADD CONSTRAINT demo01_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id);


--
-- TOC entry 11038 (class 2606 OID 28856803)
-- Name: demo02_edit_line demo02_demo06; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo02_edit_line
    ADD CONSTRAINT demo02_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;


--
-- TOC entry 11039 (class 2606 OID 28856808)
-- Name: demo03_edit_polygon demo03_demo06; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo03_edit_polygon
    ADD CONSTRAINT demo03_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;


--
-- TOC entry 11040 (class 2606 OID 28856813)
-- Name: demo04_edit_multiline demo04_demo06; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo04_edit_multiline
    ADD CONSTRAINT demo04_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;


--
-- TOC entry 11041 (class 2606 OID 28856818)
-- Name: demo05_edit_multipolygon demo05_demo06; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.demo05_edit_multipolygon
    ADD CONSTRAINT demo05_demo06 FOREIGN KEY (parent_ref) REFERENCES demo.demo06_edit_parent(id) ON DELETE SET NULL;


-- Completed on 2026-12-18 14:11:57

--
-- PostgreSQL database dump complete
--

\unrestrict gxZ3jq7bNlXzXBsarz0yozIskC2LHEIFggC0Cx6F3w9wKDcFxR7lAusEdpB6Xg6

-- The dump empties the search path
SELECT pg_catalog.set_config('search_path', 'public', false);

-- GeoMapFish admin configuration for gmf_project.qgs (same rows as created through the admin interface):
-- an OGC server 'qgisserver', one public WMS layer per layer of the project and a read/write restriction
-- area for role_admin (required to create, update and delete features).


INSERT INTO main.ogc_server (
    name, description, url, type, image_type, auth, wfs_support, is_single_tile,
    map_protocol, query_protocol, query_auth, edit_protocol, edit_auth, ogc_api_forward_path
) VALUES (
    'qgisserver', 'QGIS Server with gmf_project.qgs',
    'config://qgisserver/?MAP=/etc/qgisserver/project.qgs',
    'qgisserver', 'image/png', 'Standard auth', true, false,
    'WMS', 'WFS/GetFeature', 'Standard auth', 'OGC API - Features', 'Standard auth',
    -- QGIS Server builds the OGC API links from the request path: forward the path seen by the client
    -- (/mapserv_proxy/qgisserver/ogcapi/...) instead of /ogcapi/..., otherwise the links give 404
    true
);

INSERT INTO main.restrictionarea (name, readwrite) VALUES ('demo_edit', true);

INSERT INTO main.role_restrictionarea (role_id, restrictionarea_id)
SELECT ro.id, r.id FROM main.role ro, main.restrictionarea r
WHERE ro.name = 'role_admin' AND r.name = 'demo_edit';

-- One editable WMS layer per layer of gmf_project.qgs (in the restriction area demo_edit, editable by
-- role_admin), in the group demo_edit_layers of the theme demo, see gmf_theme.sql.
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

-- OGC server 'qgisserver_bis' for gmf_project_bis.qgs, served by the same QGIS Server: the GeoMapFish
-- plugin only serves the projects (MAP) of an OGC server, read when QGIS Server starts.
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
