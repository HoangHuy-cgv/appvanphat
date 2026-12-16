#!/usr/bin/env bash
set -euo pipefail
jar="$HOME/dev/artifacts/tla/tla2tools.jar"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
model="$here/../model"
cfg="${1:-v2-fixed}"
outdir="${TLA_OUT_DIR:-${TMPDIR:-/tmp}/tla-transcripts}"
mkdir -p "$outdir"
out="$outdir/tlc-${cfg}.txt"
java -cp "$jar" tlc2.TLC -config "$model/${cfg}.cfg" -workers auto -terse "$model/OrderProductionDelivery.tla" 2>&1 | tee "$out"
