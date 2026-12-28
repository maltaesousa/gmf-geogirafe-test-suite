"""
Add the services of the test suite to the HAProxy configuration template of the project:
- /pg_admin and /pg_admin/... are sent to the pgadmin service;
- /pytree/... is sent to the pytree service, without the prefix.

The template is the one of the geomapfish-config image (/etc/haproxy/haproxy.cfg.tmpl), it's overridden
by the project with haproxy/haproxy.cfg.tmpl. The backends are added before the frontend because the
Dockerfile appends a line (X-Forwarded-Proto) at the end of the file for the development configuration.

Usage: configure_haproxy.py <haproxy/haproxy.cfg.tmpl>
"""

import sys

BACKEND = """\
backend pg_admin
    server linked pgadmin:80 resolvers dns


backend pytree
    http-request replace-path /pytree/(.*) /\\1
    server linked pytree:5000 resolvers dns


"""

ROUTE = """\

    # pgAdmin of the test suite
    acl is_pg_admin var(req.path) -m str /pg_admin
    acl is_pg_admin var(req.path) -m beg /pg_admin/
    use_backend pg_admin if is_pg_admin

    # LiDAR profiles
    acl is_pytree var(req.path) -m beg /pytree/
    use_backend pytree if is_pytree
"""

FRONTEND = "frontend plain\n"
DEFAULT_BACKEND = "\n    # Redirect all to geoportal by default\n"

path = sys.argv[1]
with open(path, encoding="utf-8") as template_file:
    content = template_file.read().replace("\r\n", "\n")

if "backend pg_admin" not in content:
    if FRONTEND not in content or DEFAULT_BACKEND not in content:
        raise SystemExit(f"Unexpected HAProxy configuration template: {path}")
    content = content.replace(FRONTEND, BACKEND + FRONTEND, 1)
    content = content.replace(DEFAULT_BACKEND, ROUTE + DEFAULT_BACKEND, 1)
    with open(path, "w", encoding="utf-8", newline="\n") as template_file:
        template_file.write(content)
