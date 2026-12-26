#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
assets="$root/assets"
source="$assets/brand-mark.png"
size=1024
top="#10A95C"
bottom="#04783D"

# ImageMagick é usado somente para preparar os PNGs durante desenvolvimento.
if command -v magick >/dev/null 2>&1; then
    im=(magick)
    identify=(magick identify)
elif command -v convert >/dev/null 2>&1 && command -v identify >/dev/null 2>&1; then
    im=(convert)
    identify=(identify)
else
    printf 'Instale o ImageMagick para regenerar os recursos.\n' >&2
    exit 1
fi

tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT

# Ícone normal: sem cantos pré-recortados, pois o Android aplica a própria máscara.
"${im[@]}" -size "${size}x${size}" "gradient:$top-$bottom" -alpha off -strip \
    PNG24:"$assets/android-icon-background.png"
"${im[@]}" "$assets/android-icon-background.png" \
    \( "$source" -resize 836x836 \) -gravity center -compose Over -composite \
    -alpha off -strip PNG24:"$assets/icon.png"
"${im[@]}" "$assets/icon.png" -resize 64x64 -strip PNG24:"$assets/favicon.png"

# Camada adaptativa: a marca inteira, inclusive o brilho, cabe na zona segura central.
"${im[@]}" "$source" -resize 440x440 -background none -gravity center \
    -extent "${size}x${size}" -strip PNG32:"$assets/android-icon-foreground.png"

# Android 13+: somente os elementos claros da marca, com recortes transparentes.
# A cor final do símbolo temático é controlada pelo sistema Android.
"${im[@]}" "$source" -channel R -separate +channel -level 15%,75% "$tmp/light.png"
"${im[@]}" "$source" -alpha extract "$tmp/alpha.png"
"${im[@]}" "$tmp/light.png" "$tmp/alpha.png" -compose Multiply -composite "$tmp/mask.png"
"${im[@]}" -size "$("${identify[@]}" -format '%wx%h' "$source")" xc:white "$tmp/mask.png" \
    -alpha off -compose CopyOpacity -composite -compose Over -resize 440x440 -background none \
    -gravity center -extent "${size}x${size}" -strip PNG32:"$assets/android-icon-monochrome.png"

# Logo interna: cantos arredondados, mantendo o mesmo símbolo e gradiente.
"${im[@]}" -size "${size}x${size}" xc:none -fill white \
    -draw 'roundrectangle 0,0 1023,1023 224,224' "$tmp/rounded.png"
"${im[@]}" "$assets/icon.png" "$tmp/rounded.png" -alpha off -compose CopyOpacity -composite \
    -resize 512x512 -strip PNG32:"$assets/logo.png"

# Splash preserva a área transparente ao redor da marca, sobre o fundo claro do app.
"${im[@]}" "$assets/logo.png" -resize 640x640 -background none -gravity center \
    -extent "${size}x${size}" -strip PNG32:"$assets/splash-icon.png"

printf 'Recursos visuais gerados com sucesso.\n'
"${identify[@]}" -format '%f: %wx%h (%[channels])\n' "$assets/"*.png
