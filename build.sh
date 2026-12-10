#!/usr/bin/env bash
# Build dist/callsheet-<version>.xpi from src/ and add it to updates.json.
# Release: bump "version" in src/manifest.json, run ./build.sh, commit and push to main.
# Thunderbird checks updates.json daily (or on Add-ons > gear > Check for Updates) and installs it.
set -euo pipefail
cd "$(dirname "$0")"
VER=$(python3 -c "import json;print(json.load(open('src/manifest.json'))['version'])")
OUT="dist/callsheet-$VER.xpi"
mkdir -p dist
rm -f "$OUT"
(cd src && zip -qr -X "../$OUT" . -x '.*' -x 'data/*')
HASH=$(sha256sum "$OUT" | cut -d' ' -f1)
python3 - "$VER" "$HASH" <<'EOF'
import json, sys, os
ver, h = sys.argv[1], sys.argv[2]
path = 'updates.json'
d = json.load(open(path)) if os.path.exists(path) else {"addons": {"callsheet@benjiwallis.xyz": {"updates": []}}}
ups = [u for u in d["addons"]["callsheet@benjiwallis.xyz"]["updates"] if u["version"] != ver]
ups.append({"version": ver,
            "update_link": f"https://raw.githubusercontent.com/bdubtga/dashboard.benjiwallis.xyz/main/dist/callsheet-{ver}.xpi",
            "update_hash": f"sha256:{h}",
            "applications": {"gecko": {"strict_min_version": "128.0"}}})
ups.sort(key=lambda u: [int(x) for x in u["version"].split(".")])
d["addons"]["callsheet@benjiwallis.xyz"]["updates"] = ups[-5:]
json.dump(d, open(path, "w"), indent=2)
open(path, "a").write("\n")
EOF
echo "Built $OUT ($HASH)"
