-- Compatibilidad: filas de Producción típicas (vinos sin tipo, sesiones de
-- las tres puertas, ítems, eventos) escritas ANTES de la propuesta 7.4-B1.
-- Base DESCARTABLE (run_propuesta_7_4_b1.sh). Nunca ejecutar en una base real.
\set ON_ERROR_STOP 1
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2');
insert into public.profiles (id, nombre, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'E1', 'editor'), ('00000000-0000-0000-0000-0000000000e2', 'E2', 'viewer');
insert into public.wines (id, nombre, bodega, varietal, anada, maridaje, region, lugar, user_id) values
  ('30000000-0000-4000-8000-000000000001', 'Compat Malbec', 'Bodega C', 'Malbec', 2020, 'Carnes', 'Mendoza', 'Luján', '00000000-0000-0000-0000-0000000000e1'),
  ('30000000-0000-4000-8000-000000000002', 'Compat Blanco', null, 'Chardonnay', null, null, null, null, '00000000-0000-0000-0000-0000000000e1'),
  ('30000000-0000-4000-8000-000000000003', 'Compat Sin Varietal', null, null, null, null, null, null, '00000000-0000-0000-0000-0000000000e1');
insert into public.recommendation_sessions (id, user_id, mode, status, context, ended_at) values
  ('40000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'cellar', 'active', '{"tanda":1,"revision":1}', null),
  ('40000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-0000000000e1', 'cellar', 'completed', '{"resultado":"sin_candidatos","motivo":"sin_stock"}', now()),
  ('40000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-0000000000e1', 'food', 'abandoned', '{}', now()),
  ('40000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-0000000000e1', 'discovery', 'error', '{}', now());
insert into public.recommendation_items (id, session_id, batch_no, position, relationship, wine_id, wine_identity) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 1, 1, 'owned', '30000000-0000-4000-8000-000000000001', '{"nombre":"Compat Malbec"}');
insert into public.recommendation_events (session_id, recommendation_item_id, event_type, payload) values
  ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'shown', '{}');
