#!/bin/sh
# Record the Evil Twin demo region with ffmpeg (macOS avfoundation).
#
#   demo/record.sh --list                       list capture devices
#   demo/record.sh --out takes/take-01.mov --duration 75
#   demo/record.sh --out takes/take-01.mov --duration 75 --crop 1920:1080:0:0
#
# The default region is the left 1920x1080 of the display (crop=1920:1080:0:0).
# 60 fps capture, near-lossless x264 (crf 12) so the editor has room to trim.
# Pre-flight: Do Not Disturb on, no notification badges, demo windows in place.
set -eu

DEVICE=""
OUT="takes/take-$(date +%Y%m%d-%H%M%S).mov"
DURATION=75
FPS=60
CROP="1920:1080:0:0"
CRF=12
LIST=0
CURSOR=1
COUNTDOWN=3

while [ $# -gt 0 ]; do
  case "$1" in
    --list) LIST=1; shift ;;
    --device) DEVICE="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --duration) DURATION="$2"; shift 2 ;;
    --fps) FPS="$2"; shift 2 ;;
    --crop) CROP="$2"; shift 2 ;;
    --crf) CRF="$2"; shift 2 ;;
    --no-cursor) CURSOR=0; shift ;;
    --countdown) COUNTDOWN="$2"; shift 2 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg is missing (brew install ffmpeg)" >&2; exit 1; }

if [ "$LIST" = 1 ]; then
  ffmpeg -hide_banner -f avfoundation -list_devices true -i "" 2>&1 || true
  exit 0
fi

if [ -z "$DEVICE" ]; then
  # The screen device is usually "Capture screen 0" (index 2 or 3 on most Macs).
  # --list prints the exact index; override with --device "N:none".
  DEVICE=$(ffmpeg -hide_banner -f avfoundation -list_devices true -i "" 2>&1 \
    | sed -n 's/.*\[\([0-9][0-9]*\)\] Capture screen 0.*/\1/p' | head -1)
  if [ -z "$DEVICE" ]; then
    echo "could not find a screen capture device; run --list and pass --device \"N:none\"" >&2
    exit 1
  fi
  DEVICE="$DEVICE:none"
fi

mkdir -p "$(dirname "$OUT")"
echo "Recording $DURATION s at ${FPS} fps, crop=$CROP, device=$DEVICE -> $OUT"
i=$COUNTDOWN
while [ "$i" -gt 0 ]; do
  printf '  starting in %ss…\r' "$i"
  sleep 1
  i=$((i - 1))
done
printf '  recording…                    \n'

ffmpeg -hide_banner -loglevel warning -y \
  -f avfoundation -framerate "$FPS" -capture_cursor "$CURSOR" -i "$DEVICE" \
  -t "$DURATION" \
  -vf "crop=$CROP,format=yuv420p" \
  -c:v libx264 -preset ultrafast -crf "$CRF" -r "$FPS" \
  -an "$OUT"

echo "wrote $OUT"
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,r_frame_rate,duration -of default=nw=1 "$OUT" || true
