-- Una sola vez: devuelve a su evento las 4 notas de cierre del 10 de diciembre recuperadas
-- de los archivos internos de PostgreSQL (empatadas por Alan). Solo toca esos 4 eventos.
BEGIN;
CREATE TEMP TABLE cierres (id bigint, nota text, lat numeric, lng numeric) ON COMMIT DROP;
INSERT INTO cierres VALUES
 (44, '[Cierre: 11:50 a.m. por Alan Adair Fernandez Perez] Entregado 1 Botaone Pago en efectivo Y los hilos se los quedo por que tal vez tenia procedimiento en estos dias' || E'\n' || '📍 Ubicación de cierre (±4 m): https://maps.google.com/?q=21.096686,-101.648092', 21.096686, -101.648092),
 (47, '[Cierre: 01:23 p.m. por Alan Adair Fernandez Perez] Pago realizado con transferencia y recibió su asistente en mostrador.' || E'\n' || '📍 Ubicación de cierre (±4 m): https://maps.google.com/?q=21.150384,-101.696064', 21.150384, -101.696064),
 (40, '[Cierre: 01:34 p.m. por Alan Adair Fernandez Perez] Entregado con pago en efectivo.' || E'\n' || '📍 Ubicación de cierre (±10 m): https://maps.google.com/?q=21.151095,-101.697605', 21.151095, -101.697605),
 (39, '[Cierre: 01:49 p.m. por Alan Adair Fernandez Perez] Entregado con jesse no estaba jesse, pero se lo entregué a su asistente.' || E'\n' || '📍 Ubicación de cierre (±3 m): https://maps.google.com/?q=21.155153,-101.705237', 21.155153, -101.705237);
UPDATE activities a
   SET notes = replace(a.notes, '[Sistema]: Restaurado como atendido.', c.nota),
       details = CASE WHEN jsonb_typeof(a.details->'log') = 'array'
                      THEN jsonb_set(a.details, '{log}', COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(a.details->'log') e
                                                                    WHERE COALESCE(e->>'id','') <> 'restaurado-' || a.id), '[]'::jsonb))
                      ELSE a.details END,
       closing_lat = c.lat, closing_lng = c.lng, updated_at = now()
  FROM cierres c
 WHERE a.id = c.id AND a.date = '2026-12-10' AND a.notes LIKE '%[Sistema]: Restaurado como atendido.%';
SELECT a.id, cl.name AS cliente, a.status, right(a.notes, 90) AS final_de_notas
  FROM activities a JOIN clients cl ON cl.id = a.partner_id
 WHERE a.id IN (39, 40, 44, 47) ORDER BY a.time, a.id;
COMMIT;
