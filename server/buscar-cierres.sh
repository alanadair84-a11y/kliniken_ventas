#!/usr/bin/env bash
# Relaciona las notas de cierre que encontró inspeccionar-notas.sh con cada evento.
# Lee la copia de la tabla página por página y saca el número de evento (id) de cada versión guardada.
# SOLO LEE. Correr como root en el VPS después de inspeccionar-notas.sh:
#   bash buscar-cierres.sh            (eventos del 2026-12-10)
#   bash buscar-cierres.sh 2026-12-09 (otro día)
set -uo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
cd /
DIA="${1:-2026-12-10}"
DIR=$(ls -1d /root/inspeccion-notas-* 2>/dev/null | tail -1)
[ -n "$DIR" ] || { echo "Primero corre inspeccionar-notas.sh"; exit 1; }
DB="${DB:-kliniken_crm}"
P() { runuser -u postgres -- psql -d "$DB" -X -At "$@"; }
ARCH=$(basename "$(P -c "SELECT pg_relation_filepath('activities')")")
IDS=$(P -F $'\t' -c "SELECT a.id, c.name, to_char(a.time,'HH24:MI') FROM activities a JOIN clients c ON c.id = a.partner_id WHERE a.date = '$DIA' ORDER BY a.time, a.id")
echo "Leyendo $DIR/$ARCH* ..."
perl -e '
  my ($dir, $arch, $ids) = @ARGV;
  my %found;
  for my $f (sort glob("$dir/$arch $dir/$arch.[0-9]*")) {
    open(my $h, "<:raw", $f) or next; local $/; my $data = <$h>; close $h;
    for (my $pg = 0; $pg + 8192 <= length($data); $pg += 8192) {
      my $page = substr($data, $pg, 8192);
      my $lower = unpack("v", substr($page, 12, 2));
      next if $lower < 24 || $lower > 8192;
      for (my $lp = 24; $lp + 4 <= $lower; $lp += 4) {
        my $w = unpack("V", substr($page, $lp, 4));
        my $off = $w & 0x7FFF; my $len = ($w >> 17) & 0x7FFF;
        next if $len < 32 || $off + $len > 8192;
        my $tup = substr($page, $off, $len);
        my $hoff = unpack("C", substr($tup, 22, 1));
        next if $hoff < 24 || $hoff + 8 > $len;
        my $id = unpack("q<", substr($tup, $hoff, 8));
        while ($tup =~ /(\[Cierre:[^\]]*\][^\[\x00]{0,800})/g) {
          my $c = $1; $c =~ s/[\x01-\x1f]/ /g; $c =~ s/\s+/ /g; $c =~ s/\s*-+\s*$//; $c =~ s/\s+$//;
          $found{$id}{$c}++;
        }
      }
    }
  }
  for my $line (split /\n/, $ids) {
    my ($id, $name, $hora) = split /\t/, $line;
    print "\n== Evento $id: $name ($hora)\n";
    if ($found{$id}) { print "   - $_\n" for sort keys %{$found{$id}}; }
    else { print "   (no se encontró nota de cierre)\n"; }
  }' "$DIR" "$ARCH" "$IDS"
