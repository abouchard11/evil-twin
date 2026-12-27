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
set -eu

IN=""
OUT="assets/evil-twin.mp4"
GIF="assets/evil-twin.gif"
POSTER="assets/poster.png"
SRT=""
ENDCARD=""
ENDCARD_SECONDS=5
START=""
END=""
SPEED=1
GIF_WIDTH=1000
GIF_FPS=12
MAKE_GIF=1
MAKE_POSTER=1
FONT="Helvetica Neue"

while [ $# -gt 0 ]; do
  case "$1" in
    --in) IN="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --gif) GIF="$2"; shift 2 ;;
    --poster) POSTER="$2"; shift 2 ;;
    --srt) SRT="$2"; shift 2 ;;
    --endcard) ENDCARD="$2"; shift 2 ;;
    --endcard-seconds) ENDCARD_SECONDS="$2"; shift 2 ;;
    --start) START="$2"; shift 2 ;;
    --end) END="$2"; shift 2 ;;
    --speed) SPEED="$2"; shift 2 ;;
    --gif-width) GIF_WIDTH="$2"; shift 2 ;;
    --gif-fps) GIF_FPS="$2"; shift 2 ;;
    --no-gif) MAKE_GIF=0; shift ;;
    --no-poster) MAKE_POSTER=0; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

[ -n "$IN" ] || { echo "--in is required" >&2; exit 2; }
command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg is missing" >&2; exit 1; }

TMP=$(mktemp -d "${TMPDIR:-/tmp}/evil-twin-edit.XXXXXX")
trap 'rm -rf "$TMP"' EXIT

# ---------------------------------------------------------------- 1. trim + retime
ARGS="-hide_banner -loglevel warning -y -i $IN"
if [ -n "$START" ]; then ARGS="$ARGS -ss $START"; fi
if [ -n "$END" ]; then ARGS="$ARGS -to $END"; fi
[ "$SPEED" != 1 ] && FILTER="setpts=PTS/$SPEED" || FILTER="null"

# shellcheck disable=SC2086
ffmpeg $ARGS -an -vf "$FILTER,fps=30,format=yuv420p" -c:v libx264 -preset fast -crf 16 "$TMP/clip.mp4"

# ---------------------------------------------------------------- 2. captions
if [ -n "$SRT" ]; then
  ffmpeg -hide_banner -loglevel warning -y -i "$TMP/clip.mp4" \
    -vf "subtitles=$SRT:force_style='FontName=$FONT,FontSize=20,Bold=1,PrimaryColour=&HFFFFFF,OutlineColour=&HAA000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=36'" \
    -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p "$TMP/subbed.mp4"
else
  cp "$TMP/clip.mp4" "$TMP/subbed.mp4"
fi

# ---------------------------------------------------------------- 3. end card
if [ -n "$ENDCARD" ]; then
  ESC=$(printf '%s' "$ENDCARD" | sed "s/:/\\\\:/g; s/'/\\\\'/g")
  ffmpeg -hide_banner -loglevel warning -y \
    -f lavfi -i "color=c=0x0B1220:s=1920x1080:r=30:d=$ENDCARD_SECONDS" \
    -vf "drawtext=font='$FONT':text='$ESC':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2-30,\
drawtext=font='$FONT':text='Hermes · Freefall · cua-driver · MIT':fontcolor=0x9FB0C8:fontsize=32:x=(w-text_w)/2:y=(h-text_h)/2+70:enable='gte(t,0.6)'" \
    -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p "$TMP/endcard.mp4"
  printf "file '%s'\nfile '%s'\n" "$TMP/subbed.mp4" "$TMP/endcard.mp4" > "$TMP/list.txt"
  ffmpeg -hide_banner -loglevel warning -y -f concat -safe 0 -i "$TMP/list.txt" \
    -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -an "$TMP/final.mp4"
else
  cp "$TMP/subbed.mp4" "$TMP/final.mp4"
fi

# ---------------------------------------------------------------- 4. export
mkdir -p "$(dirname "$OUT")"
ffmpeg -hide_banner -loglevel warning -y -i "$TMP/final.mp4" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart -an "$OUT"
echo "wrote $OUT"

if [ "$MAKE_GIF" = 1 ]; then
  mkdir -p "$(dirname "$GIF")"
  # Palette pass gives clean text and a smaller file than a naive gif.
  ffmpeg -hide_banner -loglevel warning -y -i "$TMP/final.mp4" \
    -vf "fps=$GIF_FPS,scale=$GIF_WIDTH:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
    "$GIF"
  echo "wrote $GIF ($(du -h "$GIF" | cut -f1))"
fi

if [ "$MAKE_POSTER" = 1 ]; then
  mkdir -p "$(dirname "$POSTER")"
  ffmpeg -hide_banner -loglevel warning -y -ss 1 -i "$TMP/final.mp4" -frames:v 1 "$TMP/frame.png"
  ffmpeg -hide_banner -loglevel warning -y -i "$TMP/frame.png" \
    -vf "scale=1280:640:force_original_aspect_ratio=increase,crop=1280:640" "$POSTER"
  echo "wrote $POSTER"
fi
