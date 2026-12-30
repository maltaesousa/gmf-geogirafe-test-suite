"""
Add the template '5 A0 portrait' to the print of the project: its A3 portrait template, enlarged.

Usage: configure_print.py <print-apps folder of the project>
"""

import math
import re
import sys
from pathlib import Path

NAME = "5 A0 portrait"
# A0 is 8 times as large as A3
FACTOR = math.sqrt(8)

apps = list(Path(sys.argv[1]).glob("*/config.yaml.tmpl"))
if len(apps) != 1:
    sys.exit(f"One print application expected, found: {apps}")
config_path = apps[0]
config = config_path.read_bytes().decode("utf-8")


def enlarge(match: re.Match[str]) -> str:
    """Rounded down, to stay inside the page."""
    return f'{match[1]}="{math.floor(float(match[2]) * FACTOR)}"'


report = (config_path.parent / "A3_Portrait.jrxml").read_bytes().decode("utf-8")
report = re.sub(
    r'\b(x|y|width|height|columnWidth|leftMargin|rightMargin|topMargin|bottomMargin|fontSize)="([\d.]+)"', enlarge, report
)
report = re.sub(r'pageWidth="\d+" pageHeight="\d+"', 'pageWidth="2384" pageHeight="3370"', report)
report = report.replace("A3_portrait", "A0_portrait")
(config_path.parent / "A0_Portrait.jrxml").write_bytes(report.encode("utf-8"))

if NAME not in config:
    # The resolution is limited, for the memory of the print server
    config = f"""{config.rstrip()}

  {NAME}: !template
    reportTemplate: A0_Portrait.jrxml
    attributes:
      title: *title
      username: *username
      comments: *comments
      debug: *debug
      legend: *legend
      map: !map
        <<: *map
        maxDpi: 127
        dpiSuggestions: [127]
        width: 2262
        height: 1909
      northArrow: *northArrow
      scalebar: *scalebar
      timezone: *timezone
      datasource: *datasource
    processors: *processors
"""
    config_path.write_bytes(config.encode("utf-8"))
