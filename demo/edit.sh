#!/bin/sh
# Edit a raw take into the launch assets:
#   assets/evil-twin.mp4   H.264 yuv420p 30 fps, faststart
#   assets/evil-twin.gif   README embed (<= 14 MB)
#   assets/poster.png      1280x640 poster / social preview
#
#   demo/edit.sh --in takes/take-01.mov --out assets/evil-twin.mp4
#   demo/edit.sh --in takes/take-01.mov --start 2.5 --end 68 --srt demo/captions.srt
#   demo/edit.sh --in takes/take-01.mov --endcard "⭐ github.com/abouchard11/evil-twin" --endcard-seconds 5
#
# --start/--end trim the take (seconds). --speed retimes the clip (e.g. 1.5).
# --srt burns styled captions (libass). --endcard appends a dark card with text.
# --logo LOGO.png puts the Evil Twin mark above the end card text.
# --ffmpeg PATH picks an ffmpeg binary (captions/endcard need libass/libfreetype).
set -eu

IN=""
OUT="assets/evil-twin.mp4"
GIF="assets/evil-twin.gif"
POSTER="assets/poster.png"
SRT=""
ENDCARD=""
ENDCARD_SECONDS=5
LOGO=""
START=""
END=""
SPEED=1
GIF_WIDTH=1000
GIF_FPS=12
MAKE_GIF=1
MAKE_POSTER=1
FONT="Helvetica Neue"
FFMPEG="${FFMPEG:-ffmpeg}"

while [ $# -gt 0 ]; do
  case "$1" in
    --in) IN="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --gif) GIF="$2"; shift 2 ;;
    --poster) POSTER="$2"; shift 2 ;;
    --srt) SRT="$2"; shift 2 ;;
    --endcard) ENDCARD="$2"; shift 2 ;;
    --endcard-seconds) ENDCARD_SECONDS="$2"; shift 2 ;;
    --logo) LOGO="$2"; shift 2 ;;
    --start) START="$2"; shift 2 ;;
    --end) END="$2"; shift 2 ;;
    --speed) SPEED="$2"; shift 2 ;;
    --gif-width) GIF_WIDTH="$2"; shift 2 ;;
    --gif-fps) GIF_FPS="$2"; shift 2 ;;
    --no-gif) MAKE_GIF=0; shift ;;
    --no-poster) MAKE_POSTER=0; shift ;;
    --ffmpeg) FFMPEG="$2"; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

[ -n "$IN" ] || { echo "--in is required" >&2; exit 2; }
command -v "$FFMPEG" >/dev/null 2>&1 || { echo "$FFMPEG is missing (brew install ffmpeg)" >&2; exit 1; }
have_filter() { "$FFMPEG" -hide_banner -filters 2>/dev/null | grep -q " $1 "; }
if [ -n "$SRT" ] && ! have_filter subtitles; then
  echo "error: $FFMPEG has no 'subtitles' filter (libass). Use a full ffmpeg build (--ffmpeg PATH)." >&2; exit 1
fi
if [ -n "$ENDCARD" ] && ! have_filter drawtext; then
  echo "error: $FFMPEG has no 'drawtext' filter (libfreetype). Use a full ffmpeg build (--ffmpeg PATH)." >&2; exit 1
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/evil-twin-edit.XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------- 1. trim + retime
# Build the ffmpeg call as positional arguments so paths with spaces survive.
set -- -hide_banner -loglevel warning -y -i "$IN"
if [ -n "$START" ]; then set -- "$@" -ss "$START"; fi
if [ -n "$END" ]; then set -- "$@" -to "$END"; fi
[ "$SPEED" != 1 ] && FILTER="setpts=PTS/$SPEED" || FILTER="null"

"$FFMPEG" "$@" -an -vf "$FILTER,fps=30,format=yuv420p" -c:v libx264 -preset fast -crf 16 "$TMP/clip.mp4"

# ---------------------------------------------------------------- 2. captions
if [ -n "$SRT" ]; then
  "$FFMPEG" -hide_banner -loglevel warning -y -i "$TMP/clip.mp4" \
    -vf "subtitles=$SRT:force_style='FontName=$FONT,FontSize=20,Bold=1,PrimaryColour=&HFFFFFF,OutlineColour=&HAA000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=36'" \
    -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p "$TMP/subbed.mp4"
