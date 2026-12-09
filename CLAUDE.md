# Sistema de Historia Clínica — Círculo de Retirados y Pensionados de la Policía de Entre Ríos

Cliente privado real, en producción. Lo usan 3 profesionales (2 médicos y Amanda, enfermera),
todos con los mismos permisos. Requisitos: `ers-historia-clinica.md` y
`requerimientos-funcionales-no-funcionales.md`. Diseño visual: `design-system.md`.

**Este archivo tiene solo las reglas vigentes.** El porqué de cada decisión, las vueltas atrás
y las verificaciones hechas están en `docs/historial-decisiones.md`: leelo solo si vas a tocar
un tema y necesitás su contexto.

Si en la PC hay un `AGENTS.md` (de Codex, septiembre 2026), está desactualizado: describe el login
compartido con selectores "¿Quién atiende?". Ante cualquier diferencia, manda este archivo.

## Stack

- React + Vite + Tailwind v4 + **pnpm (nunca npm)**; react-router-dom (`createBrowserRouter`)
- Supabase (Postgres + Auth + Storage + RLS), plan gratuito; deploy en Vercel desde `main`
- Alias `@/` → `src/`. Páginas con `React.lazy` en `App.jsx`
- PDFs con pdfmake por `import()` dinámico (`src/lib/pdf.js` es la infraestructura común)

## Decisiones que no se cambian sin confirmar con el usuario

- **Acceso individual**: cada profesional entra con su cuenta, vinculada por
  `profesionales.auth_user_id`. **Nunca usar `session.user.id` como `profesional_id`/`usuario_id`**
  (son UUID distintos): usar `profesional.id` del `AuthContext`. La cuenta compartida vieja es
  de Amanda; no crear una cuarta cuenta. Primer ingreso exige cambiar la contraseña.
  Ver `docs/accesos-individuales.md`.
- Sesión persistente por computadora + cierre por inactividad a los 25 minutos.
- **Sin soporte offline.** La PWA (`registerType: 'prompt'`) es solo para instalar la app; nunca
  agregar `runtimeCaching` de Supabase. El aviso de actualización nunca recarga solo.
- Sistema cerrado: sin integración con obras sociales ni laboratorios.
- Sin agenda/próximos controles (RF-20) ni alerta de stock mínimo (RF-25): sacados a pedido.

## Datos — reglas

- **Tablas clínicas** (`consultas`, `antecedentes`, `patologias`, `medicacion`,
  `resultados_laboratorio`): baja lógica con `eliminado_en`/`eliminado_por` (nunca `activo`).
  Antes de cada edición o baja, insertar en `auditoria` con `registrarAuditoria()`
  (`src/lib/auditoria.js`); si falla, cortar. **Toda lectura filtra `is('eliminado_en', null)`.**
- En ediciones se conserva el autor original; la auditoría registra a quien edita.
- **`pacientes` nunca se borra**, ni lógica ni físicamente. DNI solo dígitos (`limpiarDni`).
  `capitalizarPalabras()` solo para campos de pacientes.
- Embeds con dos FK a `profesionales`: desambiguar (`profesionales!profesional_id(nombre)`,
  `profesionales!usuario_id(nombre)`).
- `antecedentes` ya no tiene tipos `patologico` ni `medicacion_cronica` (son `patologias` y
  `medicacion`). La tabla `medicacion` (habitual) ≠ campo de texto `consultas.medicacion`.
- Consulta: solo se piden Motivo, `tratamiento` (rotulado "Antecedentes/patologías") y
  Conclusión (`evolucion`). Las demás columnas siguen en la base y se muestran si tienen dato.
- Borradores de Nueva consulta en `localStorage` por profesional y paciente; se borran solo al
  guardar o descartar.
- Resaltado de color: `src/lib/resaltado.js` (6 colores, con `CHECK` en la base).

## Medicamentos y stock — reglas

- `medicamentos.activo` = baja de catálogo (no es baja clínica, sin auditoría). En la UI se llama
  **"Desactivar medicamento"** y vive en el modal Editar; el descarte de stock (`tipo: 'baja'`) se
  llama **"Descartar vencido"/"Descartar unidades"**. No volver a usar "Dar de baja" para ninguno.
- Columna `nombre` se rotula **"Marca Comercial"**. En referencias de una línea usar
  `identificarMedicamento()` (nombre + concentración), y pedir `concentracion` en los embeds.
- `movimientos_stock` (`entrada`/`salida`/`baja`) **nunca se edita ni borra**: se corrige con un
  movimiento compensatorio. Única excepción: la entrada de un lote sin salidas.
- Salida exige paciente (constraint). Las salidas usan la RPC `registrar_salida_lotes`
  (reparto entre lotes por vencimiento; ver `docs/salidas-multiples-lotes.md`).
- Lotes vencidos nunca se ofrecen para salidas. Fechas de "hoy" con `hoyLocalISO()`
  (nunca `toISOString().slice(0,10)`, corre un día en UTC-3).
- El stock se lee de las vistas `stock_por_lote` / `stock_por_medicamento`.

## UI — reglas (RNF-01 / WCAG AA)

- Un solo `.btn-primary` visible por pantalla; el resto `.btn-secondary`.
- Colores de acento (`primary`, `alert`, `success`) nunca como color de texto: usar
  `text-text-primary`. Sobre fondos de color fijo, `text-on-primary`.
- `alert` solo para alergias, errores y eliminar. Mínimo táctil 44px; texto ≥ 16px.
- Altas de la ficha del paciente en línea (recuadro punteado); ediciones en modal.
- Header con `src/components/Header.jsx` (colapsa en hamburguesa por debajo de `lg`).
- **PDFs: fechas siempre DD/MM/AAAA** con `formatFechaAR`/`formatFechaHoraAR`.

## Cambios en la base

- No tengo acceso a la base: el SQL lo corre el usuario en el SQL Editor. **Pasar el SQL como
  texto en el chat.**
- Si el código empieza a usar una columna/valor nuevo: SQL **antes** del merge. Si deja de usar
  una columna: borrarla **después** del deploy.
- Migraciones versionadas en `supabase/migrations/`.

## Flujo de Git (obligatorio)

`main` está protegida: rama nueva → commit → push → PR por la API REST de GitHub
(`gh api repos/.../pulls`; GraphQL no está disponible) → check `ci` (lint + test + build) en
verde → merge → confirmar deploy en Vercel. Un cambio no está terminado hasta el merge.
**No agregar líneas de coautoría de Claude** (`Co-Authored-By`, "Generated with Claude Code")
en commits ni PRs.

## Comandos

- `pnpm install`, `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`
- Vite lee `.env` solo al arrancar. `.env` nunca se commitea.

## Automatizaciones

- `ci.yml`: lint + test + build en cada push/PR.
- `backup-db.yml`: `pg_dump` 17 semanal a `pereyrajuanig/hc-circulo-backups` (Session pooler).
- `ping-supabase.yml`: cada 3 días contra `pacientes?select=id&limit=1`, con `apikey` +
  `Authorization` (anon key, nunca service_role).

## Preferencias del usuario

- Responder en español, corto. Usuario en Windows.
- "add md" → sumar lo nuevo a `ers-historia-clinica.md`.
- "commit" → dar el mensaje de commit resumiendo lo hecho.
- Al cerrar un tema relevante, agregar una nota breve en `docs/historial-decisiones.md`,
  no en este archivo.
