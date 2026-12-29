"""
Configure the global_headers of geoportal/vars.yaml. Headers needed by GeoGirafe:
- Service-Worker-Allowed, the service worker (used by the authentication) is served from
  /static-frontend/ but controls the whole application;
- CORS on /static-frontend/, to use the API from another domain;
- no X-Frame-Options (GeoMapFish default: SAMEORIGIN) on /iframe_api, to embed the map in another domain;
- Content-Security-Policy for the COG layer of the demo data (its host, and the workers decoding it), and for
  the hosts of Mapillary and Google Street View.

Usage: configure_headers.py <geoportal/vars.yaml>
"""

import sys

RULES = [
    """\
    - pattern: '^/static-frontend/service-worker\\.js$'
      headers:
        Service-Worker-Allowed: /
""",
    """\
    - pattern: '^/static-frontend/'
      headers:
        Access-Control-Allow-Origin: '*'
""",
    # null removes the header
    """\
    - pattern: '^/iframe_api(/theme/.*)?$'
      headers:
        X-Frame-Options: null
""",
]

CSP_DEFAULT = "Content-Security-Policy: \"default-src 'self'"
CSP_COG = """Content-Security-Policy: "worker-src 'self' blob:;
          default-src 'self'
            https://sitn.ne.ch"""
# Directive of the project: sources to add
CSP_STREETVIEW = {
    "script-src-elem 'self'": "https://unpkg.com https://maps.googleapis.com",
    "style-src-elem 'self'": "https://unpkg.com",
    "img-src 'self'": "blob:",
    # Also for the requests: search and photos of Mapillary
    "default-src 'self'\n            https://sitn.ne.ch": "https://graph.mapillary.com https://*.fbcdn.net",
}

path = sys.argv[1]
with open(path, encoding="utf-8") as vars_file:
    content = vars_file.read()

configured = content
missing = "".join(rule for rule in RULES if rule.splitlines()[0] not in configured)
if missing:
    if "\n  global_headers:\n" not in configured:
        raise SystemExit(f"No global_headers in {path}")
    configured = configured.replace("\n  global_headers:\n", "\n  global_headers:\n" + missing, 1)
if CSP_COG not in configured:
    if CSP_DEFAULT not in configured:
        raise SystemExit(f"No {CSP_DEFAULT} in {path}")
    configured = configured.replace(CSP_DEFAULT, CSP_COG, 1)
for directive, sources in CSP_STREETVIEW.items():
    if f"{directive} {sources}" not in configured:
        if directive not in configured:
            raise SystemExit(f"No {directive} in {path}")
        configured = configured.replace(directive, f"{directive} {sources}", 1)
if configured != content:
    with open(path, "w", encoding="utf-8", newline="\n") as vars_file:
        vars_file.write(configured)
