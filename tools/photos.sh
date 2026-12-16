#!/bin/bash
# Make the web copies of a new photo. Needs cwebp (on a Mac: brew install webp).
#
#   tools/photos.sh ~/Desktop/New-Home.jpg 2027/01
#
# writes, inside assets/photos/2027/01/:
#   New-Home-640.webp  New-Home-1080.webp  New-Home-1920.webp
# Then add "2027/01/New-Home.jpg" to the right list in assets/js/portfolio.js.
# A photo narrower than 1920 pixels also needs an entry in WIDEST there.
set -euo pipefail

src="$1"
folder="$2"
cd "$(dirname "$0")/.."
name="$(basename "${src%.*}")"
out="assets/photos/$folder"
mkdir -p "$out"

width=$(sips -g pixelWidth "$src" | awk '/pixelWidth/ {print $2}')
for w in 640 1080 1920; do
  [ "$w" -gt "$width" ] && w=$width
  cwebp -quiet -q 75 -m 6 -metadata icc -resize "$w" 0 "$src" -o "$out/$name-$w.webp"
done
ls -l "$out/$name"-*
