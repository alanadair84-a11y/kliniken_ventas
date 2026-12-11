-- Una sola vez: regresa a "atendido" los eventos del 10 de diciembre que una copia vieja marcó como perdidos.
BEGIN;
SELECT a.id, c.name AS cliente, a.time, a.status
  FROM activities a JOIN clients c ON c.id = a.partner_id
 WHERE a.date = '2026-12-10' AND a.status = 'missed' ORDER BY a.time;
UPDATE activities a
   SET status = 'completed', updated_at = now(),
       details = CASE WHEN jsonb_typeof(a.details->'log') = 'array' THEN
         jsonb_set(a.details, '{log}',
           COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(a.details->'log') e
                      WHERE COALESCE(e->>'text','') NOT LIKE '%PERDIDA automáticamente%'), '[]'::jsonb)
           || jsonb_build_array(jsonb_build_object('id', 'restaurado-' || a.id,
                'at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                'by', NULL, 'name', 'Sistema', 'kind', 'system',
                'text', 'Restaurado como atendido. La nota de cierre original se perdió por una falla ya corregida.')))
         ELSE a.details END,
       notes = regexp_replace(COALESCE(a.notes, ''), '\[Sistema\]:[^\n]*PERDIDA automáticamente[^\n]*', '[Sistema]: Restaurado como atendido.', 'g')
 WHERE a.date = '2026-12-10' AND a.status = 'missed';
COMMIT;
