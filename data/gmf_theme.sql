-- Complement to gmf_data.sql: a public theme 'demo' with a group containing the demo_edit layer,
-- available in the desktop and mobile interfaces, so the layers are visible in GeoGirafe.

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

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'group' AND g.name = 'demo_group' AND i.type = 'l_wms' AND i.name = 'demo_edit';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo';

INSERT INTO main.interface_layer (interface_id, layer_id)
SELECT f.id, l.id FROM main.interface f, main.treeitem l
WHERE f.name IN ('desktop', 'mobile') AND l.type = 'l_wms' AND l.name = 'demo_edit';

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
SELECT 'Parent 1', 'demo_edit', true, to_tsvector('english', 'Parent 1'), geom, NULL,
    '[{"action": "add_layer", "data": "demo_edit"}]'
FROM demo.demo06_edit_parent WHERE parent_name = 'Parent 1';

INSERT INTO main.tsearch (label, layer_name, public, ts, the_geom, interface_id)
SELECT 'Seed feature', 'demo_edit', true, to_tsvector('english', 'Seed feature'), geom, NULL
FROM demo.demo01_edit_point WHERE details = 'Seed feature';

-- Print templates available for every role
INSERT INTO main.functionality (name, value)
VALUES ('print_template', '1 A4 portrait'), ('print_template', '2 A4 landscape');

INSERT INTO main.role_functionality (role_id, functionality_id)
SELECT r.id, f.id FROM main.role r, main.functionality f WHERE f.name = 'print_template';

-- Second theme with the same group, for the theme selection and custom theme tests
WITH item AS (
    INSERT INTO main.treeitem (type, name) VALUES ('theme', 'demo_bis') RETURNING id
), grp AS (
    INSERT INTO main.treegroup (id) SELECT id FROM item RETURNING id
)
INSERT INTO main.theme (id, ordering, public) SELECT id, 2, true FROM grp;

INSERT INTO main.layergroup_treeitem (treegroup_id, treeitem_id, ordering)
SELECT g.id, i.id, 0 FROM main.treeitem g, main.treeitem i
WHERE g.type = 'theme' AND g.name = 'demo_bis' AND i.type = 'group' AND i.name = 'demo_group';

INSERT INTO main.interface_theme (interface_id, theme_id)
SELECT f.id, t.id FROM main.interface f, main.treeitem t
WHERE f.name IN ('desktop', 'mobile') AND t.type = 'theme' AND t.name = 'demo_bis';

-- Search entries to add a theme or a group
INSERT INTO main.tsearch (label, layer_name, public, ts, actions)
VALUES
    ('Theme demo_bis', 'themes', true, to_tsvector('english', 'Theme demo_bis'),
        '[{"action": "add_theme", "data": "demo_bis"}]'),
    ('Group demo_group', 'groups', true, to_tsvector('english', 'Group demo_group'),
        '[{"action": "add_group", "data": "demo_group"}]');

-- GeoMapFish doesn't open a session with the login form while the initial password of admin is not changed
UPDATE main_static."user" SET is_password_changed = TRUE WHERE username = 'admin';
