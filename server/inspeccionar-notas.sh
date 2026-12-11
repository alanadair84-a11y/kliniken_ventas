#!/usr/bin/env bash
# Busca notas de cierre perdidas. SOLO LEE: no cambia nada de la base.
# Correr como root en el VPS:  bash inspeccionar-notas.sh
set -uo pipefail
DB=kliniken_crm
P() { runuser -u postgres -- psql -d "$DB" -X "$@"; }
OUT=/root/inspeccion-notas-$(date +%F-%H%M)
mkdir -p "$OUT"; chmod 700 "$OUT"

echo "==> 1/4 Eventos del 10 de diciembre como están hoy"
P -c "SELECT a.id, c.name AS cliente, to_char(a.time,'HH24:MI') AS hora, a.status,
             jsonb_array_length(COALESCE(a.details->'log','[]')) AS notas,
             (SELECT count(*) FROM activities h WHERE h.parent_id = a.id) AS seguimientos
        FROM activities a JOIN clients c ON c.id = a.partner_id
       WHERE a.date = '2026-12-10' ORDER BY a.time, a.id;"

echo "==> 2/4 ¿Hay notas de cierre de esos clientes en otros eventos?"
P -c "SELECT a.id, a.date, c.name AS cliente, a.status, left(e->>'text', 120) AS texto
        FROM activities a JOIN clients c ON c.id = a.partner_id
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(a.details->'log','[]')) e
       WHERE e->>'kind' IN ('close','plan','origin') AND a.date BETWEEN '2026-12-09' AND '2026-12-12'
         AND a.partner_id IN (SELECT partner_id FROM activities WHERE date = '2026-12-10')
       ORDER BY a.date, a.id;"

echo "==> 3/4 Copia de los archivos internos (antes de que la limpieza automática los borre)"
P -qc "CHECKPOINT;"
DATA=$(P -Atc "SHOW data_directory")
for T in activities; do
  F=$(P -Atc "SELECT pg_relation_filepath('$T')")
  TO=$(P -Atc "SELECT pg_relation_filepath(reltoastrelid) FROM pg_class WHERE oid = '$T'::regclass")
  cp "$DATA/$F"* "$OUT/" 2>/dev/null
  [ -n "$TO" ] && cp "$DATA/$TO"* "$OUT/" 2>/dev/null
done
mkdir -p "$OUT/wal"; cp "$DATA"/pg_wal/0* "$OUT/wal/" 2>/dev/null
echo "Copiado en $OUT ($(du -sh "$OUT" | cut -f1))"

echo "==> 4/4 Textos de cierre que siguen en esos archivos"
LC_ALL=C grep -a -h -o '\[Cierre:[^]]*\][^\[]\{0,400\}' "$OUT"/* "$OUT"/wal/* 2>/dev/null \
  | tr -c '[:print:]\n\200-\377' ' ' | sed 's/  */ /g' | sort -u > "$OUT/cierres-encontrados.txt"
echo "Encontrados: $(wc -l < "$OUT/cierres-encontrados.txt") textos distintos (lista completa en $OUT/cierres-encontrados.txt)"
cat "$OUT/cierres-encontrados.txt"
