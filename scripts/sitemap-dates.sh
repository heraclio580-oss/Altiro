#!/bin/sh
# The sitemap's lastmod for each page: the date its file last changed in git (not the build date), so search
# engines re-read the pages that really changed. Run from the repo root, with the full history checked out.
# "/" is www/index.html; any other address is its file under www/.
set -e
f=www/sitemap.xml
for loc in $(grep -o '<loc>[^<]*</loc>' "$f" | sed 's/<[^>]*>//g'); do
  path=${loc#https://getaltiro.app/}
  [ -z "$path" ] && path=index.html
  d=$(git log -1 --format=%cs -- "www/$path")
  [ -n "$d" ] || continue
  esc=$(printf '%s' "$loc" | sed 's/[.\/]/\\&/g')
  sed -i "s/\(<loc>$esc<\/loc><lastmod>\)[^<]*/\1$d/" "$f"
done
grep -o '<loc>[^<]*</loc><lastmod>[^<]*' "$f" | sed 's/<loc>//; s/<\/loc><lastmod>/ /'
