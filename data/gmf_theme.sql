-- Complement to gmf_data.sql: a public theme 'demo' with a group demo_group (private and MapServer
-- layers) and a group demo_edit_layers with one editable layer per demo table, available in the desktop
-- and mobile interfaces, so the layers are visible in GeoGirafe.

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

-- Private layer (only for role_admin, through the demo_edit restriction area) with a disclaimer,
-- used by the authentication and disclaimer tests.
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

-- Public layer of the OGC server 'MapServer' (created by GeoMapFish), layer demo_parent of
-- mapserver/test_suite.map: like in production, it's only published in EPSG:2056.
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

-- Full-text search entries (the search uses the similarity function of pg_trgm)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

INSERT INTO main.tsearch (label, layer_name, public, ts, the_geom, interface_id, actions)
SELECT parent_name, 'demo_edit_layers', true, to_tsvector('english', parent_name), geom, NULL,
    '[{"action": "add_layer", "data": "demo06_edit_parent"}]'
FROM demo.demo06_edit_parent WHERE parent_name = 'The great parent';

INSERT INTO main.tsearch (label, layer_name, public, ts, the_geom, interface_id)
SELECT details, 'demo_edit_layers', true, to_tsvector('english', details), geom, NULL
FROM demo.demo01_edit_point WHERE details = 'Girafe 2.0';

-- Print templates available for every role
INSERT INTO main.functionality (name, value)
VALUES ('print_template', '1 A4 portrait'), ('print_template', '2 A4 landscape');

INSERT INTO main.role_functionality (role_id, functionality_id)
SELECT r.id, f.id FROM main.role r, main.functionality f WHERE f.name = 'print_template';

-- GeoMapFish doesn't open a session with the login form while the initial password of admin is not changed
UPDATE main_static."user" SET is_password_changed = TRUE WHERE username = 'admin';

-- Group of the theme demo with one editable layer per layer of gmf_project.qgs (see gmf_data.sql)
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

-- Second theme with the group of the editable layers, for the theme selection and custom theme tests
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

-- Search entries to add a theme or a group
INSERT INTO main.tsearch (label, layer_name, public, ts, actions)
VALUES
    ('Theme demo_bis', 'themes', true, to_tsvector('english', 'Theme demo_bis'),
        '[{"action": "add_theme", "data": "demo_bis"}]'),
    ('Group demo_edit_layers', 'groups', true, to_tsvector('english', 'Group demo_edit_layers'),
        '[{"action": "add_group", "data": "demo_edit_layers"}]');

-- Group of the theme demo_bis with the layer of gmf_project_bis.qgs (OGC server qgisserver_bis)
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
