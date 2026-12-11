#!/usr/bin/env bash
# Muestra las notas de cierre que siguen en la copia de inspeccionar-notas.sh pero que YA NO están
# en ningún evento (las "huérfanas"), con el cliente que queda más cerca de su ubicación de cierre.
# SOLO LEE. Correr como root en el VPS:  bash buscar-huerfanas.sh
set -uo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export LC_ALL=C
cd /
DIR=$(ls -1d /root/inspeccion-notas-* 2>/dev/null | tail -1)
[ -n "$DIR" ] || { echo "Primero corre inspeccionar-notas.sh"; exit 1; }
DB="${DB:-kliniken_crm}"
P() { runuser -u postgres -- psql -d "$DB" -X -At -F $'\t' "$@"; }
ARCH=$(basename "$(P -c "SELECT pg_relation_filepath('activities')")")
T1=$(mktemp); T2=$(mktemp); T3=$(mktemp)
# Notas actuales de todos los eventos
P -c "SELECT id, encode(convert_to(COALESCE(notes,''),'UTF8'),'hex') FROM activities" > "$T1"
# Dónde está cada cliente: su ubicación guardada y las ubicaciones de cierre de sus eventos
P -c "SELECT c.name, c.partner_latitude, c.partner_longitude FROM clients c WHERE c.partner_latitude IS NOT NULL
      UNION ALL
      SELECT c.name, a.closing_lat, a.closing_lng FROM activities a JOIN clients c ON c.id = a.partner_id WHERE a.closing_lat IS NOT NULL" > "$T2"
P -c "SELECT a.id, a.date, c.name FROM activities a JOIN clients c ON c.id = a.partner_id" > "$T3"
perl -e '
  my ($dir, $arch, $f1, $f2, $f3) = @ARGV;
  sub clean { my $c = shift; $c =~ s/(completed|missed|scheduled)\s*$//; $c =~ s/[\x00-\x1f]/ /g; $c =~ s/\s+/ /g; $c =~ s/\s*-+\s*$//; $c =~ s/\s+$//; $c }
  sub key { my $c = shift; my ($h, $t) = $c =~ /^\[Cierre:\s*([^\]]*?)\s*por[^\]]*\]\s*(.*)$/s or return $c; $t =~ s/[^A-Za-z0-9]//g; return "$h|" . substr($t, 0, 30); }
  sub slurp { open(my $h, "<", shift) or die; local $/; my $x = <$h>; $x }
  my %vivo;
  for my $l (split /\n/, slurp($f1)) { my ($id, $hex) = split /\t/, $l; my $n = pack("H*", $hex // "");
    while ($n =~ /(\[Cierre:[^\]]*\][^\[]{0,800})/g) { $vivo{key(clean($1))} = 1 } }
  my @lugares = map { [split /\t/] } split /\n/, slurp($f2);
  my %ev = map { my @x = split /\t/; ($x[0] => "$x[1] $x[2]") } split /\n/, slurp($f3);
  my %hall;   # key => {txt, ids}
  my $add = sub { my ($c, $id) = @_; my $k = key($c); return if $vivo{$k};
    my $h = $hall{$k} //= { txt => $c, ids => {} }; $h->{txt} = $c if length($c) > length($h->{txt}) && $c !~ /\?\s*\?/; $h->{ids}{$id} = 1 if defined $id; };
  for my $f (sort glob("$dir/$arch $dir/$arch.[0-9]*")) {
    my $data = do { open(my $h, "<:raw", $f) or next; local $/; <$h> };
    for (my $pg = 0; $pg + 8192 <= length($data); $pg += 8192) {
      my $page = substr($data, $pg, 8192); my $lower = unpack("v", substr($page, 12, 2));
      next if $lower < 24 || $lower > 8192;
      for (my $lp = 24; $lp + 4 <= $lower; $lp += 4) {
        my $w = unpack("V", substr($page, $lp, 4)); my $off = $w & 0x7FFF; my $len = ($w >> 17) & 0x7FFF;
        next if $len < 32 || $off + $len > 8192;
        my $tup = substr($page, $off, $len); my $hoff = unpack("C", substr($tup, 22, 1));
        next if $hoff < 24 || $hoff + 8 > $len; my $id = unpack("q<", substr($tup, $hoff, 8));
        while ($tup =~ /(\[Cierre:[^\]]*\][^\[\x00]{0,800})/g) { $add->(clean($1), $id) }
      } } }
  for my $f (glob("$dir/wal/*")) {
    my $data = do { open(my $h, "<:raw", $f) or next; local $/; <$h> };
    while ($data =~ /(\[Cierre:[^\]]*\][^\[\x00]{0,800})/g) { $add->(clean($1), undef) } }
  my @k = sort { $hall{$a}{txt} cmp $hall{$b}{txt} } keys %hall;
  print "Notas de cierre que ya no están en ningún evento: " . scalar(@k) . "\n";
  for my $k (@k) {
    my $h = $hall{$k}; print "\n- $h->{txt}\n";
    print "    Era del evento: $_ ($ev{$_})\n" for grep { $ev{$_} } sort keys %{$h->{ids}};
    if ($h->{txt} =~ /q=(-?\d+\.\d+),(-?\d+\.\d+)/) { my ($la, $lo) = ($1, $2); my %best;
      for my $p (@lugares) { my ($n, $a, $b) = @$p; next unless defined $b && $b ne "";
        my $d = 6371000 * 2 * atan2(sqrt((sin(($a-$la)*3.14159265/360))**2 + cos($la*3.14159265/180)*cos($a*3.14159265/180)*(sin(($b-$lo)*3.14159265/360))**2), 1);
        $best{$n} = $d if !defined $best{$n} || $d < $best{$n}; }
      my @c = (sort { $best{$a} <=> $best{$b} } keys %best)[0..2];
      print "    Cliente más cercano: " . join("; ", map { sprintf("%s (%d m)", $_, $best{$_}) } grep { defined } @c) . "\n" if @c; }
  }' "$DIR" "$ARCH" "$T1" "$T2" "$T3"
rm -f "$T1" "$T2" "$T3"
