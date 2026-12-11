#!/usr/bin/env bash
# Respaldo nocturno en el VPS. Correr como root, con la llave que imprimió el instalador del iMac:
#   bash instalar-respaldo-vps.sh "ssh-ed25519 AAAA... respaldo-imac"
# Cada noche a las 2:00 (hora de México) guarda kliniken_crm y KLINIKEN en /var/backups/kliniken
# (7 días) y copia ahí los documentos de Odoo. El iMac pasa por ellos a las 3:00.
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
LLAVE="${1:-}"
DIR=/var/backups/kliniken
CONF=/etc/kliniken-respaldo.conf

echo "==> 1/5 Programas, usuario 'respaldo' y carpeta"
dnf -y install rsync cronie >/dev/null
systemctl enable --now crond >/dev/null
id respaldo >/dev/null 2>&1 || useradd --create-home --shell /bin/bash respaldo
install -d -m 750 -o root -g respaldo "$DIR" "$DIR/db" "$DIR/filestore"
rm -f "$DIR"/db/*-.dump   # nombres sin fecha de una versión anterior de este script

echo "==> 2/5 Documentos de Odoo (filestore)"
if [ ! -f "$CONF" ]; then
  FS=$(find / -xdev -type d -path '*/filestore/KLINIKEN' 2>/dev/null | grep -v "^$DIR" | head -1 || true)
  echo "FILESTORE='$FS'" > "$CONF"
fi
. "$CONF"
echo "Filestore: ${FILESTORE:-NO ENCONTRADO (solo se respaldan las bases; avísale a Claude)}"

echo "==> 3/5 Tarea nocturna"
cat > /usr/local/sbin/kliniken-respaldo <<'SH'
#!/usr/bin/env bash
set -uo pipefail
# Ruta fija: cron y algunas sesiones no traen la ruta completa de comandos
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export TZ=America/Mexico_City
cd /
DIR=/var/backups/kliniken
. /etc/kliniken-respaldo.conf
ahora() { printf '%(%F %T)T' -1; }   # fecha con el propio bash (sin depender del comando date)
HOY=$(printf '%(%F)T' -1)
[ -n "$HOY" ] || { echo "No se pudo leer la fecha"; exit 1; }
PGD=$(command -v pg_dump || ls /usr/pgsql-*/bin/pg_dump 2>/dev/null | tail -1)
err=0
for BASE in kliniken_crm KLINIKEN; do
  TMP="$DIR/db/$BASE-$HOY.dump.tmp"
  if runuser -u postgres -- "$PGD" -Fc -d "$BASE" > "$TMP"; then mv "$TMP" "$DIR/db/$BASE-$HOY.dump"
  else rm -f "$TMP"; echo "$(ahora) Falló el respaldo de $BASE"; err=1; fi
done
if [ -n "${FILESTORE:-}" ] && [ -d "$FILESTORE" ]; then
  rsync -a --delete "$FILESTORE"/ "$DIR/filestore/" || { echo "Falló la copia del filestore"; err=1; }
fi
find "$DIR/db" -name '*.dump' -mtime +7 -delete
# El iMac lee de aquí la clave con la que reporta a la API (nadie tiene que copiarla a mano)
grep '^BACKUP_TOKEN=' /opt/kliniken/server/api/.env 2>/dev/null | cut -d= -f2 > "$DIR/.api-token"
chgrp -R respaldo "$DIR"; chmod -R g+rX,g-w,o-rwx "$DIR"
echo "$(ahora) Respaldo terminado (errores: $err)"
exit $err
SH
chmod 700 /usr/local/sbin/kliniken-respaldo
cat > /etc/cron.d/kliniken-respaldo <<'CRON'
CRON_TZ=America/Mexico_City
0 2 * * * root /usr/local/sbin/kliniken-respaldo >> /var/log/kliniken-respaldo.log 2>&1
CRON

echo "==> 4/5 Llave del iMac (solo puede leer los respaldos)"
if [ -n "$LLAVE" ]; then
  case "$LLAVE" in ssh-ed25519\ *) ;; *) echo "Eso no parece la llave del iMac (debe empezar con ssh-ed25519)"; exit 1;; esac
  H=$(getent passwd respaldo | cut -d: -f6)
  install -d -m 700 -o respaldo -g respaldo "$H/.ssh"
  touch "$H/.ssh/authorized_keys"
  grep -qF "$LLAVE" "$H/.ssh/authorized_keys" || echo "restrict $LLAVE" >> "$H/.ssh/authorized_keys"
  chown respaldo:respaldo "$H/.ssh/authorized_keys"; chmod 600 "$H/.ssh/authorized_keys"
  command -v restorecon >/dev/null && restorecon -R "$H/.ssh" || true
  echo "Llave instalada"
else
  echo "Sin llave: corre de nuevo el script con la llave del iMac entre comillas"
fi

echo "==> 5/5 Primer respaldo (puede tardar unos minutos)"
/usr/local/sbin/kliniken-respaldo | tee -a /var/log/kliniken-respaldo.log
ls -lh "$DIR/db"
du -sh "$DIR/filestore"
echo
if [ -s "$DIR/.api-token" ]; then echo "Clave de la API lista para el iMac (no hace falta copiarla)."
else echo "Falta la clave de la API: corre primero instalar-api.sh y luego este script otra vez."; fi
