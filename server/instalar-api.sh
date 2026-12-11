#!/usr/bin/env bash
# Instala la API de Kliniken en el VPS (AlmaLinux 8). Correr como root:
#   curl -fsSL https://raw.githubusercontent.com/alanadair84-a11y/kliniken_ventas/base-de-datos/server/instalar-api.sh -o instalar-api.sh
#   bash instalar-api.sh
# No toca Odoo ni su base: solo agrega Node.js, el usuario "kliniken" y el servicio kliniken-api.
set -euo pipefail

REPO=https://github.com/alanadair84-a11y/kliniken_ventas.git
RAMA=base-de-datos
DIR=/opt/kliniken

echo "==> 1/6 Node.js 20"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  dnf -y module reset nodejs
  dnf -y module install nodejs:20/common
fi
node --version
dnf -y install git >/dev/null

echo "==> 2/6 Usuario de sistema 'kliniken'"
id kliniken >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /sbin/nologin kliniken

echo "==> 3/6 Código desde GitHub ($RAMA)"
if [ -d "$DIR/.git" ]; then
  git -c safe.directory="$DIR" -C "$DIR" fetch --depth 1 origin "$RAMA"
  git -c safe.directory="$DIR" -C "$DIR" reset --hard "origin/$RAMA"
else
  git clone --depth 1 --branch "$RAMA" "$REPO" "$DIR"
fi
cd "$DIR/server/api"
npm ci --omit=dev --no-audit --no-fund

echo "==> 4/6 Configuración (.env)"
if [ ! -f .env ]; then
  read -rsp "Contraseña de crm_api (no se muestra al escribir): " PGPASS; echo
  case "$PGPASS" in *"'"*) echo "La contraseña no puede llevar comilla simple ('). Cámbiala con: sudo -u postgres psql -c '\\password crm_api'"; exit 1;; esac
  if ! PGPASSWORD="$PGPASS" psql -h 127.0.0.1 -U crm_api -d kliniken_crm -c 'SELECT 1' >/dev/null 2>&1; then
    echo "Esa contraseña no entra a la base. Ponle una nueva con:  sudo -u postgres psql -c '\\password crm_api'  y vuelve a correr este script."
    exit 1
  fi
  read -rp  "Dirección de tu app en Vercel (ej. https://kliniken.vercel.app): " ORIGEN
  umask 077
  cat > .env <<ENV
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=kliniken_crm
PGUSER=crm_api
PGPASSWORD='$PGPASS'
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
CORS_ORIGINS=$ORIGEN
PORT=3100
ENV
else
  echo ".env ya existe, se conserva"
fi
# Llaves para los avisos en el teléfono (se crean una sola vez)
if ! grep -q '^VAPID_PUBLIC_KEY=' .env; then
  node -e "const w=require('web-push');const k=w.generateVAPIDKeys();console.log('VAPID_PUBLIC_KEY='+k.publicKey+'\nVAPID_PRIVATE_KEY='+k.privateKey+'\nVAPID_SUBJECT=mailto:soporte@kliniken.com.mx')" >> .env
  echo "Llaves de avisos creadas"
fi
# Clave con la que el iMac reporta cada respaldo (se crea una sola vez)
if ! grep -q '^BACKUP_TOKEN=' .env; then
  echo "BACKUP_TOKEN=$(openssl rand -hex 32)" >> .env
  echo "Clave de respaldos creada"
fi
chown -R kliniken:kliniken "$DIR"
chmod 600 .env

echo "==> 5/6 Servicio systemd"
cp kliniken-api.service /etc/systemd/system/kliniken-api.service
systemctl daemon-reload
systemctl enable --now kliniken-api
systemctl restart kliniken-api
sleep 3

echo "==> 6/6 Prueba"
if curl -fsS http://127.0.0.1:3100/health; then
  echo; echo "LISTO: la API responde en el puerto 3100 (solo dentro del VPS)."
else
  echo; echo "La API no respondió. Últimas líneas del registro:"
  journalctl -u kliniken-api -n 30 --no-pager
  exit 1
fi
