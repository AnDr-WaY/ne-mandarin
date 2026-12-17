#!/bin/zsh
# E4-probe: постобработка «пиксельного рендера».
#   1) маппинг кадра 240×135 на фиксированную палитру PAL (ffmpeg paletteuse; dither=none | bayer)
#   2) апскейл ×4 ближайшими пикселями → 960×540
#   3) GIF (palettegen/paletteuse, dither=none)
# usage: post.sh <tag> <palette-name> <none|bayer> [bayer_scale] [fps]
set -eo pipefail
setopt nonomatch
TAG=$1; PAL=$2; DITHER=${3:-none}; BSCALE=${4:-3}; FPS=${5:-12}
E4="$(cd "$(dirname "$0")" && pwd)"
D="$E4/$TAG"
mkdir -p "$D/q" "$D/up"
if [[ "$DITHER" == "bayer" ]]; then DT="dither=bayer:bayer_scale=$BSCALE"; else DT="dither=none"; fi
ffmpeg -y -loglevel error -framerate $FPS -i "$D/raw/frame_%04d.png" -i "$E4/palette_$PAL.png" -lavfi "[0:v][1:v]paletteuse=$DT,format=rgb24" "$D/q/%04d.png"
ffmpeg -y -loglevel error -framerate $FPS -i "$D/q/%04d.png" -vf "scale=960:540:flags=neighbor" "$D/up/%04d.png"
ffmpeg -y -loglevel error -framerate $FPS -i "$D/up/%04d.png" -filter_complex "[0:v]split[a][b];[a]palettegen=max_colors=64:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" "$D/E4_$TAG.gif"
# статичные кадры (E4_<tag>_*.png рядом) — через ту же палитру
for f in "$E4"/E4_"$TAG"_*.png; do
  [[ -e "$f" ]] || continue
  b="$(basename "$f" .png)"
  [[ "$b" == *_loop49 || "$b" == *_x4 ]] && continue
  ffmpeg -y -loglevel error -i "$f" -i "$E4/palette_$PAL.png" -lavfi "[0:v][1:v]paletteuse=$DT,format=rgb24,scale=960:540:flags=neighbor" "$E4/${b}_x4.png"
done
ls -la "$D/E4_$TAG.gif"
