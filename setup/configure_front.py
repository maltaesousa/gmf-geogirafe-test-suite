"""
Configure the GeoGirafe frontend (front/public/config.json.tmpl) for the demo data in EPSG:2056,
with the GeoMapFish login, print, share, search and contact (feedback service), the swisstopo 3D map,
the LiDAR profiles (pytree), the translations of the project, and the no_redirect permalink parameter
(front/src/main.ts).

Usage: configure_front.py <config.json.tmpl> <host name of the application>
"""

import json
import sys
from pathlib import Path

path = sys.argv[1]
host_name = sys.argv[2]
backend_url = "${VISIBLE_WEB_PROTOCOL}://${VISIBLE_WEB_HOST}${VISIBLE_ENTRY_POINT}"

with open(path, encoding="utf-8") as config_file:
    config = json.load(config_file)

config["gmfauth"] = {"url": backend_url, "audience": [host_name], "loginMode": "form"}
config["print"] = {"url": f"{backend_url}printproxy/", "defaultLayout": "1 A4 portrait"}
config["share"] = {
    "service": "gmf",
    "createUrl": f"{backend_url}short/create",
    "iframeBaseUrl": f"{backend_url}iframe_api",
}
config["contact"] = {
    "url": f"{backend_url}feedback",
    "reasons": ["Give feedback", "Ask a question", "Report an error"],
    "email": "geoportal@example.com",
}
config["search"] = {
    "providers": [
        {
            "type": "geomapfish",
            "url": f"{backend_url}search?limit=50&partitionlimit=10&interface=desktop&query=###SEARCHTERM###&lang=en",
        }
    ]
}

config["lidar"] = {"url": f"{backend_url}pytree"}

# The last file wins: the texts of GeoGirafe are kept, the project ones add the names of the layertree
for lang in ("en", "fr", "de"):
    project_file = f"{backend_url}static/dummy/{lang}.json"
    files = config["languages"]["translations"][lang]
    if project_file not in files:
        files.insert(0, project_file)

config["themes"]["defaultTheme"] = "demo"
config["basemaps"]["SwissTopoVectorTiles"] = True
config["basemaps"]["opacityBasemaps"] = ["demo_swissimage"]
config["projections"] = {"EPSG:2056": "MN95", "EPSG:3857": "WebMercator", "EPSG:4326": "WGS84"}
config["crs"] = [
    {
        "code": "EPSG:2056",
        "definition": "+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 "
        "+y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs +type=crs",
    }
]
config["map"].update(
    {
        "srid": "EPSG:2056",
        "startPosition": "2558000,1211000",
        "startZoom": "4",
        "maxExtent": "2420000,1030000,2900000,1360000",
        "scales": [1000000, 400000, 200000, 80000, 40000, 20000, 10000, 8000, 6000, 4000, 2000, 1000, 500, 250, 100, 50],
    }
)
config["map3d"] = {
    "terrainUrl": "https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/",
    "terrainImagery": {
        "url": "https://wmts20.geo.admin.ch/1.0.0/ch.swisstopo.swissimage-product/default/current/4326/{z}/{x}/{y}.jpeg",
        "minLoD": 8,
        "maxLoD": 17,
        "coverageArea": [5.013926957923385, 45.35600133779394, 11.477436312994008, 48.27502358353741],
    },
    "tilesetsUrls": ["https://vectortiles100.geo.admin.ch/3d-tiles/ch.swisstopo.swisstlm3d.3d/20201020/tileset.json"],
    "maximumZoomDistance": 25000,
}

with open(path, "w", encoding="utf-8", newline="\n") as config_file:
    json.dump(config, config_file, indent=2, ensure_ascii=False)
    config_file.write("\n")

# The main.ts of the project template ignores no_redirect, contrary to the one of GeoGirafe
main_path = Path(path).parent.parent / "src" / "main.ts"
main = main_path.read_bytes().decode("utf-8")
if "no_redirect" not in main:
    condition = "if (navigator.userAgent.includes('iPhone') || navigator.userAgent.includes('Android')) {"
    if condition not in main:
        sys.exit(f"The mobile redirection was not found in {main_path}")
    main = main.replace(
        condition,
        "if (\n    !new URLSearchParams(window.location.search).has('no_redirect') &&\n"
        "    (navigator.userAgent.includes('iPhone') || navigator.userAgent.includes('Android'))\n) {",
    )
    main_path.write_bytes(main.encode("utf-8"))
