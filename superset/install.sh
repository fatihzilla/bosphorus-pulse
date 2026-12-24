#!/usr/bin/env bash
# Adds the chart plugin to Apache Superset 4.1, following the steps in the assignment.
# Usage: bash superset/install.sh [folder]     (default folder: ../superset-4.1)
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
target="${1:-$here/../../superset-4.1}"
name=superset-plugin-chart-hello-world

if [ ! -d "$target" ]; then
  git clone --depth 1 -b 4.1 https://github.com/apache/superset.git "$target"
fi
cd "$target"

# docker-compose.yml: ":rw" on the shared volumes, plus /root as a volume.
if ! grep -q './root:/root:rw' docker-compose.yml; then
  sed -i.bak -E '/^x-superset-volumes:/,/^[^ ]*$/ s#^(  - [^ ]+:/app/[^ :]+)$#\1:rw#' docker-compose.yml
  sed -i.bak -E 's#^(  - \./tests:/app/tests:rw)$#\1\n  - ./root:/root:rw#' docker-compose.yml
  rm -f docker-compose.yml.bak
  mkdir -p root
fi

cp -R "$here/$name" superset-frontend/packages/

# package.json and MainPreset.js: register the plugin once.
python3 - "$name" <<'PY'
import sys
from pathlib import Path

name = sys.argv[1]


def insert_before(path, anchor, line):
    text = Path(path).read_text(encoding='utf-8')
    if line in text:
        return
    if anchor not in text:
        sys.exit(f'{path} is not the 4.1 version: "{anchor.strip()}" was not found')
    Path(path).write_text(text.replace(anchor, line + anchor, 1), encoding='utf-8')


package = Path('superset-frontend/package.json')
start = '  "dependencies": {\n'
entry = f'    "{name}": "file:./packages/{name}",\n'
text = package.read_text(encoding='utf-8')
if entry not in text:
    package.write_text(text.replace(start, start + entry, 1), encoding='utf-8')

preset = 'superset-frontend/src/visualizations/presets/MainPreset.js'
insert_before(preset, 'import { HandlebarsChartPlugin }', f"import {{ SupersetPluginChartHelloWorld }} from '{name}';\n")
insert_before(
    preset,
    '        new HandlebarsChartPlugin()',
    "        new SupersetPluginChartHelloWorld().configure({ key: 'ext-hello-world' }),\n",
)
PY

echo "Ready. Next:"
echo "  cd \"$target\" && docker compose up"
echo "The first start takes about 30 minutes. Then open http://localhost:8088 (admin / admin)."
echo "Upload $here/data/stations.csv and create a chart of type \"Muhammet Fatih Engin\"."
