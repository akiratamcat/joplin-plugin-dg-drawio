#!/usr/bin/env bash
# Imports a pinned draw.io webapp into plugin/drawio/ for the V-01 spike.
#
# This is the one-time "import" step. The plugin itself never downloads
# anything at run time. The imported files are not committed (see
# ../.gitignore); run this script again to recreate them.
#
# Steps:
#   1. Download draw.war of the pinned release (GitHub, via gh).
#   2. Check its SHA-256.
#   3. Unzip it into plugin/drawio/ without the Java server parts.
#   4. Add a strict Content-Security-Policy to plugin/drawio/index.html, so
#      that the editor cannot reach any external server.
#   5. Load plugin/drawio-netlog/netlog.js (V-02 network logger) first in
#      plugin/drawio/index.html.
set -euo pipefail

VERSION="v32.8.0"
SHA256="73b4aae131c22a48b4abb2dac4888740275d36eb238d349b5b496d87379e928a"

HERE="$(cd "$(dirname "$0")/.." && pwd)"
DL="$HERE/vendor-download"
OUT="$HERE/plugin/drawio"
WAR="$DL/draw-$VERSION.war"

mkdir -p "$DL"
if [ ! -f "$WAR" ]; then
	gh release download "$VERSION" -R jgraph/drawio -p draw.war -O "$WAR"
fi

actual="$(sha256sum "$WAR" | cut -d' ' -f1)"
if [ "$actual" != "$SHA256" ]; then
	echo "SHA-256 mismatch: $actual" >&2
	exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"
unzip -q "$WAR" -d "$OUT" -x 'WEB-INF/*' 'META-INF/*'

# Strict CSP: only files of the plugin itself ('self'), data: and blob:.
# No external host is listed, so fetch/XHR, scripts, styles, fonts and images
# from outside are all blocked. No 'unsafe-eval' (drawio-desktop does not use
# it either).
CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; media-src 'self' data: blob:; frame-src 'self' data: blob:; child-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"

node -e '
const fs = require("fs");
const [file, csp] = process.argv.slice(1);
let html = fs.readFileSync(file, "utf8");
const marker = "<meta charset=\"utf-8\">";
if (!html.includes(marker)) throw new Error("charset meta not found");
html = html.replace(marker, marker
	+ "\n    <meta http-equiv=\"Content-Security-Policy\" content=\"" + csp + "\">"
	// V-02: network logger, loaded before any draw.io script.
	+ "\n    <script src=\"../drawio-netlog/netlog.js\"></script>");
fs.writeFileSync(file, html);
' "$OUT/index.html" "$CSP"

echo "Imported draw.io $VERSION into $OUT"
du -sh "$OUT"
