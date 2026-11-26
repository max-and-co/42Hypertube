#!/usr/bin/env bash
# Throwaway QA certificate authority + server certificates for fakenet and
# mailpit. Generated per run into tests/.qa/certs (git-ignored), never reused.
set -euo pipefail
dir="$1"
mkdir -p "$dir"
cd "$dir"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=Hypertube QA CA" \
  -keyout ca.key -out ca.crt >/dev/null 2>&1
sign() { # name, comma-separated DNS names
  local name="$1" sans="DNS:${2//,/,DNS:}"
  openssl req -newkey rsa:2048 -nodes -subj "/CN=${2%%,*}" -keyout "$name.key" -out "$name.csr" >/dev/null 2>&1
  printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\n' "$sans" > "$name.ext"
  openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 2 \
    -extfile "$name.ext" -out "$name.crt" >/dev/null 2>&1
  rm -f "$name.csr" "$name.ext"
}
sign fakenet "archive.org,sepiasearch.org,video.blender.org,peertube.debian.social,framatube.org,www.omdbapi.com,api.themoviedb.org,image.tmdb.org,api.opensubtitles.com,api.intra.42.fr,github.com,api.github.com"
sign mailpit "mailpit"
chmod 644 ./*.key ./*.crt
