-- Agrega matrícula profesional (M.P.) y especialidad al catálogo de profesionales — dato
-- importante a mostrar en el sistema y en los PDF para imprimir (historia clínica).
-- `matricula` se guarda sin el prefijo "M.P." (solo el número, como texto): el prefijo se
-- agrega al mostrar, mismo criterio que el resto de los datos formateados de la app
-- (ver formatearMatricula en src/lib/profesionales.js).
begin;

alter table public.profesionales
  add column if not exists matricula text,
  add column if not exists especialidad text;

update public.profesionales set matricula = '7030', especialidad = 'Médico Cardiólogo'
  where id = '4fbb11b1-6dcd-4ef6-9fa3-7cbc60a1cd0b';
update public.profesionales set matricula = '7112', especialidad = 'Médica Clínica'
  where id = 'f79bdd12-3e71-4c1e-8411-d4897ff52d69';
update public.profesionales set matricula = '12879', especialidad = 'Lic. en Enfermería'
  where id = '409909fe-7e5a-4f39-8ae2-fc9767b41a83';

-- Misma función de siempre, solo se amplía lo que devuelve (ver
-- 202610190003_password_primer_ingreso.sql para la versión anterior). Postgres no permite
-- `create or replace` cuando cambia el tipo de retorno de una función que devuelve una
-- tabla (agregar columnas al `returns table` cuenta como un tipo de fila distinto) — hay
-- que borrarla primero.
drop function if exists public.identidad_profesional_actual();
create or replace function public.identidad_profesional_actual()
returns table (id uuid, nombre text, matricula text, especialidad text, debe_cambiar_password boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre::text, p.matricula::text, p.especialidad::text, p.debe_cambiar_password
  from public.profesionales p
  where p.auth_user_id = (select auth.uid()) and p.activo = true
  limit 1;
$$;
revoke all on function public.identidad_profesional_actual() from public;
grant execute on function public.identidad_profesional_actual() to authenticated;

notify pgrst, 'reload schema';
commit;
