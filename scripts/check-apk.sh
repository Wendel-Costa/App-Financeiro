#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  printf 'Uso: bash scripts/check-apk.sh caminho.apk [arm64-v8a|armeabi-v7a]\n' >&2
  exit 2
fi

expected="${2:-arm64-v8a}"
case "$expected" in
  arm64-v8a|armeabi-v7a) ;;
  *) printf 'ABI esperada inválida: %s\n' "$expected" >&2; exit 2 ;;
esac

if [[ ! -f "$1" ]]; then
  printf 'Arquivo não encontrado: %s\n' "$1" >&2
  exit 2
fi
apk="$(realpath -- "$1")"

# APK é um ZIP. Leia apenas os nomes; não modifique nem extraia o pacote.
entries="$(unzip -Z1 "$apk")"
if ! grep -Fxq 'AndroidManifest.xml' <<< "$entries"; then
  printf 'Arquivo sem AndroidManifest.xml na raiz.\n' >&2
  exit 1
fi
unzip -tq "$apk" >/dev/null

abis="$(awk -F/ '$1 == "lib" && NF == 3 && $3 ~ /\.so$/ {print $2}' <<< "$entries" | LC_ALL=C sort -u)"
if [[ -z "$abis" ]]; then
  printf 'Nenhuma biblioteca nativa encontrada no APK.\n' >&2
  exit 1
fi

printf 'Arquiteturas encontradas:\n%s\n' "$abis"
printf 'Tamanho do APK: '
du -h --apparent-size -- "$apk" | cut -f1

if [[ "$abis" != "$expected" ]]; then
  printf 'FALHA: o APK deve conter somente %s.\n' "$expected" >&2
  exit 1
fi
printf 'APROVADO: somente %s.\n' "$expected"
