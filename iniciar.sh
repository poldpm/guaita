#!/bin/bash
# Guaita per a Linux: doble clic i en marxa.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  A aquest ordinador li falta Node.js."
  echo "  Descarrega la versió LTS de https://nodejs.org i torna a obrir aquest fitxer."
  echo
  read -r -p "  Prem Retorn per tancar."
  exit 1
fi
[ -d node_modules ] || { echo "  Preparant Guaita per primer cop…"; npm install --no-audit --no-fund; }
exec node servidor.js
