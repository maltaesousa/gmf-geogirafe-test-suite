"""
Add the translations of the demo data (setup/locale/<lang>.po) to the client po files of the project.

Usage: configure_locale.py <geoportal folder of the project>
"""

import sys
from pathlib import Path

for source in sorted((Path(__file__).parent / "locale").glob("*.po")):
    targets = list(Path(sys.argv[1]).glob(f"*_geoportal/locale/{source.stem}/LC_MESSAGES/*-client.po"))
    if len(targets) != 1:
        sys.exit(f"One client po file expected for '{source.stem}', found: {targets}")
    content = targets[0].read_bytes().decode("utf-8").rstrip()
    # Without the header
    for entry in source.read_text(encoding="utf-8").strip().split("\n\n")[1:]:
        if entry.splitlines()[0] not in content:
            content += f"\n\n{entry}"
    targets[0].write_bytes(f"{content}\n".encode("utf-8"))
