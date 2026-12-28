"""
Download the point cloud of pytree (COPC tile of the SITN, 280 MB) and convert it to the Potree format (1.1 GB).
The result is kept in the output directory, an already converted tile is not processed again.

Usage: prepare_pointcloud.py <output directory>
"""

import hashlib
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

TILE_URL = "https://sitn.ne.ch/geodata/pointclouds/Aeriallidar/Lidar2025/02_Pointcloud/2561000_1212500.copc.laz"
CONVERTER = "PotreeConverter_2.1.2_x64_linux"  # Last version with a Linux binary
CONVERTER_URL = f"https://github.com/potree/PotreeConverter/releases/download/2.1.2/{CONVERTER}.zip"
CONVERTER_SHA256 = "f4040fc9fb30a42a60a7c86b6ee86706e8ad05100e1ae117b8fa13c717855c97"

# The converter needs the glibc of Ubuntu 24.04. It's much faster outside of the mounted volume.
CONVERT_COMMAND = """
set -e
(apt-get update && apt-get install --assume-yes --no-install-recommends libtbb12) > /tmp/apt.log 2>&1 ||
    { cat /tmp/apt.log; exit 1; }
cp /work/converter/PotreeConverter /work/converter/liblaszip.so /tmp
chmod +x /tmp/PotreeConverter
LD_LIBRARY_PATH=/tmp /tmp/PotreeConverter /work/tile.copc.laz -o /tmp/out
cp -r /tmp/out /work/out
chown -R "$OWNER" /work/out
"""


def progress(label: str, ratio: float) -> None:
    percent = int(min(ratio, 1) * 100)
    if progress.last == (label, percent):
        return
    progress.last = (label, percent)
    if sys.stdout.isatty():
        done = percent * 30 // 100
        print(f"\r{label} [{'#' * done}{'-' * (30 - done)}] {percent:3d}%", end="\n" if percent == 100 else "", flush=True)
    elif percent % 25 == 0:
        print(f"{label} {percent}%", flush=True)


progress.last = None


def download(url: str, path: Path, label: str) -> None:
    with urllib.request.urlopen(url, timeout=60) as response, path.open("wb") as file:
        size = int(response.headers["Content-Length"])
        done = 0
        while chunk := response.read(1 << 20):
            file.write(chunk)
            done += len(chunk)
            progress(label, done / size)
    if done != size:
        sys.exit(f"Incomplete download of {url} ({done} / {size} bytes)")


def convert(work: Path) -> None:
    owner = f"{os.getuid()}:{os.getgid()}" if hasattr(os, "getuid") else "0:0"
    # The converter uses 1 GB per core, without limit it can take all the memory of Docker
    command = ["docker", "run", "--rm", "--cpuset-cpus=0-1", "--memory=5g", "--memory-swap=5g", f"--env=OWNER={owner}"]
    command += [f"--volume={work}:/work", "ubuntu:24.04", "bash", "-c", CONVERT_COMMAND]
    log = []
    with subprocess.Popen(
        command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace"
    ) as process:
        for line in process.stdout:
            if match := re.match(r"\[(\d+)%", line):
                progress("Converting the point cloud", int(match[1]) / 100)
            else:
                log.append(line)
    if process.returncode != 0 or not (work / "out" / "metadata.json").is_file():
        sys.exit(f"{''.join(log[-30:])}\nThe conversion of the point cloud failed (exit code {process.returncode})")
    progress("Converting the point cloud", 1)


output = Path(sys.argv[1]).resolve()
if (output / "metadata.json").is_file():
    print(f"Point cloud already converted in {output}")
    sys.exit()

work_dir = output.with_name(f"{output.name}.tmp")
shutil.rmtree(work_dir, ignore_errors=True)
work_dir.mkdir(parents=True)

download(CONVERTER_URL, work_dir / "converter.zip", "Downloading PotreeConverter")
if hashlib.sha256((work_dir / "converter.zip").read_bytes()).hexdigest() != CONVERTER_SHA256:
    sys.exit(f"Unexpected checksum of {CONVERTER_URL}")
with zipfile.ZipFile(work_dir / "converter.zip") as archive:
    archive.extractall(work_dir)
(work_dir / CONVERTER).rename(work_dir / "converter")

download(TILE_URL, work_dir / "tile.copc.laz", "Downloading the point cloud")
convert(work_dir)

# Docker creates an empty directory when pytree is started without point cloud
if output.is_dir():
    output.rmdir()
(work_dir / "out").rename(output)
shutil.rmtree(work_dir)
