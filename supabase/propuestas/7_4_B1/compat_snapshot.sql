-- Huella de las filas preexistentes con las columnas ANTERIORES a la
-- propuesta 7.4-B1 (sin wines.tipo). Solo lectura.
select
  (select md5(string_agg(row(id, nombre, bodega, varietal, anada, maridaje, foto_url, user_id, created_at, region, lugar)::text, '|' order by id)) || ' vinos=' || count(*) from public.wines)
  || ' ' ||
  (select md5(string_agg(row(id, user_id, mode, status, initial_input, context, context_sufficiency, questions_count, engine_version, model, started_at, ended_at)::text, '|' order by id)) || ' sesiones=' || count(*) from public.recommendation_sessions)
  || ' ' ||
  (select md5(string_agg(row(id, session_id, batch_no, position, relationship, wine_id, wine_identity, signals, created_at)::text, '|' order by id)) || ' items=' || count(*) from public.recommendation_items)
  || ' ' ||
  (select md5(string_agg(row(id, session_id, recommendation_item_id, event_type, payload, created_at)::text, '|' order by id)) || ' eventos=' || count(*) from public.recommendation_events);
