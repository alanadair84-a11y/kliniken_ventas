#!/usr/bin/env bash
# Relaciona las notas de cierre que encontró inspeccionar-notas.sh con cada evento del día indicado.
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
TSV=$(mktemp)
# Para cada evento: el principio de su texto (objetivo), que es igual en la versión vieja y en la actual
runuser -u postgres -- psql -d "$DB" -X -At -F $'\t' -c "
  SELECT a.id, c.name, to_char(a.time,'HH24:MI'),
         encode(convert_to(left(split_part(a.notes, E'\n\n---\n', 1), 60), 'UTF8'), 'hex')
    FROM activities a JOIN clients c ON c.id = a.partner_id
   WHERE a.date = '$DIA' ORDER BY a.time, a.id" > "$TSV"
echo "Buscando en $DIR ..."
perl -e '
  my ($dir, $tsv) = @ARGV; my $data = "";
  for my $f (glob("$dir/* $dir/wal/*")) { next if -d $f; open(my $h, "<:raw", $f) or next; local $/; $data .= <$h> . "\0"; }
  open(my $t, "<", $tsv) or die; local $/; my $all = <$t>;
  for my $line (split /\n/, $all) {
    my ($id, $name, $hora, $hex) = split /\t/, $line;
    my $p = pack("H*", $hex // ""); my %seen;
    if (length($p) >= 8) {
      while ($data =~ /\Q$p\E/g) {
        my ($chunk) = split /\x00/, substr($data, pos($data), 2000);
        while (defined $chunk && $chunk =~ /(\[Cierre:[^\]]*\][^\[]{0,600})/g) {
          my $c = $1; $c =~ s/[\x01-\x1f]/ /g; $c =~ s/\s+/ /g; $c =~ s/\s+$//; $seen{$c}++;
        }
      }
    }
    print "\n== Evento $id: $name ($hora)\n";
    if (length($p) < 8) { print "   (sin objetivo para comparar)\n"; next; }
    print "   (no se encontró nota de cierre)\n" unless %seen;
    print "   - $_\n" for sort keys %seen;
  }' "$DIR" "$TSV"
rm -f "$TSV"
