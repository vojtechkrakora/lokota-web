#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd "$(dirname "$0")/.." && pwd)"
python_env="$project_dir/.cache/zizkova-python"
cd "$project_dir"
if [ ! -x "$python_env/bin/python" ]; then
  python3 -m venv "$python_env"
fi
if ! cmp -s scripts/zizkova-requirements.txt "$python_env/.requirements"; then
  "$python_env/bin/python" -m pip install --quiet -r scripts/zizkova-requirements.txt
  cp scripts/zizkova-requirements.txt "$python_env/.requirements"
fi
exec "$python_env/bin/python" scripts/update-zizkova.py "$@"
