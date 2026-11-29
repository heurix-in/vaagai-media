#!/usr/bin/env bash
# Downloads the self-hosted OFL fonts from npm (Fontsource) into public/fonts.
# The fonts are binary, so they are fetched at build time instead of being committed.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=public/fonts; mkdir -p "$OUT"
if [ -f "$OUT/inter-variable-latin.woff2" ] && [ -f "$OUT/noto-serif-tamil-tamil-700-normal.woff2" ] && [ -f "$OUT/caveat-latin-700-normal.woff2" ]; then echo "fonts present"; exit 0; fi
TMP=$(mktemp -d); (cd "$TMP" && npm init -y >/dev/null && npm i --no-audit --no-fund @fontsource-variable/inter @fontsource-variable/playfair-display @fontsource/mukta-malar @fontsource/noto-serif-tamil @fontsource/bricolage-grotesque @fontsource/caveat >/dev/null)
N="$TMP/node_modules"
cp "$N/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2" "$OUT/inter-variable-latin.woff2"
cp "$N/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2" "$OUT/inter-variable-latin-ext.woff2"
cp "$N/@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2" "$N/@fontsource-variable/playfair-display/files/playfair-display-latin-wght-italic.woff2" "$N/@fontsource-variable/playfair-display/files/playfair-display-latin-ext-wght-normal.woff2" "$OUT/"
cp "$N/@fontsource/mukta-malar/files/mukta-malar-tamil-"{400,600,700}"-normal.woff2" "$OUT/"
cp "$N/@fontsource/noto-serif-tamil/files/noto-serif-tamil-tamil-"{600,700}"-normal.woff2" "$OUT/"
# Display + handwriting accents for the Vaagai Awards look (optional: the site falls back to Inter/cursive)
cp "$N/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-"{700,800}"-normal.woff2" "$OUT/" || echo "bricolage not found, using fallback"
cp "$N/@fontsource/caveat/files/caveat-latin-700-normal.woff2" "$OUT/" || echo "caveat not found, using fallback"
rm -rf "$TMP"; ls "$OUT"
