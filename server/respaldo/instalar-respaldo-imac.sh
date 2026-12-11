#!/usr/bin/env bash
# Respaldo nocturno en el iMac: cada día a las 3:00 se trae del VPS las bases y los documentos
# de Odoo, guarda 30 días, comprueba que los archivos sirvan y avisa a la API.
# Correr con tu usuario (no root):
#   bash instalar-respaldo-imac.sh
set -euo pipefail
B="$HOME/respaldos-kliniken"
KEY="$HOME/.ssh/respaldo_vps"
mkdir -p "$B/diario"; chmod 700 "$B"

echo "==> 1/4 Programas"
if ! command -v rsync >/dev/null || ! command -v pg_restore >/dev/null || ! command -v curl >/dev/null; then
  sudo apt-get update -qq && sudo apt-get install -y -qq rsync postgresql-client curl
fi

echo "==> 2/4 Llave solo para respaldos"
if [ ! -f "$KEY" ]; then ssh-keygen -q -t ed25519 -N '' -C respaldo-imac -f "$KEY"; fi
echo "Esta es la llave del iMac (la necesita el paso del VPS):"
echo
cat "$KEY.pub"
echo

echo "==> 3/4 Clave de la API"
if [ ! -s "$B/.token" ]; then
  read -rsp "Pega la clave que imprimió el VPS (si aún no corres el paso del VPS, presiona Enter): " T; echo
  if [ -z "$T" ]; then echo "Corre el paso del VPS y luego vuelve a correr este script."; exit 0; fi
  ( umask 077; printf '%s' "$T" > "$B/.token" )
fi

cat > "$B/traer.sh" <<'SH'
#!/usr/bin/env bash
set -uo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export TZ=America/Mexico_City
B="${B:-$HOME/respaldos-kliniken}"; KEY="$HOME/.ssh/respaldo_vps"; VPS="${VPS-respaldo@74.208.120.215:}"
API="${API:-https://api.kliniken.com.mx}"
HOY=$(date +%F); DEST="$B/diario/$HOY"
PREV=$(ls -1d "$B"/diario/*/ 2>/dev/null | grep -v "/$HOY/$" | tail -1 || true)
SSH="ssh -i $KEY -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=30"
ok=true; detail=""
falla() { ok=false; detail="$detail $1."; echo "$(date '+%F %T') ERROR: $1"; }

mkdir -p "$DEST"
rsync -a --delete -e "$SSH" ${PREV:+--link-dest="$PREV"} "${VPS}/var/backups/kliniken/" "$DEST/" || falla "No se pudo copiar desde el VPS"
for BASE in kliniken_crm KLINIKEN; do
  F="$DEST/db/$BASE-$HOY.dump"
  if [ ! -s "$F" ]; then falla "Falta el respaldo de hoy de $BASE"
  elif ! pg_restore -l "$F" >/dev/null 2>&1; then falla "El respaldo de $BASE no se puede leer"; fi
done

# Cada domingo: restaurar la base del CRM en una base de prueba y contar actividades
if [ "$(date +%u)" = 7 ] && [ -s "$DEST/db/kliniken_crm-$HOY.dump" ] && docker info >/dev/null 2>&1; then
  docker rm -f prueba-respaldo >/dev/null 2>&1
  if docker run -d --name prueba-respaldo -e POSTGRES_PASSWORD=prueba -v "$DEST/db":/d:ro postgres:12 >/dev/null; then
    for i in $(seq 60); do docker exec prueba-respaldo pg_isready -U postgres >/dev/null 2>&1 && break; sleep 2; done
    sleep 3
    docker exec prueba-respaldo createdb -U postgres prueba
    docker exec prueba-respaldo pg_restore -U postgres -d prueba --no-owner --no-privileges "/d/kliniken_crm-$HOY.dump" >/dev/null 2>&1
    N=$(docker exec prueba-respaldo psql -U postgres -d prueba -Atc 'SELECT count(*) FROM activities' 2>/dev/null || echo "")
    if [ -z "$N" ]; then falla "La prueba de restauración del domingo no funcionó"; else echo "$(date '+%F %T') Prueba de restauración OK: $N actividades"; fi
    docker rm -f prueba-respaldo >/dev/null 2>&1
  fi
fi

# Se guardan los últimos 30 días
ls -1d "$B"/diario/*/ 2>/dev/null | head -n -30 | xargs -r rm -rf
$ok && echo "$(date '+%F %T') Respaldo OK ($(du -sh "$DEST" | cut -f1))"
curl -fsS -m 30 -X POST "$API/backup/report" \
  -H "Authorization: Backup $(cat "$B/.token")" -H 'Content-Type: application/json' \
  -d "{\"ok\":$ok,\"detail\":\"$(echo "$detail" | tr -d '"\\' | xargs)\"}" >/dev/null || echo "$(date '+%F %T') No se pudo avisar a la API"
$ok
SH
chmod 700 "$B/traer.sh"

echo "==> 4/4 Tarea de las 3:00 y primera copia"
( crontab -l 2>/dev/null | grep -v 'respaldos-kliniken/traer.sh'; echo "0 3 * * * \$HOME/respaldos-kliniken/traer.sh >> \$HOME/respaldos-kliniken/respaldo.log 2>&1" ) | crontab -
"$B/traer.sh" | tee -a "$B/respaldo.log"
echo
echo "Listo. Respaldos en $B/diario (uno por día). Registro: $B/respaldo.log"