else
  cp "$TMP/clip.mp4" "$TMP/subbed.mp4"
fi

# ---------------------------------------------------------------- 3. end card
if [ -n "$ENDCARD" ]; then
  ESC=$(printf '%s' "$ENDCARD" | sed "s/:/\\\\:/g; s/'/\\\\'/g")
  TEXT="drawtext=font='$FONT':text='$ESC':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2-30,\
drawtext=font='$FONT':text='Hermes · Freefall · cua-driver · MIT':fontcolor=0x9FB0C8:fontsize=32:x=(w-text_w)/2:y=(h-text_h)/2+70:enable='gte(t,0.6)'"
  if [ -n "$LOGO" ]; then
    "$FFMPEG" -hide_banner -loglevel warning -y \
      -f lavfi -i "color=c=0x0B1220:s=1920x1080:r=30:d=$ENDCARD_SECONDS" \
      -loop 1 -framerate 30 -t "$ENDCARD_SECONDS" -i "$LOGO" \
      -filter_complex "[1:v]scale=170:-1[lg];[0:v][lg]overlay=x=(W-w)/2:y=250:shortest=1[bg];[bg]$TEXT" \
      -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p "$TMP/endcard.mp4"
  else
    "$FFMPEG" -hide_banner -loglevel warning -y \
      -f lavfi -i "color=c=0x0B1220:s=1920x1080:r=30:d=$ENDCARD_SECONDS" \
      -vf "$TEXT" \
      -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p "$TMP/endcard.mp4"
  fi
  printf "file '%s'\nfile '%s'\n" "$TMP/subbed.mp4" "$TMP/endcard.mp4" > "$TMP/list.txt"
  "$FFMPEG" -hide_banner -loglevel warning -y -f concat -safe 0 -i "$TMP/list.txt" \
    -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -an "$TMP/final.mp4"
else
  cp "$TMP/subbed.mp4" "$TMP/final.mp4"
fi

# ---------------------------------------------------------------- 4. export
mkdir -p "$(dirname "$OUT")"
"$FFMPEG" -hide_banner -loglevel warning -y -i "$TMP/final.mp4" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart -an "$OUT"
echo "wrote $OUT"

if [ "$MAKE_GIF" = 1 ]; then
  mkdir -p "$(dirname "$GIF")"
  GIF_LIMIT_BYTES=$((14 * 1024 * 1024))
  # Palette pass gives clean text and a smaller file than a naive gif.
  # Retry smaller (width down 20%, fps down 2) until it fits the README budget.
  W="$GIF_WIDTH"
  F="$GIF_FPS"
  tries=0
  while :; do
    "$FFMPEG" -hide_banner -loglevel warning -y -i "$TMP/final.mp4" \
      -vf "fps=$F,scale=$W:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
      "$GIF"
    SIZE=$(wc -c < "$GIF" | tr -d ' ')
    if [ "$SIZE" -le "$GIF_LIMIT_BYTES" ] || [ "$tries" -ge 3 ]; then
      break
    fi
    tries=$((tries + 1))
    W=$((W * 4 / 5))
    if [ "$F" -gt 10 ]; then F=$((F - 2)); elif [ "$F" -gt 4 ]; then F=$((F - 1)); fi
    echo "GIF is $((SIZE / 1048576)) MB (> 14 MB); retrying at ${W}px ${F} fps" >&2
  done
  if [ "$SIZE" -gt "$GIF_LIMIT_BYTES" ]; then
    echo "warning: $GIF is $((SIZE / 1048576)) MB, over the 14 MB README budget — lower --gif-width/--gif-fps or shorten the clip" >&2
  fi
  echo "wrote $GIF ($(du -h "$GIF" | cut -f1))"
fi

if [ "$MAKE_POSTER" = 1 ]; then
  mkdir -p "$(dirname "$POSTER")"
  "$FFMPEG" -hide_banner -loglevel warning -y -ss 1 -i "$TMP/final.mp4" -frames:v 1 -update 1 "$TMP/frame.png"
  "$FFMPEG" -hide_banner -loglevel warning -y -i "$TMP/frame.png" -update 1 \
    -vf "scale=1280:640:force_original_aspect_ratio=increase,crop=1280:640" "$POSTER"
  echo "wrote $POSTER"
fi
