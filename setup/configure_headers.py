"""
Add HTTP headers needed by GeoGirafe to the global_headers of geoportal/vars.yaml:
- Service-Worker-Allowed, the service worker (used by the authentication) is served from
  /static-frontend/ but controls the whole application;
- CORS on /static-frontend/, to use the API from another domain.

Usage: configure_headers.py <geoportal/vars.yaml>
"""

import sys

HEADERS = """\
    - pattern: '^/static-frontend/service-worker\\.js$'
      headers:
        Service-Worker-Allowed: /
    - pattern: '^/static-frontend/'
      headers:
        Access-Control-Allow-Origin: '*'
"""

path = sys.argv[1]
with open(path, encoding="utf-8") as vars_file:
    content = vars_file.read()

if "Service-Worker-Allowed" not in content:
    if "\n  global_headers:\n" not in content:
        raise SystemExit(f"No global_headers in {path}")
    content = content.replace("\n  global_headers:\n", "\n  global_headers:\n" + HEADERS, 1)
    with open(path, "w", encoding="utf-8", newline="\n") as vars_file:
        vars_file.write(content)
