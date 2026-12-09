# Historial de decisiones — Sistema de Historia Clínica (archivo del CLAUDE.md completo hasta dic 2026)

*Las reglas vigentes están en `CLAUDE.md`. Este archivo conserva el contexto, el porqué y las vueltas atrás.*

## Contexto del proyecto

Cliente privado real (no es trabajo de facultad) — primer proyecto profesional del
desarrollador. Sistema de historia clínica para uso interno de 3 profesionales
(2 médicos + 1 enfermera) que trabajan para el Círculo. Ver `ers-historia-clinica.md`
en este mismo repo para la especificación completa de requisitos.

## Stack

- React + Vite + Tailwind v4 + pnpm (NO usar npm)
- Backend: Supabase (Postgres + Auth + Storage + RLS), plan gratuito por ahora
- Router: react-router-dom
- Alias de imports: `@/` apunta a `src/`

## Decisiones clave de diseño (no las cambies sin confirmar con el usuario)

- Los 3 usuarios tienen el mismo rol/permisos — no hay diferenciación por tipo de
  profesional. Las cuentas deben estar vinculadas a un profesional activo para acceder.
- Sesión persistente por computadora + timeout por inactividad (25 min)
- **Acceso individual por profesional** (cambio autorizado el 19/10/2026): se elige un
  nombre y se ingresa su contraseña. Son tres cuentas con los mismos permisos. El vínculo
  es `profesionales.auth_user_id`; NO se asume igualdad con `profesionales.id`, que conserva
  todas sus FK históricas. Nuevas cargas, bajas y auditoría toman al profesional de la
  sesión; no hay selectores de quién atiende/registra. En ediciones se mantiene el autor
  original, y la auditoría identifica al editor. Se muestra la sesión en todos los headers
  y Cambiar usuario respeta el aviso y borrador de consulta. El cierre es local al navegador.
  **Requiere preparación y activación de Supabase antes de darlo por desplegado**: ver
  `docs/accesos-individuales.md` y las tres migraciones de `supabase/migrations/`.
  El primer ingreso con contraseña provisoria exige una propia antes de acceder a datos.
  `identidad_profesional_actual` devuelve la identidad propia aun con el paso pendiente;
  `profesional_actual` no habilita acceso clínico hasta que Auth confirma un cambio real.
  `debe_cambiar_password` no se controla desde user_metadata ni desde el navegador.
  **Cuenta de Amanda conservada (03/11/2026)**: la cuenta que utilizaban los tres
  pertenece a la enfermera y se conserva para ella; los médicos tienen dos cuentas nuevas.
  No crear una cuarta cuenta ni retirar la de Amanda. En la pausa de activación hay que
  cerrar las sesiones compartidas en todas las computadoras. Su contraseña actual solo
  sirve como provisoria para el primer ingreso, donde elegirá una propia antes de acceder.
  El usuario decidió continuar sobre el proyecto actual, sin entorno de pruebas separado.
  Las referencias al login compartido/selectores en relatos históricos de este documento
  quedan reemplazadas por esta regla y la guía de acceso individual.
- No hay soporte offline (el cliente tiene internet estable) — **sigue así incluso
  después de agregar la PWA**: la PWA es solo para poder "instalar" la app (ícono
  propio, ventana sin barra de navegador), no para que funcione sin conexión. Ver
  sección de PWA más abajo.
- Sin integración con obra social/laboratorio (sistema cerrado)

## Modelo de datos (Supabase)

Historia clínica (`schema-historia-clinica.sql`):
- `profesionales` — catálogo con IDs históricos conservados, `activo` para baja lógica
  y `auth_user_id` único y opcional para vincular una cuenta de Supabase Auth. Se administran
  cuentas y catálogo desde Supabase, sin alta pública ni trigger de creación automática.
  Para habilitar una persona, crear su cuenta, confirmar el correo y vincular su fila
  existente. Desactivar no borra el historial. El UUID Auth nunca se envía como FK clínica.
- `pacientes` — datos completos según Ley 26.529 + práctica estándar. `sexo` (`CHECK
  constraint` a `F`/`M` — así lo anotan los médicos en papel, no es "género") y
  `grupo_sanguineo` (`CHECK constraint` a A+/A-/B+/B-/AB+/AB-/O+/O-) son selectores
  fijos en `PacienteFormModal.jsx`, no texto libre — ambos opcionales. Ver
  `src/lib/pacientes.js`:
  - `SEXOS`, `GRUPOS_SANGUINEOS` — las listas fijas de arriba.
  - `capitalizarPalabras()` — normaliza al GUARDAR (no al mostrar, mismo criterio que
    `limpiarDni`) `nombre`, `apellido`, `direccion`, `contacto_familiar`, `ocupacion` y
    `estado_civil` a "Cada Palabra Con Mayúscula Inicial". **Ámbito exclusivo de
    pacientes** — no se aplica a `profesionales` ni a `medicamentos`, no reusar ahí sin
    que te lo pidan explícitamente.
  - `formatearMayuscula()` — al revés que la de arriba: formateo de VISUALIZACIÓN (se
    aplica donde se muestra el dato, no cambia lo guardado). Se usa para `obra_social`
    en todo lugar donde se lea (sigue siendo texto libre) y por las dudas también para
    `grupo_sanguineo` (ya no hace falta desde que es un selector fijo que siempre
    guarda bien escrito, pero no molesta dejarlo por si quedó algún dato viejo de
    antes del selector).
  - `calcularEdad()` — no es una columna, se calcula al vuelo desde `fecha_nacimiento`
    donde hace falta mostrarla (ficha del paciente, listado). Antes vivía duplicada
    como función local en `HistoriaClinica.jsx`; se centralizó acá cuando `Pacientes.jsx`
    también la necesitó, para no tener dos copias de la misma cuenta.
- `antecedentes` — tabla flexible (tipo + descripción): alergia, quirurgico, familiar,
  habito, vacuna. **Ya NO incluye `patologico` ni `medicacion_cronica`** — ver
  `patologias` y `medicacion` más abajo, que los reemplazaron por completo. Tiene
  `usuario_id` (FK a `profesionales`,
  **`NOT NULL`**, agregado después de la migración inicial) — quién CARGÓ el
  antecedente. Se fija al crear desde la sesión y no se modifica al editar. La cuenta
  editora alimenta únicamente la auditoría. El mismo criterio se aplica a laboratorio,
  patologías, medicación y consultas (profesional_id conserva al responsable original).
  Como `antecedentes` ya
  tenía una FK a `profesionales` por `eliminado_por`, cualquier embed
  (`.select('*, profesionales(nombre)')`) hay que desambiguarlo con
  `profesionales!usuario_id(nombre)` — mismo gotcha ya documentado más abajo para
  `consultas.eliminado_por`. `HistoriaClinica.jsx` muestra "Cargado por {nombre}" debajo
  de la descripción de cada antecedente (mismo criterio visual que "Atendió:" en
  `ConsultaCard`, adaptado al formato de lista compacta de esta sección).
- `patologias` — diagnósticos ACTIVOS del paciente (lo que tiene HOY, controlado o
  no — ej. "Diabetes tipo 2", "Hipertensión arterial"), a diferencia de
  `antecedentes` que es historia PASADA (alergias, cirugías previas, hábitos,
  vacunas). Reemplaza por completo al tipo `patologico` que existía antes en
  `antecedentes` — el único caso real que estaba cargado así se migró a esta tabla
  y `patologico` se sacó de `TIPOS_ANTECEDENTE` (`src/lib/antecedentes.js`) y del
  `CHECK constraint` de `antecedentes.tipo` en la base. De ahora en más, `patologias`
  es el único lugar donde cargar esto.

  Columnas: `paciente_id` (FK, `ON DELETE CASCADE` — distinto del resto de las
  tablas clínicas, que no tienen cascada porque un paciente nunca se borra; acá no
  cambia nada en la práctica por la misma razón, pero ojo si en algún momento
  cambia esa regla), `nombre` (texto libre — los diagnósticos son demasiado
  variados para un selector fijo), `estado` (`CHECK constraint patologias_estado_check`
  a exactamente `Activa`/`Controlada`/`Resuelta` — ver `ESTADOS_PATOLOGIA` en
  `src/lib/patologias.js`, tiene que matchear ese string carácter por carácter),
  `fecha_diagnostico` (date, opcional), `observaciones` (texto, opcional),
  `usuario_id` (FK a `profesionales`, **obligatorio**, se fija desde la sesión al crear
  y conserva al autor original al editar; la auditoría registra a quien modifica), `eliminado_en`/`eliminado_por`
  (mismo patrón de baja lógica que `antecedentes`/`consultas`/
  `resultados_laboratorio`, con auditoría — ver "CRUD de las tablas clínicas" más
  abajo, `patologias` sigue exactamente esa misma regla).

  `src/lib/patologias.js`: `ESTADOS_PATOLOGIA` (la lista fija de arriba),
  `ordenarPatologias()` — agrupa Activa primero / Resuelta al final (prioridad
  explícita, no alfabética — aunque alfabéticamente ya darían ese orden, no hay
  que depender de esa coincidencia si se agrega un estado nuevo) y alfabético por
  `nombre` adentro de cada grupo, `claseEstadoPatologia()` — clases de Tailwind
  para la badge de estado en `HistoriaClinica.jsx`: Activa usa `primary` (no
  `alert`, reservado para el cartel de alergias, para no competir con esa señal),
  Controlada es neutra (mismo patrón que la badge de tipo de antecedente),
  Resuelta va apagada (sin fondo/borde de color, `text-text-secondary`) — así se
  distingue qué está vigente hoy sin leer cada fila.

  `PatologiaEntryForm.jsx` (alta y edición, "+ Agregar patología"/"Editar" en
  `HistoriaClinica.jsx`) es estructuralmente más parecido a `ConsultaEntryForm.jsx`
  (en su modo edición, que sigue siendo modal) que a `AntecedenteEntryForm.jsx`,
  justamente por el selector de profesional
  siempre visible (obligatorio por `usuario_id NOT NULL`) — incluye la misma
  lógica de agregar igual a la lista un profesional ya dado de baja si la
  patología que se edita fue cargada por esa persona (no falsear quién la cargó
  realmente).
- `medicacion` — medicación HABITUAL/VIGENTE del paciente (ej. "Losartán 50mg cada
  12hs"), reemplaza por completo al tipo `medicacion_cronica` que existía antes en
  `antecedentes` (mismo trato que `patologico` → `patologias`). **No confundir con
  el campo de texto libre `medicacion` de `consultas`** — ese es otra cosa, no se
  toca: es lo que se indicó puntualmente en esa visita (histórico, una entrada por
  consulta), mientras que la tabla `medicacion` es la lista viva de qué toma el
  paciente hoy. Los dos pueden decir lo mismo o no — no hay ninguna sincronización
  automática entre ambos.

  Columnas: `paciente_id` (FK, `ON DELETE CASCADE`, igual que `patologias`),
  `nombre` (texto libre), `dosis` (texto libre, opcional, ej. "50mg cada 12hs" —
  separado de `nombre` a propósito), `estado` (`CHECK constraint
  medicacion_estado_check` a exactamente `Activa`/`Suspendida`), `fecha_inicio`
  (date, opcional), `fecha_fin` (date, opcional), `usuario_id` (FK a
  `profesionales`, obligatorio), `observaciones` (texto, existe en la base pero
  nunca se expuso en ningún formulario), `eliminado_en`/`eliminado_por` (mismo
  patrón de baja lógica que el resto — ver "CRUD de las tablas clínicas" más
  abajo, aunque hoy no hay ningún botón de la UI que la dispare para esta tabla en
  particular, ver el punto siguiente).

  **Ya NO hay una sección "Medicación habitual" con alta/edición/baja propia, ni
  `MedicacionEntryForm.jsx`, ni `src/lib/medicacion.js`** (pedido explícito del
  cliente: "sacar la sección de medicación actual, solo dejar la alerta arriba
  junto con patologías") — los tres se borraron del todo, no quedaron a medio
  usar. Esto es la tercera vuelta sobre esta tabla en la misma sesión de trabajo,
  después de simplificar sus formularios a Nombre+Dosis (ver el punto siguiente)
  — al sacarles Estado/Fecha de inicio a los dos lugares que pedían esos campos,
  ya no quedaba nada que "editar" desde una sección dedicada, así que se sacó la
  sección entera en vez de dejarla con botones que no hacían nada útil.

  Lo que queda, después de este cambio:
  - **Visualización**: la medicación ACTIVA (junto con patologías/antecedentes
    resaltados) sigue viéndose en el panel resumen de arriba de la ficha del
    paciente, en `HistoriaClinica.jsx` — puramente de lectura, sin botones. Es
    el ÚNICO lugar de la ficha donde se ve la medicación habitual; ya no hay
    ninguna lista aparte más abajo en la página.
  - **Alta, único camino posible**: el apartado colapsable "+ Agregar a
    medicación habitual" dentro de `ConsultaEntryForm.jsx` (mismo patrón visual
    que "+ Agregar medicamento nuevo" en `EntradaStockModal.jsx`,
    `agregandoMedicacion` en el estado, agrupado al lado de "+ Agregar signos
    vitales" — ver el detalle completo en "Estado actual del desarrollo" más
    abajo), reducido a **solo Nombre y Dosis** (pedido explícito del cliente).
    `estado: 'Activa'` queda fijo en el código (no se pide más), y
    `fecha_inicio`/`fecha_fin` quedan sin usar desde el alta (columnas
    disponibles en la base por si hace falta poblarlas a mano alguna vez, pero
    ningún formulario las pide). Reusa el `profesionalId` ya elegido en "¿Quién
    atiende?" — no pide selector aparte. El insert a `medicacion` sigue yendo
    ANTES que el guardado de la consulta (sin FK entre las dos tablas, pero si
    el insert de medicación falla se corta ahí, sin tocar la consulta todavía),
    y ahora además devuelve la fila insertada (`.select().single()`) para que
    `HistoriaClinica.jsx` pueda sumarla al estado en memoria sin recargar la
    página — antes de este cambio esto no hacía falta porque la sección
    dedicada de abajo se refrescaba sola al volver a cargar la ficha; ahora que
    el panel resumen de arriba es la única vista, sin este paso quedaba
    desactualizado hasta el próximo refresh.
  - **Edición y baja lógica, reintroducidas después — historia de una vuelta
    atrás parcial**: la versión inmediatamente anterior de este documento decía
    que `medicacion` no se podía editar ni eliminar desde la UI (una excepción
    real a la regla general de "CRUD de las tablas clínicas"). Duró poco: el
    cliente pidió poder corregir o sacar una medicación cargada por error
    ("¿cómo se puede hacer?") — se le propuso agregar Editar/Eliminar
    directamente en cada línea del panel "Medicación actual" (ver
    "Visualización" arriba), sin volver a exponer "Estado" (si una medicación
    deja de tomarse, se elimina en vez de marcarla "Suspendida" — ver el punto
    de abajo). Nuevo componente, `EditarMedicacionModal.jsx` — modal-only (no
    dual-mode como `AntecedenteEntryForm.jsx`/`PatologiaEntryForm.jsx`, no
    hace falta: la ÚNICA alta sigue siendo el quick-add de
    `ConsultaEntryForm.jsx`, este componente es puramente de edición, mismo
    criterio que `EditarResultadoLaboratorioModal.jsx`) con selector "¿Quién
    edita?" + Nombre + Dosis — **sin Estado ni fechas**, mismo criterio
    minimalista que el alta. El `UPDATE` solo manda `nombre`/`dosis`, dejando
    `estado`/`fecha_inicio`/`fecha_fin` sin tocar (se mantienen con lo que ya
    tenían). "Eliminar" reutiliza `ConfirmarConProfesionalModal.jsx` +
    `eliminado_en`/`eliminado_por` + `registrarAuditoria()`, exactamente el
    mismo patrón que las otras cuatro tablas — con esto, `medicacion` vuelve a
    seguir de lleno la regla general de "CRUD de las tablas clínicas" más
    abajo (la nota de que era una excepción quedó obsoleta con este cambio).

    **Sin "Suspendida" como estado intermedio, a propósito**: al no
    reintroducir el selector de Estado, la única forma de sacar una
    medicación de "Medicación actual" es "Eliminar" (baja lógica) — deja de
    verse en el panel pero el registro se conserva igual que el resto de la
    normativa de historia clínica. Se evaluó explícitamente la alternativa
    (traer de vuelta Activa/Suspendida) y el cliente prefirió el criterio más
    simple.

    **Verificado en el navegador, sin escribir contra datos reales**: se
    confirmó con Playwright temporal (contra un paciente real con medicación
    activa cargada, sin guardar ni confirmar nada) que los links "Editar"/
    "Eliminar" aparecen en cada línea, que el modal de edición muestra
    Nombre/Dosis/¿Quién edita? sin ningún campo de Estado, y que el modal de
    confirmación de "Eliminar medicación" abre correctamente — sin errores de
    consola.
  - **La consulta deja una nota de lo que se agregó, pedido explícito del
    cliente** ("si es para agregar una nueva medicación... sale la consulta
    sola y no dice qué fue"): al usar el quick-add, `ConsultaEntryForm.jsx`
    reusa el campo de texto libre `medicacion` DE LA CONSULTA (el mismo que ya
    existía, histórico, que `CAMPOS_CONSULTA` en `HistoriaClinica.jsx` sigue
    mostrando en `ConsultaCard`) para dejar un texto tipo "Losartán 50mg cada
    12hs (agregado a medicación habitual)". No crea ninguna relación en la
    base con la fila insertada en `medicacion` (sigue sin haber FK entre las
    dos tablas) — es solo una nota de texto en la consulta, para que no quede
    "sola" sin decir qué se cargó. Si la consulta que se edita ya tenía algo
    en ese campo (una consulta vieja, de antes de que se sacara del
    formulario activo), se concatena con ` · ` en vez de pisarlo.
- `consultas` — núcleo del sistema, incluye signos vitales como columnas directas
  (siempre van pegados a una consulta, nunca sueltos). El campo `medicacion` (texto
  libre) es lo que se indicó en esa visita puntual — ver la aclaración de arriba en
  `medicacion` (la tabla) sobre por qué son dos cosas distintas sin sincronización
  automática entre sí.
- `documentos` — adjuntos opcionales por consulta
- `resultados_laboratorio` — tipo_examen (con `CHECK constraint` a una lista fija de
  22 valores, ver `src/lib/laboratorio.js`) + resultado (texto) + fecha

Medicamentos y stock (`migracion-02-medicamentos-stock.sql`, RF-21 a RF-26):
- `medicamentos` — catálogo (nombre, `droga` opcional — texto libre, el principio
  activo/genérico, ej. "Ibuprofeno", distinto de `nombre` que es la marca comercial
  del producto —, presentación, concentración, `activo` boolean default true — baja
  lógica). **Ya NO tiene `stock_minimo`** — pedido explícito del cliente: en la
  práctica nunca varió de un medicamento a otro, así que se sacó la columna y el
  campo del formulario (`MedicamentoFormModal.jsx` y el alta inline de
  `EntradaStockModal.jsx`), y la alerta de stock bajo (RF-25, ver más abajo) pasó a
  usar un único valor fijo para todos — `STOCK_MINIMO = 10` en
  `src/lib/medicamentos.js`, definido una sola vez en el código, no en la base.
  **Orden de despliegue, al revés del criterio ya documentado para la columna
  `color` de antecedentes/patologías**: ahí el código empezaba a MANDAR una columna
  nueva, así que el `ALTER TABLE` tenía que correr ANTES del merge. Acá es lo
  opuesto — el código deja de LEER una columna existente, así que primero se
  mergea/despliega este cambio (con `STOCK_MINIMO` fijo, sin pedir `stock_minimo`
  en ningún `select`/`insert`/`update`) y **recién después**, ya confirmado el
  deploy en Vercel, el usuario corre a mano en el SQL Editor de Supabase:
  ```sql
  alter table medicamentos drop column stock_minimo;
  ```
  Si se hiciera al revés (borrar la columna antes de que el código nuevo esté en
  producción), el código VIEJO todavía desplegado (que sigue pidiendo
  `stock_minimo` en sus `select`) rompería con "column does not exist" hasta que
  el deploy nuevo termine de propagarse. No tengo acceso a la base — lo corre el
  usuario, mismo patrón que el resto de las migraciones ad-hoc de este proyecto.

  **Nota posterior: la alerta de stock bajo (RF-25) en sí se terminó sacando
  por completo, `STOCK_MINIMO` incluido** — un umbral único de 10 para todo el
  catálogo resultó ser el problema real, no solo su presentación como cartel
  (varios medicamentos manejan un stock normal por debajo de esa cifra). Ver
  "Estado actual del desarrollo" → "Medicamentos y stock" más abajo para el
  detalle completo de qué se sacó.
  No tiene `unidad_medida`: se sacó por
  redundante con `presentacion` (si la presentación es "comprimidos", la unidad
  para contar stock ya es obvia). `presentacion` es un selector fijo (Comprimidos,
  Cápsulas, Jarabe, Ampolla/Inyectable, Crema/Pomada, Gotas, Supositorio, Parche,
  Combinado (comprimidos + cápsulas), Otra) para evitar variantes por tipeo libre;
  si se elige "Otra", el detalle real va en `presentacion_detalle` (obligatorio en
  ese caso por el `CHECK constraint otra_requiere_detalle`). Ver
  `src/lib/medicamentos.js` (`PRESENTACIONES`, `formatearPresentacion` — resuelve
  "Otra" al detalle en cualquier lugar donde se muestre, `mensajeErrorMedicamento`
  — traduce el error crudo de la constraint a un mensaje legible).

  **"Combinado (comprimidos + cápsulas)"** (agregado a pedido del cliente): cubre
  productos que se venden en un solo envase con dos formas farmacéuticas distintas
  adentro (ej. comprimidos de un principio activo + cápsulas de otro, para tomar
  juntos como una sola dosis diaria). Sigue siendo UN SOLO medicamento — una fila
  de catálogo, un stock, sus lotes, su vencimiento — igual que cualquier otra
  presentación; no hay ninguna relación entre dos medicamentos ni lógica especial
  en ningún lado del código más allá de esta opción en el `<select>`, porque
  `presentacion` es puramente descriptivo (no hay ningún cálculo de stock que
  dependa de su valor). El `CHECK constraint` de la base que valida los valores
  permitidos de `presentacion` ya se actualizó a mano en el SQL Editor (el usuario
  lo hizo, no yo) — si se agrega otra opción fija en el futuro, hay que
  actualizarlo ahí también, además de `PRESENTACIONES`. El nombre solo no
  identifica un medicamento sin ambigüedad
  (puede haber "Paracetamol 500mg" y "Paracetamol 1g"), así que en TODO lugar que
  muestre o liste un medicamento puntual en una sola línea (selectores de
  entrada/salida, historial de movimientos, alertas de stock bajo/vencimiento,
  confirmaciones, "Lotes de...") se usa `identificarMedicamento()` de
  `src/lib/medicamentos.js` (nombre + concentración), nunca `medicamento.nombre`
  solo. Cualquier query de Supabase que traiga un medicamento embebido (ej.
  `lotes!inner(..., medicamentos(nombre))`) tiene que pedir también
  `concentracion` en el mismo `select`, si no el dato ni siquiera llega para
  poder mostrarlo.

  **Excepción a propósito, no una violación de la regla de arriba**: la tabla de
  `/medicamentos` (`Medicamentos.jsx`) muestra "Marca Comercial" y "Concentración"
  como columnas SEPARADAS (`m.nombre` y `m.concentracion` crudos, sin pasar por
  `identificarMedicamento()`) — pedido explícito para que la concentración no
  quede pegada al nombre. Sigue sin ambigüedad porque las dos columnas están en
  la misma fila, visibles juntas; la regla de "nunca nombre solo" es sobre
  referencias de una sola línea (un `<option>`, un ítem de lista, un mensaje de
  confirmación) donde no hay una segunda columna al lado que aporte el dato. El
  resto de usos de `identificarMedicamento()` en `Medicamentos.jsx` (los dos
  carteles de alerta, el `confirm()` de dar de baja, el título de "Ver lotes de
  ...") siguen combinados, porque esos sí son de una sola línea. Mismo criterio
  en la tabla de `HistorialMovimientos.jsx` ("Marca Comercial" +
  "Concentración" separadas ahí también) — el filtro de medicamento de esa misma
  pantalla (el `<select>` de arriba de la tabla) sigue usando
  `identificarMedicamento()` combinado, porque un `<option>` es justo el caso de
  "una sola línea" que la excepción no cubre.

  **Ojo con el campo `nombre` en la UI**: la columna sigue llamándose `nombre` en
  la base (no se migró, para no tocar todas las queries/identificarMedicamento que
  ya dependen de ese nombre de columna), pero en TODOS los formularios se muestra
  con la etiqueta "Marca Comercial" (`MedicamentoFormModal.jsx` y el bloque de
  alta inline de `EntradaStockModal.jsx`) — si se agrega un formulario nuevo que
  toque este campo, usar esa misma etiqueta, no "Nombre" a secas.
  `droga text` se agregó suelto (`alter table medicamentos add column droga text;`,
  corrido a mano en el SQL Editor, no versionado — igual que el resto de las
  migraciones de este proyecto).
- `lotes` — un lote por ingreso, con su propia fecha_vencimiento
- `movimientos_stock` — única fuente de verdad del stock (tipo entrada/salida/
  **baja** — este tercero agregado después, ver el punto siguiente —, cantidad,
  usuario_id, paciente_id obligatorio en salidas por constraint de base,
  consulta_id opcional). El stock nunca se edita directo, solo se calcula.
- Vistas `stock_por_lote` y `stock_por_medicamento` — stock actual calculado a
  partir de los movimientos, usadas para leer (nunca para escribir).
  `stock_por_lote` calcula `stock_actual` con
  `sum(case when tipo = 'entrada' then cantidad else -cantidad end)` — un
  `ELSE`, no un `WHEN tipo = 'salida'` explícito, así que cualquier tipo nuevo
  que no sea `'entrada'` resta automáticamente sin tener que tocar la vista
  (confirmado al agregar `'baja'`, ver el punto siguiente).

  **Tercer tipo `'baja'`, agregado a pedido del cliente para poder sacar del
  stock unidades vencidas/dañadas sin fingir una entrega a un paciente real**:
  antes de esto, la única forma de descontar stock era una "salida" — que
  por constraint (`salida_requiere_paciente`) exige un paciente real —, así
  que no había manera correcta de reflejar "esto se tiró/venció" en el
  sistema. Dos `ALTER TABLE` corridos a mano en el SQL Editor (no
  versionados, mismo criterio que el resto de las migraciones ad-hoc de este
  proyecto) — **corridos ANTES de mergear el código**, porque el código nuevo
  empieza a insertar filas con `tipo: 'baja'` apenas se despliega:
  ```sql
  alter table movimientos_stock drop constraint movimientos_stock_tipo_check;
  alter table movimientos_stock add constraint movimientos_stock_tipo_check
    check (tipo = ANY (ARRAY['entrada'::text, 'salida'::text, 'baja'::text]));

  alter table movimientos_stock drop constraint salida_requiere_paciente;
  alter table movimientos_stock add constraint salida_requiere_paciente
    check (((tipo = 'salida'::text) AND (paciente_id IS NOT NULL)) OR (tipo = 'entrada'::text) OR (tipo = 'baja'::text));
  ```
  **El segundo `ALTER` es el que de verdad importa acá, no el primero** — el
  constraint `salida_requiere_paciente` original era
  `(tipo='salida' AND paciente_id IS NOT NULL) OR (tipo='entrada')`, un `OR`
  de solo dos casos: cualquier fila que no fuera "salida con paciente" ni
  "entrada" (como una `baja` sin paciente) violaba el constraint igual,
  aunque el `tipo` en sí ya estuviera permitido por el otro `CHECK`. Se
  confirmó la definición exacta de los dos constraints y de las dos vistas
  con `pg_get_constraintdef`/`pg_get_viewdef` antes de escribir este `ALTER`
  — no se adivinó la sintaxis, dado el riesgo de romper el cálculo de stock
  de toda la app si el `CHECK` quedaba mal.

  `DarDeBajaLoteModal.jsx` (botón "Dar de baja stock" en `LotesMedicamentoModal.jsx`
  — nombre elegido a propósito distinto de "Dar de baja" a secas, que ya es el
  texto del botón que desactiva un medicamento ENTERO del catálogo en
  `Medicamentos.jsx`/`MedicamentosInactivos.jsx`, una acción completamente
  distinta): disponible para cualquier lote con `stock_actual > 0`, **sin
  importar si tiene salidas registradas** — a diferencia de Editar/Eliminar,
  que si se bloquean con salidas (dar de baja el stock remanente es una
  acción distinta e independiente de esa regla). Pide profesional (¿quién da
  de baja?) y motivo (obligatorio — es la única explicación de qué pasó con
  esas unidades, no hay paciente/consulta que den contexto como en una
  salida), precarga la cantidad con el `stock_actual` del lote y el motivo
  con "Vencido" si `loteVencido()` da `true` (queda editable por si es por
  otra razón — dañado, roto, etc.). Inserta un `movimientos_stock` con
  `tipo: 'baja'`, `paciente_id: null`, sin exigir DNI.

  `etiquetaTipoMovimiento()` (`src/lib/stock.js`) centraliza el
  `'Entrada'/'Salida'/'Baja'` que antes se repetía como
  `tipo === 'entrada' ? 'Entrada' : 'Salida'` en tres lugares
  (`HistorialMovimientos.jsx`, `CorregirMovimientoModal.jsx`,
  `pdfExportMedicamentos.js`) — ese ternario de dos ramas etiquetaba mal una
  baja como "Salida". `conSaldoPorMedicamento()` (`HistorialMovimientos.jsx`)
  no necesitó ningún cambio — ya restaba con un `else` genérico, igual que la
  vista. **`ConsumoDelMes.jsx` y el ranking de consumo del PDF general
  (`pdfExportMedicamentos.js`) tampoco necesitaron cambios**, y esto fue
  deliberado al elegir un tipo nuevo en vez de reusar `'salida'` con paciente
  `null`: los dos ya filtran/suman específicamente `tipo === 'salida'`, así
  que una `baja` quedó afuera de esas estadísticas de consumo sin tocar nada
  — si en cambio se hubiera reusado `'salida'` con paciente nulo, una baja se
  hubiera contado como si fuera una entrega real a un paciente en esos dos
  reportes.

  `CorregirMovimientoModal.jsx` tampoco necesitó cambios de lógica (solo el
  label, ver arriba): `tipoCompensatorio = tipo === 'entrada' ? 'salida' :
  'entrada'` ya trata cualquier `baja` como si fuera una `salida` a los
  efectos de la corrección (compensa con una entrada simple, sin paciente) —
  exactamente el comportamiento correcto, sin ningún caso especial.

  **Verificado en el navegador contra un caso real** (Playwright temporal,
  cuenta institucional real — con confirmación explícita del cliente antes de
  enviar el formulario, porque a diferencia del resto de las verificaciones
  de esta sesión, este submit sí modifica datos reales): se dio de baja el
  lote 00138 de IXACOR 10 MGR (el mismo caso vencido de la auditoría de
  arriba, 27 unidades) y se confirmó que (a) el `INSERT` se aceptó sin error
  de constraint, (b) el lote pasó a stock 0 y el botón "Dar de baja stock"
  desapareció de esa fila (ya no queda nada para dar de baja), (c) IXACOR
  dejó de aparecer en el cartel "Lotes vencidos" de `/medicamentos`, y (d)
  el historial de movimientos muestra la fila nueva con tipo "Baja", cantidad
  27, saldo 0, el profesional elegido y motivo "Vencido" — sin errores de
  consola en ningún paso.

### Reglas de CRUD de Medicamentos y stock (no son parejas entre tablas)

- **`medicamentos`**: alta y edición normales. "Eliminar" en la UI **nunca hace
  `DELETE`** — hace `update activo = false` (dar de baja). Un medicamento inactivo:
  no aparece en el selector de `EntradaStockModal` (no se le repone stock) ni en el
  listado principal de `/medicamentos` (`handleDarDeBaja` en `Medicamentos.jsx`,
  filtra por `medicamentosActivos`), pero sí sigue apareciendo en `SalidaStockModal`
  (por si queda stock remanente para administrar) y no se excluye del historial.
  **Vive en una pantalla aparte**: `/medicamentos/inactivos`
  (`MedicamentosInactivos.jsx`, link "Medicamentos dados de baja" en las acciones
  del header de `/medicamentos`) — antes se mostraba mezclado en la tabla principal
  con una etiqueta "(dado de baja)", pero eso ensuciaba el listado del día a día
  (pedido explícito del cliente). Esa pantalla trae su propio fetch filtrando
  `eq('activo', false)`, y tiene las mismas acciones "Editar"/"Ver lotes" que la
  tabla principal (un medicamento inactivo no pierde acceso a su historial) más
  "Reactivar" (`handleReactivar`, `update activo = true`, saca la fila de la lista
  al instante). `MedicamentoFormModal` no tiene ningún campo para tocar `activo`
  directamente — activar/desactivar es siempre por estos botones dedicados, nunca
  desde el formulario de edición.
- **`lotes`**: editar o eliminar un lote **solo está permitido si no tiene ninguna
  `salida` en `movimientos_stock`** — OJO, no "ningún movimiento": `EntradaStockModal`
  siempre crea el lote junto con su movimiento tipo 'entrada' en el mismo paso, así
  que todo lote tiene como mínimo ese movimiento inicial. Ese movimiento de entrada
  no cuenta como "uso" — lo que bloquea editar/borrar es que ya se le haya sacado
  algo (una salida). Ver `LotesMedicamentoModal.jsx` (accesible con "Ver lotes"
  desde el listado de medicamentos), que consulta `movimientos_stock` filtrando
  `tipo = 'salida'`. El borrado ahí es físico (`DELETE`) y por el `ON DELETE CASCADE`
  de la base se lleva puesto también el movimiento de entrada — correcto, porque
  borrar un lote sin salidas es deshacer una carga entera por error, no editar un
  registro contable real.

  **Corregir la CANTIDAD de un lote sin salidas, sin tener que borrarlo entero —
  pedido explícito del cliente ("un médico cargó mal una cantidad")**: antes,
  "Editar lote" (`LoteFormModal.jsx`) solo dejaba tocar número de lote y fecha de
  vencimiento, porque `cantidad` no es una columna de `lotes` — vive en la fila de
  `movimientos_stock` de tipo `entrada` que se crea junto con el lote. La única
  forma de corregir una cantidad mal cargada era el camino "pesado": ir a "Ver
  lotes", eliminar el lote entero (con su movimiento), y volver a cargarlo desde
  cero con "+ Nuevo medicamento". Se agregó un campo "Cantidad" directo en
  "Editar lote" — mismo gate que ya usan "Editar"/"Eliminar" (`!tieneSalidas`),
  `LotesMedicamentoModal.jsx` ahora también trae, junto con las salidas por lote,
  la fila de `movimientos_stock` de tipo `entrada` de cada lote (`entradaPorLote`,
  un `Map` — se asume una sola entrada por lote, cierto siempre porque
  `EntradaStockModal.jsx` las crea juntas en el mismo submit) para poder
  identificar qué fila corregir.

  **Por qué esto NO viola la regla de "movimientos_stock nunca se edita" de más
  abajo, es la MISMA excepción que ya existía, aplicada más quirúrgico**: al
  guardar, si la cantidad cambió, `LoteFormModal.jsx` nunca hace un `UPDATE`
  sobre la fila de `movimientos_stock` — borra la fila de entrada original
  (`DELETE .eq('id', entradaMovimiento.id)`) y registra una nueva en su lugar
  (`motivo: 'Corrección de cantidad cargada por error'`, `fecha` de ahora, no la
  original). Es el mismo criterio que ya justifica el `DELETE` físico de
  "Eliminar lote" (un lote sin salidas todavía no es un hecho contable real) —
  solo que acá se conserva el `lote_id` y sus otros campos en vez de descartar
  todo. Pide un profesional nuevo ("¿Quién corrige la cantidad?") **solo si la
  cantidad realmente cambió** — si el usuario entra a "Editar lote" únicamente
  para arreglar la fecha o el número, no hay ningún selector de más ni fricción
  extra. **Riesgo aceptado, mismo perfil que el resto de esta app**: el
  `DELETE` y el `INSERT` son dos llamadas separadas, no una transacción — si el
  `DELETE` tiene éxito y el `INSERT` falla (ej. corte de red), el lote queda sin
  ningún movimiento de entrada hasta volver a intentarlo; mismo tipo de riesgo
  ya aceptado en otros flujos multi-paso de este proyecto (ver
  `EntradaStockModal.jsx`, que tampoco es atómico entre medicamento/lote/
  movimiento).

- **`movimientos_stock`**: **nunca se edita ni se borra desde la UI, bajo ningún
  caso** — es un libro contable, no un dato editable (con la única excepción de
  arriba: la fila de entrada de un lote SIN salidas, que todavía no es un hecho
  contable real). Vale igual para las tres `tipo` posibles (`entrada`/`salida`/
  `baja` — ver el modelo de datos más arriba para el porqué de la tercera) —
  una `baja` se corrige con una entrada compensatoria, nunca editándola o
  borrándola directo, mismo criterio que una salida. `HistorialMovimientos.jsx`
  (`/medicamentos/historial`, botón "Historial de movimientos" en el header de
  `/medicamentos`, al lado del título, con el mismo estilo que el botón
  "Medicamentos" del header de Pacientes; es una vista **global** de todos los
  medicamentos, no una pantalla colgada de cada uno) es de solo lectura en el
  sentido de que nunca se edita/borra una fila existente, pero cada fila tiene un
  link "Corregir este movimiento" que abre `CorregirMovimientoModal.jsx` y
  registra el movimiento nuevo compensatorio — nunca toca el original.

  **Cómo decide qué pedir la corrección**: si el movimiento original es
  `entrada`, la compensación es una `salida` (y viceversa), siempre sobre el
  MISMO `lote_id` — no tiene sentido "corregir" creando un lote nuevo, así que
  este modal inserta directo en `movimientos_stock` en vez de reusar
  `EntradaStockModal`/`SalidaStockModal` (que siempre crean un lote nuevo o
  sugieren por FEFO entre todos los lotes, ninguna de las dos cosas sirve acá). Cantidad
  y motivo salen pre-completados (motivo con fecha y tipo del movimiento
  original), editables por si la corrección es parcial.

  **Limitación real de la base, no un bug**: como toda `salida` exige
  `paciente_id` (constraint `salida_requiere_paciente`, RF-24), corregir una
  `entrada` con exceso de carga (que necesita una `salida` compensatoria) exige
  elegir profesional y paciente igual que una salida real — aunque la
  corrección no sea una administración real a ese paciente. No hay forma de
  registrar una salida "sin paciente" con el esquema actual. El caso que sí
  queda limpio (sin este problema) es el que da el ejemplo de la normativa:
  corregir una salida con exceso, compensando con una entrada simple (sin
  paciente).

### Affordance de botones (RNF-01)

Ningún botón puede quedar sin fondo sólido ni borde — para usuarios grandes poco
familiarizados con la tecnología, un elemento sin color no se lee como "clickeable".
Reglas fijadas en `design-system.md` y aplicadas en `src/index.css`:
- `.btn-primary` — fondo `primary` (celeste pastel), texto **`text-on-primary`**
  (oscuro, **no blanco**: el celeste es demasiado claro para sostener blanco con
  contraste suficiente, da ~1.9:1 — con texto oscuro sube a ~6.5:1). Como mucho
  uno visible por pantalla. En Historia Clínica, "Editar", "+ Agregar antecedente"
  y "+ Cargar resultados" bajaron a `.btn-secondary` (antes usaban `bg-primary
  text-accent-marino`, el mismo fondo que pasó a tener el botón primario real —
  compartir fondo diluía cuál era LA acción principal de la pantalla). El único
  primario de esa pantalla es "+ Nueva consulta".
  **Ojo con `text-on-primary` vs `text-primary`/`text-text-primary`**: son cosas
  distintas. `text-on-primary` es un token nuevo en `src/index.css`
  (`--color-on-primary: #33363a`) que **no se redefine en modo oscuro a
  propósito** — queda fijo. Se necesitó porque `primary` (el fondo del botón) es
  un celeste pastel *claro en ambos temas* (`#9DC2DE` claro / `#A8D4EF` oscuro),
  pero `text-primary`/`text-text-primary` sí se invierte por tema (para
  contrastar contra el FONDO DE PÁGINA, que sí cambia de claro a oscuro) — en modo
  oscuro pasa a ser casi blanco (`#ECEDEE`), y blanco casi-blanco sobre celeste
  pastel da ~1.34:1, prácticamente invisible. Si `.btn-primary` hubiera seguido
  usando `text-text-primary` en vez de crear `text-on-primary`, el texto del
  botón principal desaparecía en modo oscuro (bug real, reportado y corregido).
  Regla general: cualquier texto que vaya **encima de un fondo de color fijo**
  (no del fondo de página) necesita un token de texto que tampoco cambie con el
  tema — no asumir que `text-text-primary`/`text-text-secondary` sirven ahí solo
  porque sirven sobre `background`/`surface`.
- `.btn-secondary` — incluye `border border-border` y fondo sólido `bg-border/70`
  en la clase base (antes no tenía ni borde ni fondo por defecto, así que varios
  "Cancelar"/"Volver" quedaban invisibles). Texto siempre `text-text-primary`
  (no `text-text-secondary`: sobre el fondo `bg-border/70` da ~4.23:1, por debajo
  del mínimo AA). Hover pasa a `bg-border` sin opacidad. No agregar `border`/`bg-`/
  color de texto de nuevo en el className de cada botón, ya está en la clase base.
- Botón de alerta/eliminar — `alert` reservado a borde/ícono/fondo suave (10%
  opacidad), nunca sólido con texto blanco encima (ver regla de contraste abajo).
  "Cerrar sesión" (excepción histórica documentada, pedido explícito del cliente
  para que se distinga del resto) pasó de fondo `alert` sólido + texto blanco
  (~2.76:1, no cumplía) a `bg-alert/10 border border-alert text-text-primary` —
  mismo patrón que el cartel de alergias.
- Los links de acción dentro de filas de tabla ("Editar", "Ver lotes", "+ Adjuntar")
  quedan **fuera** de la regla de fondo a propósito: usan texto subrayado
  (`underline`), no fondo — es el patrón de "link inline" ya establecido, distinto
  de un botón de toolbar, y ponerles fondo sólido a todos saturaría visualmente una
  tabla con varias acciones por fila. Los de "Eliminar"/"Dar de baja" pasaron de
  `text-alert` (no cumplía contraste) a `text-text-primary underline` (subrayado
  siempre visible, no solo en hover, para no perder del todo la señal de que es
  una acción distinta a "Editar").

### Contraste de color de texto (WCAG AA)

Regla no negociable, ver principio 5 de `design-system.md`: **los colores de
acento (`primary`, `alert`, `success`) se usan para fondo/borde/ícono, nunca como
color de texto sobre fondos claros — usar siempre `text-primary` para el texto**.
Los tres son pastel/medio-claros y como texto directo no llegan a 4.5:1 (`primary`
como texto blanco de fondo ~1.9:1, `alert` como texto ~2.6-2.8:1, `success` como
texto ~1.8-2.0:1 — se midió por luminancia relativa real, no a ojo). Esto ya causó
una regresión real: al agregarle fondo sólido a `.btn-secondary` en una iteración
anterior, el texto `text-text-secondary` que tenía encima bajó de ~5.1:1 a ~4.23:1
sin que nadie lo notara — corregido usando siempre `text-text-primary` ahí. Mismo
criterio para "Entrada" en el historial de movimientos (antes `text-success`, tira
a ~1.97:1) y para la badge de tipo de antecedente (`text-text-secondary` sobre
`bg-border/50` daba ~4.46:1, por debajo del piso por un margen mínimo) — ambos
casos con caso límite calculado, no asumido. `accent-marino` (navy oscuro) queda
afuera de esta regla: como texto sobre `primary` da ~4.6:1, cumple, y se sigue
usando en los botones de navegación del header ("Medicamentos" en Pacientes,
"Historial de movimientos" en Medicamentos) que no compiten con ningún botón
primario de la pantalla.

### Identidad de sesión individual

El acceso individual reemplaza la cuenta compartida y los selectores explícitos anteriores.
AuthContext consulta identidad_profesional_actual, que resuelve al profesional activo por
auth_user_id. ProtectedRoute exige ese vínculo y la contraseña inicial completada.
No utilizar session.user.id como profesional_id/usuario_id: los UUID son distintos.
ConsultaEntryForm y las otras cargas toman profesional.id. Las ediciones conservan el autor
original, y la auditoría y las bajas usan la cuenta actual. ConfirmarConProfesionalModal
conserva la confirmación de la acción, pero ya no pide elegir una persona.

Los borradores v2 se separan por profesional y paciente; los v1 con autor se recuperan
solo por ese autor. Para un v1 sin autor hay recuperación explícita, sin borrarlo antes de
confirmar que se pudo trasladar. Cambiar de usuario navega primero por el aviso de consulta.
Los signos vitales pueden guardarse sin relato: debe existir al menos un dato nuevo.

Guía vigente de despliegue, cuentas, SQL y comprobaciones: docs/accesos-individuales.md.
Las migraciones se prueban con PostgreSQL en memoria (PGlite, solo desarrollo), además
de los tests de login, contexto Auth, borradores y atribución de formularios.

## Estado actual del desarrollo

### Salidas distribuidas entre varios lotes (noviembre 2026)

Pedido del cliente: una sola entrega con cantidad total y reparto automático por
vencimiento, ajustable antes de guardar. `SalidaStockModal.jsx` reemplaza el selector
de un lote por cantidades por lote, suma exacta, **Recalcular por vencimiento** y
**Actualizar lotes**. `distribuirSalida`/`validarDistribucionSalida` en `src/lib/stock.js`
contienen la propuesta y su validación. Se mantienen los filtros de vencidos, el
paciente por DNI, el alta rápida, la consulta opcional y el responsable de la sesión.

**Este pedido reemplaza la decisión anterior de rechazar repartos y pedir una segunda
salida**, documentada más abajo como historia del desarrollo. También reemplaza el
selector manual de un único lote: ahora se pueden ajustar las cantidades de varios.

Se agrega `supabase/migrations/202611050001_salidas_multiples_lotes.sql`: RPC
`registrar_salida_lotes` con RLS, validaciones en servidor y guardado atómico; trigger
de INSERT que bloquea el lote y valida disponibilidad de nuevas salidas/bajas, incluso
desde formularios anteriores. No cambia filas históricas ni vistas/reportes. El
historial sigue teniendo una fila por lote. **Aplicar el SQL antes del merge/deploy
del frontend**. Detalle, límites, pruebas y pasos: `docs/salidas-multiples-lotes.md`.

**Historia clínica — hecho:**
- Login con Supabase Auth, sesión persistente, timeout por inactividad (25 min)
- Pacientes: listado con búsqueda/orden, alta y edición, DNI normalizado (solo dígitos)
  para evitar duplicados. Las 5 columnas de la tabla (`Pacientes.jsx`) son ordenables
  — Apellido y nombre, DNI, Teléfono, Edad, Sexo —, incluida Edad, que no es una
  columna propia de `pacientes` (se calcula al vuelo con `calcularEdad()` desde
  `fecha_nacimiento`): el `sort` genérico del resto de las columnas hace
  `localeCompare` de string sobre el campo crudo, pero Edad necesita su propia rama
  en `pacientesOrdenados` con comparación numérica (`calcularEdad(a.fecha_nacimiento)
  ?? -1`, mismo criterio que el resto — sin fecha de nacimiento cargada, ordena
  como si tuviera el valor más bajo). **Bug real corregido**: el campo de DNI en
  `PacienteFormModal.jsx` no filtraba nada al tipear — `limpiarDni()` (saca todo lo
  que no sea dígito) recién corría en `handleSubmit`, sobre el payload, así que se
  podía escribir cualquier string y el campo se veía "con contenido" hasta el
  momento de guardar. Si alguien tipeaba puras letras, el DNI se guardaba como
  string vacío sin ningún aviso — y dos pacientes así podían chocar entre sí (no
  hay forma de distinguir "vacío" de "vacío"). Ahora el input llama a
  `limpiarDni()` en cada tecla (`handleChangeDni`, no el `handleChange` genérico
  del resto del formulario) — las letras ni siquiera llegan a aparecer en el
  campo — más una validación explícita en `handleSubmit` que corta si después de
  limpiar no queda ningún dígito.
- Historia clínica: datos del paciente, antecedentes (alta/edición/borrado lógico),
  **patologías** (alta/edición/borrado lógico, `/lib/patologias.js`, sección aparte de
  Antecedentes — diagnósticos ACTIVOS del paciente hoy, no historia pasada, ver detalle
  en el modelo de datos más arriba), **medicación habitual** (se ve en un panel
  resumen arriba de la ficha junto con patologías/antecedentes resaltados, con Editar/
  Eliminar en cada línea — `EditarMedicacionModal.jsx`; alta única y exclusivamente
  desde el atajo dentro de `ConsultaEntryForm.jsx` — Nombre y Dosis nomás, siempre
  queda Activa, sin un estado "Suspendida" intermedio, ver detalle completo en el
  modelo de datos más arriba —; no confundir con el campo `medicacion` de cada
  consulta puntual), consultas (alta/edición/borrado lógico, selector de "quién
  atiende", signos vitales, documentos adjuntos en bucket privado con URL firmada),
  resultados de laboratorio (por tipo de examen, con unidades, y ahora también
  edición/borrado lógico). Las cinco (consultas, antecedentes, patologías, medicación,
  resultados) auditan cada edición y baja en la tabla `auditoria` con el estado
  anterior completo — ver "CRUD de las tablas clínicas" más abajo. `pacientes` queda
  afuera de este patrón a propósito.

- **Consultas — "cuaderno continuo" en vez de formulario con casilleros
  (`ConsultaEntryForm.jsx`), EXPERIMENTO DE UX pedido directo por los médicos que
  usan la app, que vienen de trabajar en papel**: si en el uso real no resulta
  natural, el plan B explícito (no implementado, solo acordado) es simplificar
  todavía más — un único campo de texto libre en vez de los campos actuales.
  Documentado acá para que quede claro que esto no es la forma final asumida, es
  una iteración a validar con uso real. **Los campos de la base NO cambiaron** —
  `motivo`, `examen_fisico`, `diagnostico`, `tratamiento`, `medicacion`,
  `evolucion`, signos vitales siguen siendo las mismas columnas de siempre; esto
  es un cambio de presentación únicamente. `pronostico`, `proximo_control` y
  `observaciones` siguen sin pedirse en el formulario (decisión previa del
  cliente, confirmada de nuevo al armar este rediseño — no se reabrió).

  - **Orden de la línea de tiempo: ascendente, al revés que el resto de la
    página** — la más vieja primero, la más nueva al final, como las páginas de
    un cuaderno. Este cambio es **específico de `consultas` en
    `HistoriaClinica.jsx`**: el fetch de esa tabla pasó a
    `.order('fecha', { ascending: true })` (antes `false`) y
    `handleConsultaGuardada` ordena igual al insertar/actualizar en memoria.
    Antecedentes, Patologías, Medicación y Resultados de laboratorio **no se
    tocaron**, siguen con su orden de siempre. De paso, esto deja la pantalla
    consistente con el criterio que ya usaba la exportación a PDF Completo
    (RF-19) — que siempre mostró el historial en orden ascendente para poder
    leer la evolución de punta a punta —, así que `pdfExport.js` se simplificó:
    `seccionConsultas` ya no necesita invertir el array (`ordenAscendente` pasó
    a ser directamente `consultas`, sin `.reverse()`) y `construirPdfResumen`
    ahora toma la última consulta como `consultas[consultas.length - 1]` en vez
    de `consultas[0]` — si se vuelve a tocar el orden en pantalla alguna vez,
    hay que revisar estos dos puntos en `pdfExport.js` de nuevo.
  - **El historial completo se ve de una, sin clics para expandir**: cada
    consulta pasada (`ConsultaCard`) ya se mostraba entera sin acordeón — lo que
    cambió fue sacarle el recuadro con borde propio de los cuatro lados (antes
    `border border-border rounded-lg p-4` por consulta). Los campos de cada
    entrada (`dl` de `ConsultaCard`) pasaron de `grid-cols-1 sm:grid-cols-2` a
    una sola columna, mismo criterio que el punto siguiente — coherencia entre
    cómo se lee una consulta vieja y cómo se escribe una nueva.

    **Detalle visual de "página", pedido en una segunda vuelta sobre este mismo
    rediseño** (el wrapper de cada entrada vive en `HistoriaClinica.jsx`, no
    en `ConsultaCard` — ese componente sigue sin bordes propios): cada consulta
    pasada tiene `border-l-4 border-primary rounded-r-lg bg-surface pl-4 py-3`
    — un acento de color SOLO del lado izquierdo (no un borde completo) con las
    esquinas redondeadas solo del lado derecho, separadas entre sí con
    `space-y-4` (se probó primero con `divide-y divide-border`, una línea
    horizontal fina entre entradas, pero se reemplazó por este acento + espacio
    para dar más sensación de "página" que de "fila de tabla"). La entrada que
    se está escribiendo (alta en línea, ver el punto siguiente) usa en cambio
    `border-2 border-dashed border-primary rounded-lg bg-primary/10 p-4
    sm:p-6` — borde PUNTEADO (no sólido) alrededor de los cuatro lados, con un
    fondo apenas teñido en `primary` al 10% — para que se distinga de un
    vistazo cuál es la entrada todavía en curso, sin competir con `alert`
    (reservado al cartel de alergias) ni con ningún otro color de la paleta.
  - **Alta de consulta: en línea al final de la línea de tiempo, sin modal —
    "como agregar la próxima página"**: antes "+ Nueva consulta" abría
    `NuevaConsultaModal.jsx` (overlay centrado, tapaba el resto de la ficha).
    Ese componente se renombró a `ConsultaEntryForm.jsx` y ahora resuelve dos
    casos con el mismo formulario/lógica de guardado, pero un armazón distinto
    según el modo:
    - **Alta** (`consulta` no viene): sin overlay, se renderiza directo dentro
      del `divide-y` de la línea de tiempo, después de la última consulta —
      mismo fondo que la página, el médico sigue viendo todo lo anterior
      mientras escribe. El botón "+ Nueva consulta" (único primario de la
      pantalla, sigue esa regla) alterna `mostrandoNuevaConsulta` para
      mostrar/ocultar este bloque en vez de abrir nada. Un `useEffect` hace
      `scrollIntoView` sobre esta entrada cuando se abre (por el botón, o por
      el atajo `location.state.abrirNuevaConsulta` que ya traía
      `Pacientes.jsx` desde el popup post-alta de paciente) — sin esto, en una
      ficha con historial largo la entrada nueva podía quedar fuera de la
      vista, algo que el modal viejo no sufría por estar centrado y fijo.
    - **Edición** (`consulta` sí viene): sigue siendo el modal de siempre
      (overlay + `max-w-2xl` + scroll interno) — **no se pidió cambiar esto**,
      así que se dejó así a propósito. `editingConsulta` (el objeto, no un
      booleano aparte) es la única condición que abre este modal.
  - **Los campos, agrupados en un solo bloque continuo, una sola columna**
    (antes `grid grid-cols-1 sm:grid-cols-2 gap-4` — dos columnas de casilleros
    lado a lado): los campos de texto libre se listan uno debajo del otro,
    `rows={3}` en vez de `2` (más lugar para escribir, coherente con "no
    achicar el texto" del design-system aunque haya más contenido en
    pantalla). Los subtítulos de cada campo (`Field`, `text-sm
    text-text-secondary`) no cambiaron — ya eran "livianos" en el sentido
    tipográfico que pedía el rediseño, lo que generaba la sensación de
    casillero era la cuadrícula de dos columnas, no el tamaño del label.
    Signos vitales **se dejó como grid compacto** (`grid-cols-2
    sm:grid-cols-4`) — a propósito: un número de 2-3 dígitos por campo lee
    mejor en una cuadrícula chica (convención médica real, hasta en papel) que
    como campo de ancho completo con su propio renglón; esto no cambió cuando
    se agregó el pedido de más abajo, solo se lo hizo colapsable.

    **Reducido después a solo 3 campos de texto libre — pedido de seguimiento
    del cliente**: Motivo, Tratamiento y Conclusión (`evolucion`) son los
    únicos que quedan en `ConsultaEntryForm.jsx`. Examen físico, Diagnóstico y
    Medicación se sacaron del `initialForm` — mismo criterio ya establecido
    para `pronostico`/`proximo_control`/`observaciones` antes: la columna
    sigue existiendo en la base sin tocar, `CAMPOS_CONSULTA`
    (`HistoriaClinica.jsx`, usado por `ConsultaCard` y por
    `ConsultaFeedCard` en `UltimasConsultas.jsx`) sigue mostrándolas si una
    consulta vieja ya tenía el dato cargado, pero no se piden más al cargar o
    editar. Como no están en `initialForm`, editar una consulta vieja con
    esos tres campos ya cargados **no los borra** — `camposClinicos` (el
    payload del `UPDATE`) simplemente no los incluye, así que Supabase deja
    esas columnas tal cual estaban; solo dejaron de ser editables desde acá,
    no se pierde nada.
  - **Signos vitales, colapsado detrás de un botón** (pedido de seguimiento
    del cliente): la cuadrícula de 8 campos ya no se ve siempre — arranca
    oculta detrás de "+ Agregar signos vitales" (`mostrandoVitales` en el
    estado, mismo patrón `btn-secondary` que "+ Agregar medicamento nuevo" en
    `EntradaStockModal.jsx`), que al hacer clic se convierte en "‹ Ocultar
    signos vitales" y despliega la cuadrícula debajo. **Excepción a
    propósito**: si se edita una consulta que YA tenía algún signo vital
    cargado, arranca desplegada (`useState` inicial evalúa
    `[...CAMPOS_NUMERICOS].some(...)` sobre la consulta) — nunca esconder un
    dato ya cargado detrás de un clic, la regla de "colapsado por defecto"
    aplica solo cuando no hay nada que mostrar todavía (alta, o edición de una
    consulta sin signos vitales).
  - **El toggle de "+ Agregar a medicación habitual" se agrupó al lado del de
    signos vitales** (pedido de seguimiento del cliente, "que esté junto con
    el de agregar signos vitales") — los dos botones van en un
    `grid grid-cols-1 sm:grid-cols-2 gap-3`, uno al lado del otro en pantallas
    grandes, apilados en mobile; cada uno despliega su propio bloque debajo,
    sin depender del otro. Antes este botón vivía después del bloque de texto
    libre; ahora los dos apartados opcionales ("no siempre hace falta
    cargarlos") quedan juntos arriba, y el bloque de texto libre que sí se
    escribe siempre queda al final. El bloque de alta rápida de medicación en
    sí (`agregandoMedicacion`, con sus propios campos Nombre/Dosis/Estado/
    Fecha) no cambió de comportamiento, solo de lugar.
  - **El atajo "+ Agregar a medicación habitual" que vivía en `ConsultaCard`
    (junto al campo Medicación de una consulta ya guardada) SE SACÓ** — dejó
    de tener sentido al sacar Medicación del formulario activo (ver arriba):
    ya no hay forma de que una consulta nueva cargue ese campo, así que no
    tiene de dónde precargar el atajo. Se eliminaron `abrirMedicacionDesdeConsulta()`
    y el estado `medicacionValoresIniciales` de `HistoriaClinica.jsx` (estaban
    documentados más arriba, en el modelo de datos de `medicacion` — esa
    sección quedó desactualizada por este cambio, ver la nota ahí) y el prop
    `valoresIniciales` de `MedicacionEntryForm.jsx` — nada de esto se dejó a
    medio usar. La carga de medicación habitual sigue disponible por los dos
    caminos que no dependían de este atajo: el botón nativo "+ Agregar
    medicación" de la sección "Medicación habitual", y el apartado de alta
    rápida dentro de `ConsultaEntryForm.jsx` descrito en el punto de arriba
    (que siempre fue independiente del campo Medicación, no se vio afectado).
  - **Verificado en el navegador, no solo con `pnpm build`** (dado el alcance
    del cambio): se instaló Playwright de forma temporal (mismo patrón que la
    auditoría de responsive — `pnpm add -D playwright` +
    `pnpm dlx playwright install chromium`, desinstalado después) contra
    `pnpm dev` con la cuenta institucional real, confirmando (a) el alta en
    línea no abre ningún `.fixed.inset-0` (cero overlays) y el resto de la
    ficha sigue visible/con scroll normal, (b) dos consultas reales de un
    paciente con historial se leen en una sola superficie sin bordes propios
    por entrada, con "+ Nueva consulta" al final, (c) "Editar" sobre una
    consulta puntual sigue abriendo exactamente un modal con el mismo título de
    siempre ("Editar consulta — fecha"), y (d) sin errores de consola en
    ninguno de los tres casos. No se guardó ninguna consulta de prueba contra
    datos reales — la verificación fue de layout/interacción, sin escribir en
    la base.

- **El mismo concepto (alta en línea, sin modal, mismo acento visual) se
  extendió a las otras cuatro secciones de la ficha — pedido explícito del
  cliente ("que se aplique a los otros formularios dentro de cada paciente...
  manteniendo el mismo estilo visual")**: Antecedentes, Patologías, Medicación
  habitual y Laboratorio. Editar sigue siendo modal en las cuatro, mismo
  criterio que Consultas — no se pidió cambiar eso y sería un cambio de
  interacción bastante más grande (el registro que se edita no está
  necesariamente al final de la lista).

  - **Renombres** (mismo motivo que `NuevaConsultaModal.jsx` →
    `ConsultaEntryForm.jsx`: ya no son *solo* modales): `AntecedenteFormModal.jsx`
    → `AntecedenteEntryForm.jsx`, `PatologiaFormModal.jsx` →
    `PatologiaEntryForm.jsx`, `MedicacionFormModal.jsx` →
    `MedicacionEntryForm.jsx`, `LaboratorioFormModal.jsx` →
    `LaboratorioEntryForm.jsx`. `EditarResultadoLaboratorioModal.jsx` no se tocó
    — sigue siendo siempre modal, es un componente aparte que nunca fue de alta.
  - Los tres primeros son dual: mismo componente, `esEdicion = Boolean(x)`
    decide el armazón (overlay centrado si hay un registro existente, en línea
    sin overlay si no) — idéntico patrón a `ConsultaEntryForm.jsx`.
    `LaboratorioEntryForm.jsx` es alta únicamente (como ya era
    `LaboratorioFormModal.jsx`), así que no tiene ninguna rama: se sacó el
    overlay entero y listo.
  - **Los botones "+ Agregar X"/"+ Cargar resultados" se movieron del header de
    cada sección al final de su lista**, mismo lugar que "+ Nueva consulta" —
    el header de las cuatro secciones quedó solo con el título, sin botón.
    Siguen siendo `.btn-secondary` (no `.btn-primary`): la regla de "un solo
    botón primario por pantalla" (RNF-01) ya la ocupa "+ Nueva consulta", que
    sigue siendo la única acción primaria de toda la ficha del paciente — un
    error real durante la implementación fue ponerlos en `.btn-primary` por
    calcarlos de Consultas sin pensar en esa regla, corregido antes de commitear.
  - **Mismo acento visual que las consultas** (ver el detalle de arriba) en
    cada ítem de lista: `border-l-4 border-primary rounded-r-lg bg-surface`,
    con `pl-4 py-3` en Antecedentes/Patologías/Medicación y `pl-3 py-2` en
    Laboratorio (ítems más chicos y más numerosos ahí — una línea por
    resultado bajo un título de tipo de examen compartido — así que se achicó
    el padding a propósito para no alargar la sección de más; sigue siendo el
    mismo lenguaje visual, no una excepción). Listas que antes usaban
    `space-y-2`/`space-y-0.5` pasaron a `space-y-4` (Laboratorio a
    `space-y-2`, mismo criterio de tamaño de arriba). La entrada en curso usa
    el mismo `border-2 border-dashed border-primary rounded-lg bg-primary/10`
    en las cuatro.
  - **Medicación habitual, historia de un caso particular que ya no aplica**:
    en una versión intermedia de este cambio hubo un atajo
    "+ Agregar a medicación habitual" en `ConsultaCard` (consulta ya guardada)
    que abría esta sección con `valoresIniciales` precargados desde el campo
    `medicacion` de esa consulta. Ese atajo **se sacó** cuando Medicación dejó
    de ser un campo del formulario de consultas (ver "Estado actual del
    desarrollo" más abajo) — ya no queda de dónde precargarlo, y con él se
    sacaron `abrirMedicacionDesdeConsulta()`/`medicacionValoresIniciales` de
    `HistoriaClinica.jsx` y el prop `valoresIniciales` de
    `MedicacionEntryForm.jsx`. **Nota posterior**: `nuevaMedicacionRef` +
    `scrollIntoView` (que en su momento sobrevivieron a este cambio, solo para
    llevar la vista hasta el botón nativo "+ Agregar medicación") también se
    terminaron sacando después, junto con toda la sección "Medicación
    habitual" y `MedicacionEntryForm.jsx` — ver el modelo de datos de
    `medicacion` más arriba para el estado final.
  - **Verificado en el navegador** con el mismo método que Consultas
    (Playwright temporal contra `pnpm dev`, cuenta real, desinstalado
    después): las cuatro entradas nuevas abren sin ningún `.fixed.inset-0`
    (cero overlays), y no hay errores de consola en ningún caso. No se guardó
    ningún registro de prueba contra datos reales. (En su momento esto
    también verificó el atajo de medicación desde una consulta — precargaba y
    hacía scroll correctamente —, pero ese atajo ya no existe, ver el punto de
    arriba.)
  - **Antecedentes y Patologías comparten un solo recuadro** (pedido explícito
    del cliente, cambio posterior a todo lo de arriba): un único `<section>`
    con el título "Antecedentes y Patologías", con las dos listas como
    subsecciones internas (`<h3>` "Antecedentes" / `<h3>` "Patologías") — **no**
    se fusionó en una sola lista, cada una conserva su propia lista y sus
    propios botones de Editar/Eliminar; solo la caja visual exterior
    (`bg-surface border border-border rounded-lg`) se unificó, porque siguen
    siendo datos distintos (historia pasada vs. diagnósticos activos del
    paciente hoy — ver el modelo de datos más abajo). Medicación habitual y
    Laboratorio quedaron como secciones aparte, sin tocar en ESTE cambio
    puntual — no se pidió unificarlas también. (La sección "Medicación
    habitual" se terminó sacando por completo más adelante en la misma sesión,
    por un pedido distinto — ver el modelo de datos de `medicacion` más
    arriba; esto no tiene relación con la unificación de Antecedentes y
    Patologías descripta acá.)
  - **El alta también se unificó a un solo botón, en una segunda vuelta sobre
    este mismo cambio** (pedido explícito del cliente: "quiero que sea un solo
    botón para las dos cosas... se pueda seleccionar si antecedente o
    patología y desp[ués] texto libre"): "+ Agregar antecedente" y
    "+ Agregar patología" (dos botones, uno al final de cada lista) se
    reemplazaron por un único "+ Agregar antecedente o patología" al final de
    la sección completa. Al abrirlo, el mismo recuadro punteado muestra un
    selector "¿Qué querés agregar?" — dos botones "Antecedente"/"Patología"
    con el mismo estilo visual que "¿Quién carga?" (`bg-accent-marino` cuando
    está elegido) —, y debajo, según lo elegido, exactamente el mismo
    `AntecedenteEntryForm.jsx` o `PatologiaEntryForm.jsx` de siempre, **sin
    tocar su lógica interna** (mismos campos, mismo submit, misma auditoría) —
    el selector nuevo solo decide cuál de los dos componentes renderizar,
    `HistoriaClinica.jsx` no ganó ninguna tabla ni lógica de guardado nueva.
    Estado inicial `tipoAlta = 'antecedente'` (primer botón de la fila), se
    resetea a ese valor cada vez que se cierra el alta (`cerrarAltaAntecedentePatologia()`)
    para que la próxima vez arranque siempre igual.

    **Por qué NO se unificaron los campos de los dos formularios** (aclarado
    explícitamente con el cliente antes de implementar, por el riesgo de
    seguridad clínica que tenía la lectura más literal del pedido): el campo
    `tipo` de Antecedentes (alergia/quirúrgico/familiar/hábito/vacuna) es lo
    que arma el cartel de alergias (RF-17) al abrir la ficha — si se
    reemplazaba por un "Estado" genérico compartido con Patologías, se perdía
    la forma de detectar alergias automáticamente. Se confirmó con el cliente
    y quedó así: **Antecedente** sigue pidiendo Tipo + Descripción (sin
    Estado, no aplica a historia pasada); **Patología** sigue pidiendo
    Nombre + Estado + Observaciones, **sin Fecha de diagnóstico** (ese campo
    sí se sacó, pedido explícito y sin ambigüedad) — mismo criterio que
    `examen_fisico`/`diagnostico`/`medicacion` en `ConsultaEntryForm.jsx` más
    arriba: la columna `fecha_diagnostico` sigue existiendo en la base sin
    tocar, y el bloque que la muestra en la lista de Patologías
    (`HistoriaClinica.jsx`) sigue ahí por si una patología vieja ya tenía el
    dato cargado, pero no se pide más al cargar o editar.
  - **Verificado en el navegador** (mismo método Playwright temporal de
    siempre): el selector por defecto muestra Tipo+Descripción (Antecedente),
    cambiar a Patología muestra Estado+Observaciones y confirma que "Fecha de
    diagnóstico" NO aparece, volver a Antecedente restaura sus campos, y
    cancelar devuelve el botón único — sin errores de consola en ningún paso.
  - **Resaltado de color, tercera vuelta sobre esta misma sección** (pedido
    explícito del cliente: "eso hacían los médicos en las fichas de papel con
    un resaltador"): tanto `AntecedenteEntryForm.jsx` como
    `PatologiaEntryForm.jsx` suman un selector de color opcional
    (`SelectorColorResaltado.jsx`, compartido entre los dos), con una paleta
    fija (`src/lib/resaltado.js`: `COLORES_RESALTADO` — Amarillo, Naranja,
    Rosa, Púrpura, Turquesa, Verde; arrancó en 4 y se amplió a 6 a pedido del
    cliente, "agregá más colores") más un círculo "×" para sacar el color.
    **A propósito NO se reusan `primary`/`alert`/`success`** para esto — cada
    uno ya tiene un significado propio en el resto de la app (`primary` es el
    acento neutro de toda la ficha, `alert` es EXCLUSIVO de alergias/errores/
    eliminar según `design-system.md`, `success` son confirmaciones) y pisar
    cualquiera de los tres con "resaltado genérico" diluiría esa señal —
    `verde`/`turquesa` comparten familia de color con `success`/`primary`
    pero se eligieron en tonos bien distintos (más saturados/de matiz
    diferente) para no confundirse con esos dos significados. Los 6 tonos
    viven como tokens propios en `src/index.css`
    (`--color-highlight-amarillo/naranja/rosa/purpura/turquesa/verde`), con
    su propia variante de modo oscuro, mismo patrón que el resto de la
    paleta.

    **Columna `color` (text, nullable) en `antecedentes` y `patologias`** —
    corrida a mano en el SQL Editor de Supabase, no versionada, mismo
    criterio que el resto de las migraciones ad-hoc de este proyecto (ver
    `droga text` en `medicamentos` más arriba). Versión actual (6 colores):
    ```sql
    alter table antecedentes add column color text;
    alter table antecedentes add constraint antecedentes_color_check
      check (color is null or color in ('amarillo', 'naranja', 'rosa', 'purpura', 'turquesa', 'verde'));

    alter table patologias add column color text;
    alter table patologias add constraint patologias_color_check
      check (color is null or color in ('amarillo', 'naranja', 'rosa', 'purpura', 'turquesa', 'verde'));
    ```
    **Si ya se había corrido la primera versión (4 colores)**, hay que
    actualizar el `CHECK constraint` en vez de repetir el `ALTER TABLE ADD
    COLUMN` completo (la columna ya existe):
    ```sql
    alter table antecedentes drop constraint antecedentes_color_check;
    alter table antecedentes add constraint antecedentes_color_check
      check (color is null or color in ('amarillo', 'naranja', 'rosa', 'purpura', 'turquesa', 'verde'));

    alter table patologias drop constraint patologias_color_check;
    alter table patologias add constraint patologias_color_check
      check (color is null or color in ('amarillo', 'naranja', 'rosa', 'purpura', 'turquesa', 'verde'));
    ```
    Pasó exactamente esto en la práctica: la primera versión (4 colores) se
    corrió en producción antes de que el cliente pidiera ampliar la paleta a
    6 — si en el futuro se agregan más colores todavía, hay que repetir este
    mismo patrón (actualizar el `CHECK`, no tocar la columna).

    **Orden de despliegue obligatorio**: cualquier versión de este ALTER
    TABLE tiene que correr ANTES de mergear la rama con el cambio
    correspondiente a `main` — el código manda `color` en el `insert`/
    `update` de las dos tablas sin excepción (no es un campo opcional a
    nivel de columnas del payload, aunque el VALOR pueda ser `null`), así que
    sin la columna en la base, cualquier alta o edición de un antecedente o
    patología falla con un error de Postgres ("column color does not
    exist"); y si el `CHECK constraint` quedó desactualizado (menos colores
    que los que ofrece el selector), guardar uno de los colores nuevos falla
    con una violación de constraint. No se pudo correr esto yo mismo (no
    tengo acceso a la base) — el usuario lo corre a mano, mismo patrón que
    siempre.

    **Dónde se ve el color, además de en su propio ítem de lista**
    (`border-l-4` + fondo 15% del color elegido, en vez del `border-primary`
    neutro de siempre — `claseColorResaltado()` en `resaltado.js` devuelve
    `null` si no hay color, y quien la llama cae al estilo por defecto en ese
    caso): a pedido del cliente, también aparece en el panel resumen de
    arriba de la ficha (el mismo que ya mostraba Patologías activas +
    Medicación activa).

    **Una sola fila por patología, nunca duplicada — corregido tras un primer
    intento que sí las duplicaba** (pedido explícito del cliente: "si se
    resalta, que se resalte esa línea, no que aparezca de nuevo abajo"): la
    primera versión de esto agregaba una subsección aparte "Antecedentes y
    patologías resaltados" con su propia lista, así que una patología Activa
    Y resaltada aparecía dos veces en el panel (una en "Patologías activas",
    otra en "resaltados"). Se unificó en una sola lista bajo el título
    **"Patologías y Antecedentes"** — `patologiasParaResumen` en
    `HistoriaClinica.jsx` filtra `estado === 'Activa' || color` (una sola
    entrada por patología, sea por estar activa, por tener color, o las dos
    cosas a la vez) y el color se aplica directamente sobre esa fila
    (`claseColorResaltado(p.color) || 'border-transparent'` — sin color,
    borde transparente, mismo alto/padding que las resaltadas para que la
    lista quede prolija). Antecedentes no tienen estado "activo", así que
    `antecedentesResaltados` sigue filtrando solo por `color` — un
    antecedente sin color puesto nunca aparece en este panel, con o sin este
    cambio.
  - **Verificado en el navegador, con una limitación real por la base
    todavía sin la columna `color`**: se confirmó con Playwright temporal que
    los 4 círculos de color aparecen en los dos formularios (Antecedente y
    Patología), que elegir uno lo marca visualmente (anillo
    `border-accent-marino`), que se ve bien en modo claro y oscuro, y que el
    título viejo "Antecedentes y patologías resaltados" ya no aparece en
    ningún lado — sin errores de consola. **No se probó un alta/edición real
    contra la base** porque la columna todavía no existe en producción
    (correrla es una acción manual del usuario, ver arriba) — probarlo
    hubiera fallado a propósito, no por un bug del código.
  - **Layout de la ficha, tres columnas fijas en desktop — pedido explícito
    del cliente** ("que vayan bajando a medida que se scrollee, cosa de que
    acompañe y esté siempre visible" para el panel de Patologías/Medicación,
    y después "lo mismo con los datos del paciente pero del lado izquierdo,
    quedando las consultas en el medio"): a partir de `lg` (1024px),
    `HistoriaClinica.jsx` arma un grid de tres columnas —
    `lg:grid-cols-[280px_1fr_320px]` (o `[280px_1fr]` sin la columna derecha,
    si `mostrarResumen` es falso — ver `mostrarResumen` en el cuerpo del
    componente) — con `lg:sticky lg:top-4` en las dos columnas laterales:
    - **Izquierda (280px)**: cartel de alergias (si hay) + "Datos del
      paciente". El cartel de alergias se agrupó ACÁ, no en la columna
      central — es información de identidad/seguridad del paciente, igual
      que sus datos, no parte de la historia clínica cronológica. La `dl` de
      "Datos del paciente" pasó de `grid-cols-2 sm:grid-cols-3` a una sola
      columna (`space-y-4`) — la cuadrícula de varias columnas estaba pensada
      para el ancho de página completo que tenía antes; en 280px quedaba
      demasiado apretada para leer "Label: Valor" cómodo.
    - **Centro (`1fr`, el ancho que sobra)**: Consultas, Antecedentes y
      Patologías, Laboratorio — la línea de tiempo clínica en sí, sin cambios
      de contenido, solo de columna.
    - **Derecha (320px)**: el panel resumen (Patologías y Antecedentes +
      Medicación actual, ver más arriba) — sin cambios de contenido respecto
      a como ya estaba, solo se le sumó el sticky.
    Por debajo de `lg` las tres se apilan en una sola columna, en el mismo
    orden (izquierda, centro, derecha) — sin `sticky` (no hay espacio para
    una columna lateral en celular/tablet, mismo criterio que el resto de la
    app con el corte a `lg`, ver "Responsive" más abajo). `max-w-4xl` pasó a
    `max-w-7xl` en el contenedor `<main>` para darle más aire a las tres
    columnas juntas en pantallas grandes.

    **De paso, pedido explícito**: "Medicación habitual activa" (el
    subtítulo del panel resumen) se renombró a **"Medicación actual"** — sin
    otro cambio, sigue siendo la misma lista (`medicacionActiva`, filtrada
    por `estado === 'Activa'`).

    **Verificado en el navegador** (Playwright temporal, cuenta real, contra
    varios pacientes reales hasta encontrar uno con datos en el panel
    resumen — no todos los pacientes de prueba tenían patologías/medicación
    cargada): `position: sticky` confirmado en las dos columnas laterales a
    1440px, `position: static` (apilado normal) confirmado a 375px, capturas
    visuales conformes en desktop (scrolleado y sin scrollear) y mobile, sin
    errores de consola. No se guardó ni modificó ningún dato de paciente
    real durante la verificación.

- **Accesos rápidos a Antecedentes/Patologías y Laboratorio desde "+ Nueva
  consulta", pedido explícito del cliente**: mientras se está cargando una
  consulta nueva (bloque punteado de `ConsultaEntryForm.jsx`), aparecen dos
  botones extra — "+ Agregar antecedente o patología" y "+ Cargar
  resultados" — para no tener que cerrar la consulta en curso ni bajar a
  buscar el botón correspondiente más abajo en la página si de la misma
  visita también surge algo para esas dos secciones. No duplican ningún
  formulario: disparan exactamente los mismos estados
  (`mostrandoAltaAntecedentePatologia`/`mostrandoNuevoResultado`) que ya
  controlan el alta en línea de cada sección, así que abren el mismo
  `AntecedenteEntryForm.jsx`/`PatologiaEntryForm.jsx`/
  `LaboratorioEntryForm.jsx` de siempre, en su propia sección — solo que
  ahora también se puede abrir desde acá. Dos refs nuevas
  (`altaAntecedentePatologiaRef`/`nuevoResultadoRef`) + un `useEffect` por
  cada una hacen `scrollIntoView` cuando el estado correspondiente pasa a
  `true`, mismo patrón ya usado para `nuevaConsultaRef` — sin esto, tocar el
  acceso rápido abriría el panel fuera de la vista (en una sección más abajo
  de la página) sin que se note que pasó algo.

  **Bug de afordance real que esto sacó a la luz, corregido — RNF-01 (un
  solo botón primario por pantalla)**: al poder tener abiertos a la vez el
  formulario de "Nueva consulta" (con su propio "Guardar consulta" en
  `.btn-primary`) y el de Antecedente/Patología/Laboratorio (cada uno con su
  propio "Guardar X" también en `.btn-primary`), quedaban DOS botones
  primarios visibles en pantalla al mismo tiempo — exactamente lo que RNF-01
  prohíbe. Se agregó `submitEsPrimario` (default `true`, no cambia ningún
  otro uso existente) a `AntecedenteEntryForm.jsx`/`PatologiaEntryForm.jsx`/
  `LaboratorioEntryForm.jsx` — controla únicamente el botón de submit del
  modo ALTA (nunca el de "Editar", que sigue siendo modal y siempre
  primario, esa combinación no la habilita ningún acceso rápido).
  `HistoriaClinica.jsx` pasa `submitEsPrimario={!mostrandoNuevaConsulta}` en
  los tres usos de alta — si hay una consulta en curso, el submit de
  Antecedente/Patología/Laboratorio baja a `.btn-secondary`, dejando
  "Guardar consulta" como el único primario.

  **Nota — este mismo problema ya existía antes, de forma más difícil de
  disparar, y sigue sin resolverse fuera del caso de arriba**: "+ Nueva
  consulta" es `.btn-primary` y queda visible todo el tiempo que
  `mostrandoNuevaConsulta` sea `false` — si alguien abre
  "+ Agregar antecedente o patología" o "+ Cargar resultados" de forma
  independiente (sin haber tocado "+ Nueva consulta"), sigue habiendo dos
  primarios en pantalla ("+ Nueva consulta" sin abrir + "Guardar X" del alta
  que sí se abrió), porque esos toggles nunca se coordinaron entre sí. No se
  tocó en este cambio — arreglarlo del todo requeriría una noción de "qué
  sección es la primaria ahora mismo" compartida entre las cuatro secciones
  de la página, no solo entre Consultas y las dos que ahora tienen acceso
  rápido. Documentado acá para que quede claro que es un hallazgo, no algo
  ya resuelto.

  **Verificado en el navegador, sin escribir contra datos reales**:
  Playwright temporal, cuenta institucional real — confirmado que los dos
  accesos rápidos aparecen dentro de "Nueva consulta", que tocarlos abre el
  panel correcto en su propia sección con scroll automático, que la consulta
  en curso sigue intacta (no se pierde ni se cierra), que no aparece ningún
  overlay (`.fixed.inset-0`) en ningún momento, y que con la consulta abierta
  el submit del antecedente/patología/laboratorio se ve en `.btn-secondary`
  mientras "Guardar consulta" queda como el único `.btn-primary` visible —
  sin errores de consola.

- Cartel de alergias visible al abrir la ficha del paciente (RF-17)
- Sistema de diseño con modo claro/oscuro (`design-system.md`)
- **"Últimas consultas" (`/consultas/recientes`, `UltimasConsultas.jsx`)**: feed
  global de las consultas más recientes de TODOS los pacientes juntas (no una por
  paciente), para poder ver de un vistazo lo que se va cargando sin entrar ficha
  por ficha — pedido explícito del cliente. Botón "Últimas consultas" en las
  acciones del header de `Pacientes.jsx`. Trae hasta `LIMITE = 50` filas
  (`supabase.from('consultas').select('*, pacientes(id, nombre, apellido, dni),
  profesionales!profesional_id(nombre)').is('eliminado_en', null).order('fecha',
  { ascending: false }).limit(LIMITE)`) — sin paginación ni filtros, no se pidió;
  si en algún momento hace falta ver más de las últimas 50 o buscar por
  paciente/fecha, ahí se agrega (mismo patrón de filtros que
  `HistorialMovimientos.jsx` si hace falta reusar algo).

  **Por qué ordena por `fecha` y no por `created_at`** (`consultas` tiene las dos
  columnas): en esta tabla son equivalentes en la práctica — `fecha` se fija una
  única vez al crear la consulta (`fecha: new Date().toISOString()` en
  `ConsultaEntryForm.jsx`) y la edición nunca la toca, así que ya representa el
  momento real de carga, no una fecha clínica editable/backdateable. Se usa
  `fecha` en vez de `created_at` por consistencia con el resto de la app (ficha
  del paciente, `ConsultaCard`), no porque haya una diferencia real entre las dos acá.

  **Es de solo lectura a propósito**: no tiene "Editar"/"Eliminar" — esas acciones
  siguen viviendo únicamente en `HistoriaClinica.jsx`, donde ya está resuelto el
  selector de "¿quién edita?" y la auditoría (ver "CRUD de las tablas clínicas"
  más abajo); duplicar esa lógica acá solo para una vista de repaso no aportaba
  nada. Cada tarjeta linkea a la ficha completa del paciente
  (`/pacientes/:id`) para editar o ver el resto de la historia clínica.
  `ConsultaFeedCard` es una copia adaptada de `ConsultaCard`
  (`HistoriaClinica.jsx`) — mismos campos (`CAMPOS_CONSULTA`, signos vitales),
  pero con el nombre del paciente como encabezado (en vez de la fecha sola) y sin
  documentos adjuntos ni botones de acción. Se duplicó en vez de extraer un
  componente compartido porque las dos versiones divergen en varios puntos a la
  vez (props, si tiene o no acciones, si muestra el paciente) — no valía la pena
  la abstracción para dos usos.

- **Buscador cruzado por Medicación/Patología** (`/busqueda`,
  `BusquedaClinica.jsx`, botón "Buscar por medicación/patología" en las
  acciones del header de `Pacientes.jsx` **únicamente** — pedido explícito del
  cliente; hubo una versión previa con el mismo botón también en el header de
  `Medicamentos.jsx`, se sacó de ahí a pedido del cliente, queda solo en
  Pacientes): caso real motivador — "¿qué
  pacientes toman tal medicamento?" ante un recall o un cambio de stock. Busca
  sobre las tablas ESTRUCTURADAS `medicacion`/`patologias` (`ilike('nombre',
  '%query%')`, insensible a mayúsculas y parcial), **no** sobre el campo de texto
  libre `consultas.medicacion` — a propósito, es otro dato (lo indicado en una
  visita puntual, no la lista viva de qué toma el paciente hoy — ver la
  aclaración ya documentada en el modelo de datos de `medicacion`).

  Selector de modo ("Medicación"/"Patologías", mismo estilo de botones que
  "¿Quién atiende?") + campo de texto (dispara la búsqueda solo, sin botón
  "Buscar" — debounce de 300ms, mismo patrón que la búsqueda de paciente por DNI
  en `SalidaStockModal.jsx`, y un mínimo de 2 caracteres antes de consultar la
  base, para no salir a buscar en cada primera tecla) + checkbox para ampliar el
  filtro de estado. `CONFIG_MODO` en `BusquedaClinica.jsx` separa explícitamente
  qué columnas/estados corresponden a cada tabla — **no comparten forma**:
  `medicacion` tiene `dosis`/`fecha_inicio` y por defecto solo busca
  `estado = 'Activa'` (checkbox "Incluir suspendidas" suma `'Suspendida'`);
  `patologias` tiene `fecha_diagnostico` (no usado acá) y por defecto busca
  `estado in ('Activa', 'Controlada')` (checkbox "Incluir resueltas" suma
  `'Resuelta'`) — pedir una columna que no existe en la tabla del otro modo
  (`dosis` en `patologias`, `fecha_diagnostico` en `medicacion`) tira error, así
  que cada modo arma su propio `select()`. Las dos queries filtran
  `is('eliminado_en', null)`, mismo criterio que el resto del sistema con estas
  tablas (ver "CRUD de las tablas clínicas" más abajo).

  Cada fila de resultado es un registro que matcheó (no un paciente agrupado —
  si un paciente tiene dos coincidencias aparece dos veces, cada una con su
  propio detalle), con nombre/apellido/DNI del paciente y el detalle puntual que
  coincidió: en Medicación, "Nombre Dosis — Estado desde MM/AAAA" (mes/año
  nomás, no día completo — alcanza para "hace cuánto" en una línea compacta;
  **esto es un formato de PANTALLA nuevo, no confundir con la regla de PDF
  DD/MM/AAAA de la sección de arriba**, esa es específica a exportaciones); en
  Patologías, "Nombre — Estado". Ordenado client-side por apellido/nombre del
  paciente después de traer los resultados (no vía `.order()` de Supabase —
  PostgREST no ordena de forma simple por una columna de un recurso embebido
  como `pacientes(apellido)`, y el volumen esperado por búsqueda es chico, así
  que ordenar en el navegador es más simple y no hace falta optimizarlo). Cada
  fila linkea directo a `/pacientes/:id`.

- **RF-19 implementado — Exportar historia clínica a PDF** (`src/lib/pdfExport.js`,
  `ExportarPdfModal.jsx`, botón "Exportar PDF" en las acciones del header de
  `HistoriaClinica.jsx`): generado 100% en el navegador con **pdfmake** (elegido
  sobre una captura de pantalla — se rompe con documentos de varias páginas — o
  jsPDF puro — mucho más manual para tablas/paginación). Al hacer clic se abre
  `ExportarPdfModal.jsx`, un selector simple con dos variantes: **Completo** o
  **Resumen**.

  **`pdfmake` 0.3.11 — cómo se importa, no es el patrón clásico de tutoriales
  viejos de la librería**: el build para navegador vive en
  `pdfmake/build/pdfmake.js` (el `main` del paquete, `js/index.js`, es para Node
  con `pdfkit` — no sirve acá) + las fuentes en `pdfmake/build/vfs_fonts.js`. Se
  importan los dos con `import()` dinámico (nunca en el top-level de ningún
  módulo) porque entre los dos pesan ~1.8MB — code splitting real: Vite los
  separa en sus propios chunks (`pdfmake-*.js`/`vfs_fonts-*.js`) que solo se
  piden la primera vez que alguien exporta un PDF, no en la carga inicial de la
  app. Registro de fuentes explícito, sin depender del side-effect global que
  trae `vfs_fonts.js`: `pdfMake.addVirtualFileSystem(vfs)` a mano, en vez de
  dejar que `vfs_fonts.js` se autoregistre pisando `window.pdfMake` (funciona,
  pero depende del orden de imports de forma implícita). Fuente por defecto:
  Roboto (la que trae pdfmake), cubre español sin problema — el único ajuste
  hecho a propósito fue escribir "Saturación O2" en vez de "Saturación O₂" en
  los signos vitales del PDF (el subíndice Unicode ₂, U+2082, no está
  garantizado en el subset de la fuente). Verificado con un smoke test real
  fuera de Vite (`node` + `require('pdfmake/build/pdfmake.js')`) que confirmó un
  PDF válido (`%PDF-1.3`) de varias páginas con header/footer/tablas/listas/
  paginación antes de dar el feature por terminado — no alcanzaba con que
  `pnpm build` compilara sin errores, dado que la interacción entre el bundle
  UMD de pdfmake y el import dinámico de Vite era nueva en este proyecto.

  **`src/lib/pdf.js` — infraestructura compartida entre TODAS las exportaciones
  a PDF de la app** (no solo historia clínica — también las dos de medicamentos,
  ver más abajo en "Medicamentos y stock"): `cargarPdfMake()`/`generarPdf()`
  (el import dinámico + registro de fuentes de arriba, memoizado — una segunda
  exportación en la misma sesión no vuelve a pagar el costo del import),
  `formatFechaAR()`/`formatFechaHoraAR()` (ver el recuadro de formato de fecha
  más abajo), `documentoBase()` (armazón común: tamaño de página, header/footer
  repetidos, estilos), `piePaginaInstitucional` (el texto "Generado el..." fijo,
  correcto en TODAS las exportaciones porque viven en un solo lugar),
  `tituloSeccion`/`subtituloSeccion`/`tablaClaveValor`/`lineaSeparadora`/
  `valorOTexto`/`slugArchivo` y el diccionario `ESTILOS_PDF`. Se extrajo a un
  módulo aparte (no vivía ahí originalmente) al agregar las exportaciones de
  medicamentos, porque en ese momento dejó de ser código exclusivo de
  `pdfExport.js` — lo que sí queda sin compartir es la construcción de cada
  documento puntual (`construirPdfCompleto`/`construirPdfResumen` en
  `pdfExport.js`, `construirPdfHistorialMedicamento`/`construirPdfReporteGeneral`
  en `pdfExportMedicamentos.js`), porque ahí sí diverge demasiado entre los
  casos de uso como para valer una abstracción común.

  **Formato de fecha, regla no negociable para CUALQUIER exportación a PDF de
  esta app**: siempre DD/MM/AAAA (y DD/MM/AAAA HH:MM cuando hay hora), nunca
  MM/DD/AAAA — pedido explícito del cliente. `formatFechaAR()`/
  `formatFechaHoraAR()` en `src/lib/pdf.js` arman el string a mano
  (`getDate()`/`getMonth()`/`getFullYear()` con `padStart`), a propósito **sin
  pasar por `toLocaleDateString`/`toLocaleString` con `dateStyle`/`timeStyle`**
  — esas opciones devuelven fechas en prosa ("13 sept 2026"), no el formato
  numérico pedido, y aunque se pidiera el formato numérico por otra vía
  (`Intl.DateTimeFormat` con `day`/`month`/`year` numéricos), el orden exacto
  puede depender del entorno donde corra — construirlo a mano es la única
  forma de garantizarlo siempre igual. **Esto es intencionalmente distinto
  del formato en PANTALLA** (`Pacientes.jsx`, `HistoriaClinica.jsx`,
  `Medicamentos.jsx`, `HistorialMovimientos.jsx`, etc., que siguen usando
  `toLocaleDateString('es-AR', { dateStyle: 'medium' })` o similar sin que
  nadie lo haya pedido cambiar) — no confundir las dos cosas ni "corregir" el
  formato en pantalla por analogía con esta regla; el pedido fue específico a
  los PDFs.

  **De dónde sale el contenido**: `datos` es literalmente el mismo estado que ya
  tiene cargado `HistoriaClinica.jsx` (`paciente`, `antecedentes`, `patologias`,
  `medicacionHabitual`, `consultas`, `resultadosLab`, `documentos`) — no hay un
  fetch propio del modal de exportación. Como esos fetches YA filtran
  `is('eliminado_en', null)` (ver "CRUD de las tablas clínicas" más abajo), el
  PDF nunca puede incluir un registro dado de baja lógicamente sin ningún
  código extra en `pdfExport.js` — la exclusión sale gratis de reusar el estado
  de la página, no es una regla que haya que mantener aparte.

  **Diferencia de contenido entre las dos variantes** (para no confundir cuál
  pedir):
  - **Completo** (`construirPdfCompleto`): pensado como registro/archivo — TODO
    el historial. Datos de identificación completos (los 12 campos de
    `pacientes`, sin `id`), antecedentes agrupados por tipo (mismo orden que
    `TIPOS_ANTECEDENTE`), patologías (todas, con estado), medicación habitual
    (toda, activa y suspendida, con fechas), historial de consultas en **orden
    cronológico ascendente** (al revés que en pantalla, que muestra la más
    reciente primero — acá se invierte con `[...consultas].reverse()` porque
    para leer una evolución de punta a punta importa el orden real en que
    pasó), resultados de laboratorio agrupados por tipo de examen (mismo orden
    que `TIPOS_EXAMEN`), y una lista de documentos adjuntos por nombre + fecha
    de carga (`documentos.created_at`) **sin embeber los archivos** — son solo
    una referencia, el archivo real sigue accesible desde el sistema (bucket
    privado con URL firmada, como siempre).
  - **Resumen** (`construirPdfResumen`): pensado como pantallazo rápido antes de
    una consulta, no como archivo — datos básicos (nombre, DNI, fecha de
    nacimiento/edad, sexo, teléfono, grupo sanguíneo — **no** el resto de los
    campos de `pacientes`, esos quedan para el Completo), fecha de la última
    consulta registrada (`consultas[0]`, ya viene ordenado por fecha
    descendente), patologías ACTIVAS únicamente, medicación habitual ACTIVA
    únicamente, alergias, y los signos vitales de la consulta más reciente
    (`consultas[0]`) — si no hay consultas cargadas, cada sección lo dice
    explícitamente en vez de quedar en blanco.

  **Reglas comunes a las dos variantes**: encabezado repetido en cada página
  (nombre completo + DNI + número de página, vía la función `header` de
  pdfmake — se recalcula sola en cada página, no hay que paginar contenido a
  mano) y pie de página fijo ("Generado el [fecha y hora] — Sistema de
  Historia Clínica, Círculo de Retirados y Pensionados de la Policía de Entre
  Ríos", con la fecha calculada UNA sola vez al armar el documento, no en cada
  llamada a la función `footer`, para que diga lo mismo en todas las páginas).
  **Ninguna de las dos incluye nada de `auditoria` ni de quién cargó/editó cada
  registro** — ni siquiera "Cargado por" (que si se muestra en pantalla para
  Antecedentes) — el PDF es el estado clínico actual, no el registro interno
  de cambios.

  `src/lib/pdfExport.js` duplica `CAMPOS_CONSULTA` y `signosVitales()` en vez de
  importarlos de `HistoriaClinica.jsx` — mismo criterio ya documentado arriba
  para por qué `UltimasConsultas.jsx` tampoco los comparte: un módulo de
  `src/lib` no debería depender de una página, y ya hay precedente de que estas
  dos pequeñas listas no valen la abstracción compartida entre sus usos
  actuales. Si aparece un cuarto lugar que las necesite, ahí sí conviene
  extraerlas a `src/lib/consultas.js`.

  **Nota de tamaño del build**: el PWA precachea todos los archivos estáticos
  del build (ver sección de PWA más abajo) — al agregar `pdfmake`, el precache
  total subió de ~565KB a ~2.3MB (aunque siguen siendo dos chunks aparte que
  solo se DESCARGAN bajo demanda la primera vez que se exporta un PDF, el
  service worker los cachea de entrada en el install). Coherente con la
  política ya existente de "precachear todo lo estático del build" — no se
  cambió esa config para esto, sería una decisión aparte si en algún momento
  el tamaño total del precache se vuelve un problema real.

**Sacado por pedido del cliente**: RF-20 ("Próximos controles", `/proximos-controles`,
`ProximosControles.jsx`) — no lo necesitan. Se sacó la ruta, el link del header de
Pacientes y la página entera. El campo `proximo_control` en `consultas` ya no se pide en
`ConsultaEntryForm.jsx` desde un cambio anterior (junto con `pronostico`, sacado a la vez
que "Evolución" pasó a llamarse "Conclusión") — quedó la columna en la base sin uso, y el
bloque que la muestra en `ConsultaCard` (`HistoriaClinica.jsx`) sigue ahí por si alguna
consulta vieja todavía tiene el dato cargado, pero no se le agregó nada nuevo.

**Medicamentos y stock — hecho:**
- `/medicamentos`: listado con stock total por medicamento (vista `stock_por_medicamento`),
  **solo medicamentos activos**. Buscador por marca comercial (`nombre`) o `droga`
  (`medicamentosFiltrados`, client-side sobre lo ya cargado — mismo patrón que el
  buscador de `Pacientes.jsx`) — solo filtra la tabla, las alertas de vencimiento
  (ver el layout de dos columnas más abajo — ya no hay alerta de stock bajo
  mínimo, sacada por completo, ver "RF-25 sacado por completo" más abajo) siguen
  mirando todos los medicamentos activos sin importar la búsqueda.

  **Layout de dos columnas en desktop, alertas a la izquierda y sticky — pedido
  explícito del cliente** ("las alertas de medicamentos de lado izquierdo, que
  sigan el scroll, como en el detalle de pacientes"): mismo patrón que la
  columna izquierda de `HistoriaClinica.jsx` (cartel de alergias + datos del
  paciente) — `lg:grid lg:grid-cols-[280px_1fr] lg:gap-6 lg:items-start` con
  `lg:sticky lg:top-4` en el `<aside>` de la izquierda, que agrupa las alertas
  de vencimiento (lotes vencidos, lotes por vencer — la de stock bajo mínimo
  se sacó por completo después, ver "RF-25 sacado por completo" más abajo) en
  un solo cartel `bg-alert/10`. La columna de 280px **solo se reserva si hay
  alguna
  alerta activa** (`hayAlertas`, mismo criterio que `mostrarResumen` en
  `HistoriaClinica.jsx`) — sin nada que avisar, la tabla ocupa el ancho
  completo en vez de dejar un hueco vacío a la izquierda. Por debajo de `lg`
  se apila en una sola columna (alerta arriba, tabla abajo), sin sticky —
  mismo criterio de corte que el resto de la app. `max-w-4xl` del contenedor
  pasó a `max-w-7xl` (igual que en `HistoriaClinica.jsx`) — de más a
  propósito, pensando en la columna derecha pendiente del punto siguiente,
  para no tener que volver a ensanchar el contenedor cuando se agregue.

  **Columna derecha, pendiente — a definir con el cliente qué va ahí**: el
  pedido fue específicamente mover las alertas a la izquierda "como en
  paciente", dejando la derecha para "alguna ventana" todavía sin decidir.
  No se agregó ningún `<aside>` vacío del lado derecho a propósito —un
  placeholder sin contenido real se vería roto, no "pendiente"—, así que hoy
  el grid es de dos columnas (`[280px_1fr]`), no de tres. Cuando se decida
  qué va en esa columna, agregarla es extender el mismo patrón que ya usa
  `HistoriaClinica.jsx` (`mostrarResumen` → `lg:grid-cols-[280px_1fr_320px]`).

  **Verificado en el navegador**: Playwright temporal, cuenta institucional
  real — confirmado `position: sticky` en el aside a 1440px (se mantiene
  visible al scrollear), `position: static` (apilado) a 390px, y que el aside
  queda a la izquierda de la tabla — sin errores de consola.
- `/medicamentos/inactivos` (`MedicamentosInactivos.jsx`, link "Medicamentos dados de
  baja" en las acciones del header de `/medicamentos`): pantalla aparte con **solo**
  los medicamentos dados de baja (`eq('activo', false)` en su propio fetch, no
  reusa el estado de `Medicamentos.jsx`) — antes vivían mezclados en la tabla
  principal con una etiqueta "(dado de baja)", pero eso ensuciaba el listado del
  día a día (pedido explícito del cliente). Mismas columnas y acciones
  "Editar"/"Ver lotes" que la tabla principal, más "Reactivar"
  (`handleReactivar`, `update activo = true`) en vez de "Dar de baja" — reactivar
  saca la fila de la lista al instante (deja de cumplir el filtro).
- Edición de medicamento (`MedicamentoFormModal.jsx`, vía "Editar" en cada fila de
  cualquiera de las dos tablas): solo campos de catálogo (Marca Comercial, Droga,
  Presentación, Concentración, Stock mínimo), sin nada de stock/lote y sin ningún
  campo para `activo` — "Dar de baja"/"Reactivar" son botones dedicados en cada
  tabla (`handleDarDeBaja` en `Medicamentos.jsx`, `handleReactivar` en
  `MedicamentosInactivos.jsx`), hacen baja lógica (`activo`), nunca `DELETE` — ver
  reglas de CRUD arriba.
- "Ver lotes" por medicamento (`LotesMedicamentoModal.jsx`): edición/borrado de un lote
  solo si no tiene movimientos asociados (`LoteFormModal.jsx` para editar). Además,
  "Dar de baja stock" (`DarDeBajaLoteModal.jsx`) por cada lote con stock > 0 — sin
  paciente, para vencidos/dañados; ver el modelo de datos de `movimientos_stock`
  más arriba para el detalle completo (`tipo: 'baja'`).

  **"+ Nuevo medicamento" (el único botón del toolbar para cargar algo, ver
  historia abajo) abre `EntradaStockModal.jsx`, no `MedicamentoFormModal.jsx`**:
  debajo del `<select>` de medicamento hay un botón propio "+ Agregar medicamento
  nuevo" (`agregandoNuevo` en el estado — **no** una opción más adentro del
  `<select>`, esa primera versión quedaba poco visible/fácil de pasar de largo) que
  esconde el select y despliega ADENTRO del mismo modal los mismos campos que la
  edición de catálogo (Marca Comercial, Droga, Presentación con "Otra"/detalle,
  Concentración, Stock mínimo), con un botón para volver ("‹ Elegir un medicamento
  existente") que restaura el select. Si se elige un medicamento existente en
  cambio, salta directo a lote/cantidad. En los dos casos el submit es uno solo:
  crea (o no) el medicamento, después el lote, después el movimiento de entrada — nunca
  hace falta abrir un segundo modal. Selector de "¿Quién registra la entrada?" (se
  agregó cuando se auditaron los usos de `session.user.id` tras pasar a login
  compartido — ver "Selectores explícitos de profesional" más abajo). El selector
  de medicamento existente excluye los inactivos.

  **El selector de medicamento existente es un combobox con filtro por teclado,
  no un `<select>` nativo — pedido explícito del cliente** ("el selector queda
  muy largo cuando hay muchos medicamentos, se debería poder escribir e ir
  filtrando"): `SelectorMedicamento.jsx`, un input de texto + lista desplegable,
  reemplaza el `<select>` que tenía antes. Sigue siendo un selector de UNA sola
  opción real — el componente expone `value` (el `medicamentoId`) igual que un
  `<select>`, escribir texto sin elegir un ítem de la lista **no** cuenta como
  selección válida (se sigue validando `!medicamentoId` en `handleSubmit`, sin
  cambios ahí). Filtra client-side por `nombre`/`droga` (mismo criterio que
  `medicamentosFiltrados` en `Medicamentos.jsx`), muestra la lista completa al
  enfocar sin haber escrito nada, y navegable con teclado (flechas + Enter elige
  el ítem resaltado — con `e.preventDefault()` en el Enter, si no mandaría el
  formulario completo en vez de elegir del desplegable). La selección por click
  usa `onMouseDown` con `preventDefault()` en vez de `onClick` — truco estándar
  de combobox: el mousedown corre ANTES del blur del input, así que el click no
  se pierde por el input perdiendo el foco a mitad de camino. Si se escribe algo
  y se hace blur sin elegir ningún ítem de la lista, el texto se descarta solo
  (vuelve a mostrar la selección anterior, o queda vacío si no había ninguna) —
  no queda un texto suelto sin ningún `medicamentoId` real detrás.

  Se armó como componente reusable (no específico de `EntradaStockModal.jsx`)
  — en una segunda vuelta, el mismo día, se aplicó también en
  `SalidaStockModal.jsx` (tenía el mismo `<select>` largo con el mismo
  catálogo). Ahí conviven bien: elegir un medicamento con
  `SelectorMedicamento` sigue disparando el `useEffect` que busca los lotes
  disponibles (depende de `medicamentoId`, no de cómo se llegó a setearlo) —
  no hizo falta tocar nada de esa lógica, solo cambiar el `<select>` por el
  combobox, igual que en `EntradaStockModal.jsx`.

  **Verificado en el navegador, sin escribir contra datos reales**: Playwright
  temporal contra `pnpm dev` con la cuenta institucional real — se confirmó que
  escribir filtra la lista en vivo, que ArrowDown + Enter elige un ítem sin
  enviar el formulario (el modal sigue abierto), que un texto sin coincidencias
  muestra "Sin resultados", y que escribir algo inválido y hacer blur revierte
  el campo solo, sin dejar texto suelto — sin errores de consola.

  **Por qué era dos botones y dejó de serlo**: originalmente "+ Nuevo medicamento"
  (crear en el catálogo) y "+ Registrar entrada" (cargar stock de algo ya
  existente) eran dos botones y dos modales separados, con un popup de puente
  ("Medicamento cargado — Volver / Registrar entrada") para pasar de uno al otro.
  En la práctica generaba fricción real — el personal no siempre sabe de memoria
  si un medicamento ya está en el catálogo, y esa indecisión hacía que no
  completaran la segunda mitad de la carga. Se probó primero una versión
  intermedia (mantener los dos botones, pero agregarle a "Registrar entrada" la
  opción de crear el medicamento inline) y **igual generaba fricción tener dos
  botones** — se terminó sacando el botón de alta-de-catálogo-sola del toolbar
  directamente. `MedicamentoFormModal.jsx` sigue existiendo como componente, pero
  ya solo se abre en modo edición (vía "Editar" en la tabla) — no como alta desde
  cero. El popup de puente ("Medicamento cargado...") y el estado que lo sostenía
  (`medicamentoCreado`, `medicamentoIdParaEntrada` en `Medicamentos.jsx`) se
  borraron, no quedaron ahí sin usar.
- Registrar salida/administración (`SalidaStockModal.jsx`): selector de "quién
  administra" (mismo patrón que consultas), paciente identificado por búsqueda de
  DNI (no un `<select>` con todos los pacientes — no escala), consulta opcional.

  **Búsqueda por DNI y reintentos (03/11/2026)**: cada búsqueda descarta las
  respuestas de peticiones anteriores, incluso si ya habían salido del debounce.
  Un DNI pendiente o con error no habilita guardar ni dar de alta. Al cambiar de
  paciente también se descartan sus consultas pendientes y la selección anterior.
  Si el alta rápida se guardó pero el movimiento falló, el reintento reutiliza al
  paciente creado. Si otra computadora registró el DNI en paralelo, se recupera
  el paciente existente y se pide verificarlo antes de reintentar la salida, sin
  pisar sus datos. `SalidaStockModal.test.jsx` reproduce el caso de mostrar a la
  vez un paciente encontrado y el alta rápida que terminaba en `pacientes_dni_key`.
  Esta corrección no requiere migraciones ni depende del acceso individual pendiente.

  **El lote se elige a mano, ya no es 100% automático — pedido explícito del
  cliente**: "los médicos sacan de cualquier lote [el que tienen físicamente a
  mano], y después al registrar la salida no se puede especificar". Antes, el
  modal solo mostraba el lote sugerido por FEFO (el que vence antes entre los
  que tienen stock) como texto informativo, y ese era el único lote posible —
  no había forma de descontar de otro aunque en la realidad la administración
  hubiera salido de un lote distinto. Ahora la misma query (`stock_por_lote`
  filtrado `gt('stock_actual', 0)`, ordenado por `fecha_vencimiento` ascendente)
  trae TODOS los lotes con stock, no solo el primero (se sacó el `.limit(1)`), y
  se muestran en un `<select>` (`lotesDisponibles`/`loteId`) con "Lote {número} —
  vence {fecha} — {stock} disponibles" por opción. **Sigue preseleccionando el
  de FEFO** (el primero de la lista, ya viene ordenada) como default razonable
  — la sugerencia no desapareció, solo dejó de ser la única opción posible. El
  aviso de "está próximo a vencer" ahora se calcula sobre el lote que esté
  seleccionado en cada momento (`loteSeleccionado`), no fijo sobre el sugerido
  original. `validarCantidadSalida()` (`src/lib/stock.js`, ver la auditoría de
  FEFO más abajo) sigue usándose igual, ahora contra `loteSeleccionado` en vez
  del lote único que antes se guardaba en el estado — no hizo falta tocar esa
  función ni sus tests, la firma no cambió.

  **Verificado en el navegador, sin escribir contra datos reales**: Playwright
  temporal contra `pnpm dev` con la cuenta institucional real — se confirmó que
  un medicamento con un solo lote muestra el selector con esa única opción, que
  uno con varios lotes (probado con 3, fechas de vencimiento distintas) los
  lista en orden ascendente de vencimiento y permite cambiar la selección sin
  errores de consola. No se guardó ninguna salida de prueba.

  **Auditoría de fechas de vencimiento, pedido explícito del cliente tras un
  caso real de un medicamento vencido con stock todavía cargado**: se revisó
  todo el manejo de `fecha_vencimiento` del módulo de stock y se encontraron
  varios problemas reales, no solo cosméticos.

  1. **Crítico, ya corregido — un lote vencido podía ser sugerido y elegido
     para una salida real**: la query de `SalidaStockModal.jsx` solo filtraba
     `stock_actual > 0`, nunca por fecha. Como se ordena ascendente por
     vencimiento, un lote YA VENCIDO (la fecha más antigua de todas) quedaba
     **primero** en la lista y era la opción preseleccionada por default al
     elegir el medicamento — el sistema ofrecía activamente un lote vencido
     para administrarlo a un paciente real. Se agregó
     `.gte('fecha_vencimiento', hoyLocalISO())` a la query — un lote vencido
     directamente no aparece más como opción, ni como sugerencia ni a mano
     (no hay ningún caso de uso real para elegirlo ahí). Si el único lote con
     stock de un medicamento está vencido, el modal muestra "No hay stock
     disponible en ningún lote" — mismo mensaje que "sin stock real", a
     propósito: un lote vencido no es stock disponible para administrar.

  2. **"Por vencer" y "vencido" eran el mismo estado, ya corregido**:
     `estaProximoAVencer()` (la función vieja, ya sacada) hacía `fecha <= hoy
     + 30 días`, que da `true` tanto para "vence en 2 semanas" como para
     "venció hace 3 meses" — el aviso "está próximo a vencer" se mostraba
     igual para un lote ya vencido, subestimando la gravedad. Se separó en dos
     funciones puras excluyentes en `src/lib/stock.js`: `loteVencido()`
     (`fecha < hoy`, HOY todavía cuenta como válido — mismo criterio "best
     before" de la industria) y `loteProximoAVencer()` (devuelve `false` si ya
     está vencido, nunca se solapan).

  3. **El cartel de alerta de `/medicamentos` mezclaba vencidos y por vencer
     en una sola lista, ya corregido**: `lotesPorVencer` (el fetch, sigue
     acotado a `fecha_vencimiento <= hoy + 30 días`) ahora se separa en
     `lotesVencidos`/`lotesProximosAVencer` con `loteVencido()`, cada uno con
     su propio título — "Lotes vencidos — sacar del stock" (en pretérito,
     "venció") arriba, "Lotes a 30 días o menos de vencer" (en presente,
     "vence") debajo.

  4. **"Ver lotes" no distinguía ningún vencido, ya corregido**:
     `LotesMedicamentoModal.jsx` mostraba "Vence {fecha}" igual para todos los
     lotes de un medicamento, sin ninguna marca visual. Ahora un lote vencido
     se muestra en pretérito ("Venció {fecha}") y en negrita
     (`text-text-primary font-semibold`, mismo tratamiento que el resto de
     los avisos de esta pantalla) — el resto sigue en presente y sin negrita.

  5. **(Menor) `EntradaStockModal.jsx` no validaba que la fecha de
     vencimiento cargada fuera futura, ya corregido**: se podía cargar sin
     querer un lote ya vencido al registrar una entrada nueva, por un error
     de tipeo, sin ningún aviso. Se agregó `min={hoyLocalISO()}` al input (day
     picker nativo) más una validación explícita en `handleSubmit` (defensa
     en profundidad — el atributo `min` es una ayuda del navegador, no una
     garantía en todos los casos).

  **`hoyLocalISO()`/`sumarDiasISO()`/`loteVencido()`/`loteProximoAVencer()`,
  todas en `src/lib/stock.js`**: `hoyLocalISO()` arma la fecha de HOY en
  `YYYY-MM-DD` a propósito sin pasar por `toISOString().slice(0, 10)` — mismo
  cuidado que `fechaLocalISO()` en `ConsumoDelMes.jsx`, porque convertir a UTC
  primero puede devolver la fecha de MAÑANA para cualquier hora de la noche en
  Argentina (UTC-3), corriendo un día el corte de "vencido" justo en el caso
  límite que más importa. Se centralizó acá porque ahora la necesitan varios
  archivos del módulo de stock, no solo una pantalla — de paso,
  `EntradaStockModal.jsx` reemplazó su `hoyISO()` local (que sí usaba
  `toISOString()`, con el mismo bug latente pero de bajo impacto ahí porque
  solo alimentaba `fecha_ingreso`, un dato informativo) por esta versión
  compartida. `elegirLoteFEFO()` (la función pura de test, no la query real)
  también se actualizó para excluir vencidos, con el mismo criterio y tests
  nuevos — no hacía falta tocar `validarCantidadSalida()`, no le compete la
  fecha.

  **Tests agregados en `stock.test.js`**: `loteVencido`/`loteProximoAVencer`
  (incluyendo el caso que motivó separarlas: un lote vencido da `false` en
  las dos, nunca las dos `true`), `sumarDiasISO` (cruzando fin de mes),
  `hoyLocalISO` (solo el formato, no se puede fijar el reloj real en un test
  puro), y dos casos nuevos de `elegirLoteFEFO` con un lote vencido con stock
  — excluido de la sugerencia aunque sea el que "vence antes" de todos, y
  `null` si el único lote con stock está vencido. Los tests de `elegirLoteFEFO`
  que ya existían (pensados para probar FEFO por STOCK, no por vencimiento)
  pasaron a recibir una fecha de referencia fija (`HOY_FIJO = '2026-01-01'`)
  en vez de depender de la fecha real del sistema — sin este cambio hubieran
  empezado a fallar solos con el tiempo, en cuanto la fecha real pasara de
  alguno de los `fecha_vencimiento` hardcodeados en esos tests viejos.

  **Verificado en el navegador contra el caso real que motivó esta
  auditoría** (Playwright temporal, cuenta institucional real, sin guardar ni
  modificar nada): con un medicamento que en producción tenía un lote
  realmente vencido y con stock todavía cargado, se confirmó que (a) el
  cartel de `/medicamentos` lo lista bajo "Lotes vencidos — sacar del stock",
  no mezclado con los por vencer, (b) "Ver lotes" de ese medicamento muestra
  "Venció {fecha}" en negrita, y (c) al abrir "Registrar salida" y elegir ese
  medicamento, el selector de lote ni siquiera aparece — el modal muestra
  directamente "No hay stock disponible en ningún lote de este medicamento",
  sin errores de consola en ningún paso.

  **Resuelto en una segunda vuelta — "dar de baja" stock vencido/dañado sin
  fingir una entrega a un paciente**: ver `movimientos_stock.tipo = 'baja'` y
  `DarDeBajaLoteModal.jsx` más abajo, en el modelo de datos de
  `movimientos_stock` y en "Medicamentos y stock — hecho".

  **Paciente no registrado (pedido explícito del cliente)**: como toda salida exige
  `paciente_id` por el constraint `salida_requiere_paciente` de la base (ver reglas
  de CRUD de `movimientos_stock` más abajo), y hay gente que va únicamente a
  retirar medicación sin hacerse nunca una consulta (nunca pasó por el alta de
  `Pacientes.jsx`), la búsqueda por DNI que no encuentra a nadie
  (`pacienteNoEncontrado`) despliega dos campos, Nombre y Apellido. Al guardar, si
  se usó ese camino, primero se hace un `insert` en `pacientes` con los 3 campos
  mínimos obligatorios del alta normal (Nombre, Apellido, DNI — mismos campos que
  `PacienteFormModal.jsx`, pasados por `capitalizarPalabras()` igual que ahí) y
  recién con el `id` que devuelve ese insert se arma el `movimiento_stock` — nunca
  se guarda un nombre suelto sin paciente real detrás. Se decidió así (y no
  agregando columnas de texto libre + relajar el constraint) para no abrir un
  segundo esquema de "paciente" en paralelo: a partir de esa salida, esa persona
  queda como cualquier otro paciente en `Pacientes.jsx` (se le puede completar el
  resto de la ficha después si vuelve). Si cambia el DNI tipeado después de haber
  cargado nombre/apellido, los dos campos se limpian solos (mismo `useEffect` que
  dispara la búsqueda) — evita el riesgo de registrar a alguien con el DNI de otra
  persona por quedar nombre/apellido viejos en pantalla.
- **RF-25 (stock bajo mínimo) sacado por completo, pedido explícito del
  cliente** — "hay medicamentos que disponen de menos de 10 y la alerta queda
  molesta": el umbral fijo `STOCK_MINIMO = 10` (agregado poco antes al sacar
  la columna `stock_minimo` por medicamento, ver el modelo de datos de
  `medicamentos` más arriba) resultó ser el problema de fondo, no solo la
  presentación — un solo número para todo el catálogo no tiene sentido cuando
  varios medicamentos manejan un stock normal por debajo de 10 unidades, así
  que la alerta terminaba disparando todo el tiempo para ítems que no tenían
  ningún problema real. Se sacó de punta a punta, no solo el cartel: el
  cartel "Stock por debajo del mínimo" en `/medicamentos`, la negrita
  (`font-semibold`) que resaltaba la cifra de stock bajo mínimo en cada fila
  de la tabla, `medicamentosBajoMinimo` en `Medicamentos.jsx`, y la constante
  `STOCK_MINIMO` en `src/lib/medicamentos.js` (quedó sin ningún uso, se borró
  en vez de dejarla a medio usar, mismo criterio ya aplicado antes con
  `MedicacionEntryForm.jsx`/`src/lib/medicamentos.js` viejo). La columna
  `Stock total` de la tabla principal sigue mostrando el número tal cual,
  sin ningún estilo condicional — es información, no una alerta. Lotes a 30
  días o menos de vencer (RF-26) no se tocó, sigue funcionando igual.
- Historial de movimientos **global**, todos los medicamentos juntos
  (`HistorialMovimientos.jsx`, `/medicamentos/historial`, botón al lado del
  título en el header de `/medicamentos`, mismo estilo que "Medicamentos" en el
  header de Pacientes — no colgado de cada medicamento): fecha y hora,
  medicamento, tipo — badge con borde + fondo suave (10% opacidad) en `success`
  para entrada y en `alert` para salida, texto siempre `text-text-primary` en
  negrita (nunca el color de acento como color de letra, mismo criterio que el
  resto de la app: ver "Contraste de color de texto" más abajo) —, lote, cantidad,
  saldo acumulado
  **por medicamento** (se calcula agrupando los movimientos por medicamento_id
  y recorriendo cada grupo en orden cronológico — mezclar el saldo de
  medicamentos distintos no tendría sentido — sobre todos los movimientos, no
  solo los que pasan el filtro activo), quién lo registró, paciente (con link a
  su ficha, solo en salidas) y consulta asociada (con link, solo si tiene
  `consulta_id`). Filtros por medicamento, tipo y rango de fechas. Cada fila
  tiene un "Corregir este movimiento" que pre-completa el movimiento
  compensatorio (`CorregirMovimientoModal.jsx`) — ver detalle en la regla de
  CRUD de `movimientos_stock` más arriba.

- **Exportar a PDF (`src/lib/pdfExportMedicamentos.js`), dos variantes — pedido
  explícito del cliente, misma librería que RF-19 (pdfmake), reusando la
  infraestructura compartida de `src/lib/pdf.js`. Un solo punto de entrada,
  unificado a propósito con el mismo criterio de UX que el selector de RF-19
  ("Completo"/"Resumen" en la ficha del paciente)**: un único botón "Exportar
  PDF" en el header de `HistorialMovimientos.jsx` abre
  `ExportarMovimientosPdfModal.jsx`, que ofrece las dos variantes como
  opciones a elegir (mismo look que `ExportarPdfModal.jsx`: dos botones con
  título + descripción) — reemplazó una primera versión con dos botones
  sueltos en dos lugares distintos de la pantalla (uno condicional al lado de
  los filtros, otro en el header), que no eran consistentes con el patrón ya
  establecido para el paciente. **Ninguna de las dos variantes depende de los
  filtros puestos en `HistorialMovimientos.jsx` en ese momento** — cada una
  pide sus propios datos en un segundo paso dentro del mismo modal (mismo
  criterio de disclosure progresivo que ya usa "+ Agregar medicamento nuevo"
  en `EntradaStockModal.jsx`, en vez de abrir un modal nuevo encima del
  selector). Primera versión de "Historial de este medicamento" SÍ dependía
  del filtro "Medicamento" de la pantalla de fondo (quedaba deshabilitado sin
  uno elegido ahí) — se sacó esa dependencia a pedido del cliente: ahora el
  segundo paso tiene su propio selector de medicamento, precargado con lo que
  estuviera elegido en el filtro de la pantalla si había algo (conveniencia,
  vía `filtroInicial`), pero completamente editable sin salir del modal.

  1. **"Historial de un medicamento"**: segundo paso
     (`paso === 'historialMedicamento'`) con selector de Medicamento
     (obligatorio) + Tipo y rango de fechas (opcionales, a diferencia del
     filtro de la pantalla que son independientes) — sin tocar Tipo/fechas
     exporta el historial completo del medicamento elegido. Al confirmar,
     filtra `movimientos` (el array completo, sin depender de
     `movimientosFiltrados` de la pantalla) con el mismo criterio que ese
     filtro de pantalla — medicamento + tipo + rango — pero SIN la búsqueda
     por DNI/quién registró (esa es una conveniencia de la tabla en pantalla,
     no de esta exportación). El PDF documenta qué filtro se usó
     (`textoFiltrosAplicados()`, línea "Filtros aplicados — Tipo: … · Desde: …
     · Hasta: …", o "historial completo del medicamento" si no se tocó
     ninguno). Contenido: encabezado con nombre + concentración + presentación
     (`identificarMedicamento()` + `formatearPresentacion()`, mismos helpers
     de `src/lib/medicamentos.js` — nunca nombre solo), la tabla de
     movimientos (ver columnas más abajo, son las mismas para las dos
     variantes) y un resumen final con total de entradas, total de salidas y
     "stock al cierre del período exportado" — este último es
     `movimientos[0].saldo` (el array llega en el mismo orden que en
     pantalla, más reciente primero, así que el primer elemento es el último
     movimiento cronológico del recorte exportado) — **no** un delta que
     arranque de cero en el período: `saldo` ya es una cifra absoluta
     calculada sobre TODO el historial real del medicamento
     (`conSaldoPorMedicamento()`), arrancar de cero en el resumen falsearía
     el stock real.

  2. **"Reporte general"**: segundo paso (`paso === 'reporteGeneral'`) con
     rango de fechas obligatorio (Desde/Hasta, los dos `required`, valida
     además que Desde no sea posterior a Hasta). Arma el PDF a partir del
     array `movimientos` completo, re-filtrado únicamente por ese rango de
     fechas — sin relación con ningún filtro de la pantalla de fondo, nunca la
     tuvo. Agrupa por `medicamento_id` (`Map`, orden final alfabético por
     `identificarMedicamento()` — predecible, no depende del orden de
     aparición de los movimientos) y **solo entran medicamentos que tuvieron
     al menos un movimiento en el rango** — nunca se lista un medicamento sin
     movimientos con una tabla vacía, porque el grupo ni siquiera se crea si
     no hay ninguna fila para él. Dentro de cada grupo, la misma tabla de
     columnas que la variante 1. Al final, un resumen general (total de
     movimientos en el período) y un ranking de medicamentos por consumo
     (suma de cantidad en salidas, descendente, excluye los que no tuvieron
     ninguna salida en el período). Página en **apaisado**
     (`pageOrientation: 'landscape'`, `documentoBase()` acepta ese parámetro y
     ajusta el ancho de las líneas separadoras/header solo — ver
     `anchoContenido()` en `pdf.js`) — con 9 columnas de datos, retrato
     quedaba demasiado apretado; esto no se pidió explícitamente pero es una
     decisión de implementación directa, no una interpretación del contenido.

     **Se puede llegar a este paso ya precargado**, desde "Consumo del mes"
     (ver más abajo) — `ExportarMovimientosPdfModal.jsx` acepta
     `pasoInicial`/`fechasIniciales` (opcionales, `undefined` en el uso normal
     desde el botón "Exportar PDF" de esta misma pantalla) para abrir
     directo en `reporteGeneral` con Desde/Hasta ya escritos. Sigue siendo una
     precarga nomás — el PDF no se genera solo, el usuario confirma con
     "Generar PDF" como siempre.

  **Regla importante, a propósito DISTINTA de la de RF-19 (historia clínica
  del paciente) — no mezclar los dos criterios**: acá **NO se excluye nada por
  `medicamentos.activo = false`**. Un medicamento dado de baja (ver reglas de
  CRUD de medicamentos más arriba) tiene un historial de movimientos real y
  válido — dar de baja el medicamento del catálogo no vuelve inválidos sus
  movimientos pasados, así que sigue apareciendo en el reporte general si cae
  dentro del rango de fechas consultado. Esto es lo opuesto al criterio de
  `pdfExport.js` (historia clínica), donde SÍ se excluye todo lo que tiene
  `eliminado_en` no nulo, porque ahí una baja lógica representa una
  corrección/error, no un hecho real que deba seguir aparte. Ninguna de las
  dos exportaciones de medicamentos necesita filtrar nada de todos modos:
  `movimientos_stock` no tiene baja lógica propia (es un libro contable
  inmutable, ver reglas de CRUD más arriba) — no hay ningún `eliminado_en`
  que filtrar ahí, a diferencia de las tablas clínicas del paciente.

  **Columnas de la tabla de movimientos, iguales en las dos variantes**
  (`tablaMovimientos()`): Fecha y hora, Tipo, Lote (número + vencimiento),
  Cant., Registró, Paciente, Consulta, Motivo, Saldo — mismo orden que las
  columnas de `HistorialMovimientos.jsx` en pantalla. Para que el encabezado
  con presentación funcione, el `select` de Supabase de esa página tuvo que
  sumar `presentacion, presentacion_detalle` al embed de `medicamentos` (antes
  solo pedía `nombre, concentracion`) — tanto en la query de `medicamentos`
  (para resolver el medicamento elegido en el filtro aun sin movimientos) como
  en la de `movimientos_stock` (para el encabezado de cada grupo del reporte
  general).

- **"Consumo del mes"** (`/medicamentos/consumo-mes`, `ConsumoDelMes.jsx`,
  botón "Consumo del mes" en las acciones del header de
  `HistorialMovimientos.jsx` — pedido explícito del cliente; estuvo primero en
  el header de `Medicamentos.jsx`, se movió a `HistorialMovimientos.jsx` a
  pedido del cliente por quedar más cerca de "Exportar PDF"/"Reporte general",
  con los que se relaciona directamente — ver el link entre las dos pantallas
  más abajo. Su propio botón de volver ("← Volver a historial de movimientos")
  también se actualizó para reflejar este nuevo punto de entrada, ya no dice
  "Volver a medicamentos"): pantalla aparte, autocontenida — trae su
  propia consulta acotada a `movimientos_stock` (solo `tipo = 'salida'` desde
  el 1° del mes en curso, columnas mínimas) en vez de reusar el estado de
  `HistorialMovimientos.jsx`, porque acá alcanza con muchos menos datos y no
  vale la pena cargar el historial completo solo para esto.

  **Período, siempre 1° del mes en curso hasta hoy, sin selector** — se
  recalcula solo cada vez que se entra a la pantalla porque este componente se
  remonta entero en cada navegación (calcularlo en el cuerpo del componente ya
  alcanza, no hace falta ningún mecanismo extra). `fechaLocalISO()` arma el
  string `YYYY-MM-DD` leyendo los componentes de fecha en horario LOCAL
  (`getFullYear()`/`getMonth()`/`getDate()`), a propósito sin pasar por
  `toISOString().slice(0, 10)` — eso convierte a UTC primero, y en Argentina
  (UTC-3) puede devolver la fecha de MAÑANA para cualquier hora de la noche,
  corriendo todo el rango un día (mismo tipo de bug que ya se cuidó en el resto
  de la app, ver `formatFechaAR` en `pdf.js`). La consulta a `movimientos_stock`
  filtra `.gte('fecha', `${primerDiaMes}T00:00:00`)` sin cota superior — no
  hace falta un `.lte()` "hasta hoy" porque `fecha` se fija una sola vez al
  crear el movimiento (siempre "ahora", nunca backdateable), así que nunca
  puede existir un movimiento a futuro.

  **Solo entran medicamentos con al menos una salida en el mes**: mismo truco
  que el reporte general en PDF — el grupo por medicamento se crea recién
  cuando aparece la primera fila que matchea (`Map`), así que un medicamento
  sin salidas simplemente nunca tiene entrada, no hace falta filtrarlo aparte.
  Orden descendente por total de unidades consumidas (empate alfabético por
  nombre, para que el orden sea predecible). Columnas: Marca Comercial +
  Concentración (separadas, mismo criterio ya documentado para
  `Medicamentos.jsx`/`HistorialMovimientos.jsx` — hay lugar para las dos en la
  misma fila), total de salidas del mes, y stock actual (`stock_por_medicamento`,
  la misma vista que ya usa `Medicamentos.jsx`).

  **"Ver reporte completo en PDF" reusa el Reporte general (Variante 2) que ya
  existe, no duplica nada de esa lógica**: el botón navega a
  `/medicamentos/historial` con `state: { abrirReporteGeneral: true, desde:
  primerDiaMes, hasta: hoy }` (mismo patrón de navegación con `state` que
  `Pacientes.jsx` → `HistoriaClinica.jsx` usa para `abrirNuevaConsulta`).
  `HistorialMovimientos.jsx` lee ese `location.state` en un `useEffect` y abre
  `ExportarMovimientosPdfModal` con `pasoInicial="reporteGeneral"` y
  `fechasIniciales={{ desde, hasta }}` — el modal salta directo al paso de
  fechas ya completado, sin pasar por el selector de variante. Todo el resto
  (armado del PDF, agrupación por medicamento, ranking) sigue viviendo
  exclusivamente en `pdfExportMedicamentos.js`, sin tocar. Es solo una
  precarga de navegación — el usuario todavía tiene que confirmar "Generar
  PDF" en el modal, no se descarga nada automáticamente al hacer clic en el
  link.

- **Auditoría de "registrar salida" — reporte real de los médicos: "no pudimos
  registrar una segunda salida para el mismo paciente"**. Se revisó el flujo
  completo (`SalidaStockModal.jsx`) y la hipótesis de que hubiera alguna
  restricción sobre `paciente_id` en el código o en la base:

  **No hay ninguna restricción de unicidad sobre `paciente_id`, ni en el
  código ni documentada en el esquema** — `movimientos_stock` no tiene (ni
  debería tener) ningún constraint que limite cuántas filas de tipo `salida`
  puede haber para el mismo paciente; cada salida es una fila independiente,
  sin relación con las anteriores del mismo paciente más allá de compartir la
  columna. Se descartó esta hipótesis por revisión de código, no se pudo
  correr una consulta directa contra `information_schema` (no tengo acceso a
  la base, solo la anon key — ver "Ping anti-pausa" más abajo sobre por qué
  ni siquiera con la anon key se puede introspeccionar el esquema completo).

  **La sugerencia de lote por FEFO sí avanza correctamente al siguiente lote
  cuando el anterior se agota**: `SalidaStockModal` vuelve a montarse de cero
  cada vez que se abre (`{showSalidaModal && <SalidaStockModal .../>}` —
  `Medicamentos.jsx` cierra el modal después de cada salida exitosa,
  `handleMovimientoRegistrado` llama `cerrarModal(false)`), así que la query
  de sugerencia (`stock_por_lote` filtrado `gt('stock_actual', 0)`, ordenado
  por `fecha_vencimiento` ascendente) se dispara de nuevo, en vivo, contra la
  base — nunca reusa un valor viejo de una salida anterior. Un lote que llegó
  a stock exactamente 0 queda automáticamente afuera de esa sugerencia por el
  `gt` (no `gte`). Esto asume que `stock_por_lote`/`stock_por_medicamento` son
  vistas normales de Postgres (recalculan en cada consulta), no vistas
  materializadas — no se pudo confirmar cuál de las dos son porque no hay
  acceso a la base para revisar el esquema; si en algún momento se sospecha
  de datos de stock desactualizados de verdad (no solo este reporte puntual),
  es el primer punto a confirmar con el usuario mirando el dashboard de
  Supabase.

  **Nota posterior**: esta sección describe el estado de cuando el lote era
  100% automático (un único lote sugerido, sin poder elegir otro). Después se
  agregó la posibilidad de elegir el lote a mano — ver "El lote se elige a
  mano" en la sección de Medicamentos y stock más arriba —, pero el mecanismo
  de fondo que describe este párrafo (la query en vivo, el `gt` que saca los
  lotes en 0) sigue siendo exactamente el mismo, ahora aplicado a la lista
  completa de lotes con stock en vez de a uno solo.

  **Bug real encontrado y corregido, aunque no se pudo confirmar que sea LA
  causa del reporte** (no hay logs ni forma de reproducirlo contra datos
  reales): el botón "Registrar salida" solo se deshabilitaba con
  `disabled={loading}` — no contemplaba `buscandoLote` (el estado que cubre
  la consulta asíncrona a `stock_por_lote` disparada al elegir el
  medicamento). Si alguien completaba el resto del formulario y confirmaba
  antes de que esa consulta terminara, `loteSugerido` todavía valía `null` en
  ese instante y el submit fallaba con "Este medicamento no tiene stock
  disponible en ningún lote" — un falso negativo, con stock real disponible.
  Corregido: `disabled={loading || buscandoLote}`.

  **Extraída a `src/lib/stock.js` la lógica pura detrás de la sugerencia FEFO
  y la validación de cantidad**, mismo criterio que
  `combinarCampos`/`combinarSimple` en `laboratorio.js` — permite testear el
  ALGORITMO sin mockear Supabase, aunque en producción la sugerencia de lote
  sigue saliendo de la consulta en vivo a la vista `stock_por_lote` (no de
  esta función — la vista SQL no está versionada, así que esta es la forma de
  tener el comportamiento esperado bajo test):
  - `calcularStockPorLote(movimientos)` — dado un array de filas tipo
    `movimientos_stock` (`lote_id`/`tipo`/`cantidad`), sea la misma cuenta que
    hace la vista (suma de entradas menos suma de salidas, por lote).
  - `elegirLoteFEFO(lotes)` — mismo filtro/orden que la query real
    (`stock_actual > 0`, `fecha_vencimiento` ascendente, primero); devuelve
    `null` si ningún lote tiene stock.
  - `validarCantidadSalida(loteSugerido, cantidad)` — extraída de
    `handleSubmit` en `SalidaStockModal.jsx` (que ahora la llama en vez de
    tener las dos validaciones inline) para poder testearla.

  **Decisión del cliente sobre el caso "la cantidad pedida supera el lote
  FEFO sugerido"**: se consultó explícitamente antes de tocar nada (no había
  ningún auto-split implementado, y no se iba a asumir cuál de las dos
  alternativas — dividir automáticamente entre dos lotes, o rechazar con un
  mensaje claro). El cliente eligió **mantener el rechazo** (ya era el
  comportamiento existente) pero con un mensaje más accionable: pasó de "El
  lote sugerido solo tiene X unidades disponibles." a "Este lote solo tiene X
  unidades disponibles — registrá el resto en una segunda salida." — le dice
  al usuario qué hacer, no solo por qué falló. **No se implementó ninguna
  división automática entre lotes** — si una salida real necesita más
  unidades de las que tiene el lote FEFO, hay que registrarla en dos
  operaciones separadas (la segunda va a sugerir el lote siguiente sola, una
  vez que la primera deja al anterior en 0 o por debajo de lo pedido).

  **Tests agregados** (`src/lib/stock.test.js`, sumados a la suite
  existente): cobertura de `calcularStockPorLote`/`elegirLoteFEFO`/
  `validarCantidadSalida` por separado, más dos tests de flujo completo que
  reproducen exactamente los escenarios pedidos — "dos salidas seguidas para
  el mismo paciente con stock suficiente" (funciona sin problema, sin
  ninguna restricción cruzada entre ambas) y "una salida que deja un lote en
  stock exactamente 0" (el lote desaparece de la sugerencia FEFO
  automáticamente, la siguiente salida recae sola en el próximo lote por
  vencer, sin que nadie tenga que elegirlo a mano) — que es también la
  cobertura del punto (a) de "qué pasa cuando un lote llega a 0" pedido en la
  auditoría de FEFO.

### Tests automatizados (Vitest)

`pnpm test` (o `pnpm test:watch`). Alcance **deliberadamente acotado**, no confundir con
"la app está testeada": cubre lógica pura de `src/lib/*.js` (sin DOM, sin mocks de
Supabase) — `dni.test.js`, `pacientes.test.js`, `medicamentos.test.js`, `laboratorio.test.js`, `stock.test.js`
(FEFO y validación de cantidad de `SalidaStockModal.jsx`, ver la auditoría de "registrar
salida" más arriba). Se agregaron tests de componentes para los borradores y el guardado
de Nueva consulta con jsdom y Supabase simulado (ver sección de borradores más abajo).
No hay tests end-to-end contra Supabase; esos flujos se siguen probando a mano.

La razón de por qué se empezó por acá: es donde vive la lógica con más historial real de
bugs sutiles — en particular, el atajo de "Perfil lipídico" (`GRUPOS_CARGA` en
`laboratorio.js`) que separa una carga en 4 filas con tipos reales de la base. Se
extrajeron `combinarCampos`/`combinarSimple` de `LaboratorioEntryForm.jsx` a
`laboratorio.js` como funciones puras exportadas específicamente para poder testearlas — si
alguna vez se renombra un campo de `TIPOS_EXAMEN` sin actualizar el atajo, un test lo nota
acá en vez de fallar como un `CHECK constraint` en producción.

`vite.config.js` tiene un bloque `test` compartido con la config de Vite (mismo alias `@`).
`.github/workflows/ci.yml` corre `lint` + `test` + `build` en cada push/PR — es la única
automatización de este repo con `on: push` en vez de `schedule` (a diferencia del ping y el
backup, que corren solos por tiempo).

**Si se agrega más cobertura más adelante**: lo siguiente en la lista de prioridad no es
"más de lo mismo" en `src/lib`, sino un test de humo (`@testing-library/react` + mocks de
`supabase-js`) para el flujo de alta de paciente y el de nueva consulta — son los dos
flujos que se usan todos los días.

### Backup automático de la base (GitHub Actions)

`.github/workflows/backup-db.yml` — corre todos los domingos (`workflow_dispatch` también
disponible para probarlo a mano), hace `pg_dump` contra la base vía `SUPABASE_DB_URL`
(connection string del **Session pooler** — el modo transaction pooler no soporta bien
`pg_dump`) y sube el resultado (`backup-YYYY-MM-DD.sql`) a un repositorio **separado**,
`pereyrajuanig/hc-circulo-backups`, dentro de una carpeta `backups/` — a propósito NO a
este repo, para no mezclar código fuente con volcados de datos de salud reales en la misma
historia de git.

Necesita dos secrets en este repo (mismo lugar que los del ping: Settings → Secrets and
variables → Actions → "New repository secret", **el usuario los configura a mano**):
- `SUPABASE_DB_URL` — connection string de Postgres (Project Settings → Database →
  Connection string → Session pooler en el dashboard de Supabase). Es más sensible que la
  anon key: da acceso directo a la base, no pasa por RLS.
- `BACKUP_REPO_TOKEN` — un token (fine-grained personal access token) con permiso de
  escritura sobre `pereyrajuanig/hc-circulo-backups` únicamente, no sobre este repo.

Ninguno de los dos secrets queda expuesto en los logs ni en el archivo de backup: se pasan
por variable de entorno (`env:`) en vez de interpolarse directo en el comando, así que ni
siquiera aparecen en el texto del step tal como lo muestra el log de Actions (a diferencia
del ping, que interpola `secrets.SUPABASE_ANON_KEY` directo en el `curl` y depende del
enmascarado automático de GitHub). `pg_dump` tampoco imprime la connection string en su
salida — ni en el `.sql` generado ni en sus mensajes de error.

**Nota para el futuro**: el dump es de la base completa (todos los schemas, no solo
`public`), así que también incluye tablas internas de Supabase como `auth.users` (con
hashes de contraseña). Si en algún momento el repo de backups pasa a tener colaboradores
que no deberían ver eso, conviene pasar a `pg_dump --schema=public` para limitar el volcado
a los datos de la app.

**Gotchas reales que ya pasaron al armar este workflow, en orden**:
1. Secret vacío (`SUPABASE_DB_URL` o `BACKUP_REPO_TOKEN` mal cargado/con typo en el
   nombre) hace que `pg_dump ""` intente conectarse por socket Unix local en vez de tirar
   un error de credenciales — síntoma engañoso: "connection to server on socket ... failed",
   nada que ver con el secret a simple vista. Por eso el paso "Verificar que los secrets no
   lleguen vacíos" corre antes de intentar el dump.
2. `pg_dump: aborting because of server version mismatch` — el `postgresql-client` que
   trae Ubuntu por default va atrás del Postgres que corre Supabase (Ubuntu 16.x vs.
   Supabase 17.x), y `pg_dump` se niega a volcar un servidor más nuevo que él mismo. Se
   instala `postgresql-client-17` desde el repo oficial de PGDG.
3. Instalar la 17 con apt **no alcanza**: el runner ya trae una 16.x de fábrica, y ese
   symlink de `pg_dump` en el PATH le gana al de la 17 recién instalada (no queda claro
   por qué el `update-alternatives` de `postgresql-common` no lo pisa — probablemente la
   16 de la imagen no está registrada en ese sistema de alternatives). La solución
   definitiva es llamar al binario por ruta absoluta,
   `/usr/lib/postgresql/17/bin/pg_dump`, nunca `pg_dump` a secas. Si en el futuro Supabase
   pasa a Postgres 18, hay que subir el "17" en dos lugares: el nombre del paquete apt y
   esta ruta.

### PWA (vite-plugin-pwa)

Configurado en `vite.config.js`. El único objetivo es poder "instalar" la app en las
computadoras del consultorio (ícono propio, abre en su propia ventana sin barra de
direcciones del navegador) — **no agrega soporte offline**, sigue siendo una decisión de
diseño explícita que la app no funciona sin internet (ver "Decisiones clave de diseño" al
principio de este archivo).

- **`registerType: 'prompt'`, NO `'autoUpdate'`** — pedido explícito del cliente, cambio
  posterior a la elección inicial de `'autoUpdate'` (que sí se actualizaba sola en segundo
  plano). El motivo es el rediseño "cuaderno continuo" de Consultas
  (`ConsultaEntryForm.jsx`, ver "Estado actual del desarrollo" más arriba): un médico puede
  tener una nota larga sin guardar en la línea de tiempo, y con `'autoUpdate'` una
  actualización de versión podía recargar la página en segundo plano sin avisar y perderla,
  sin que el usuario tuviera forma de evitarlo. Con `'prompt'`, el service worker nuevo
  queda instalado pero **NUNCA se activa solo** — se lo activa únicamente cuando el usuario
  confirma, nunca automáticamente.

  **`src/components/ActualizacionDisponible.jsx`** — el banner que expone esa decisión al
  usuario, montado una sola vez en `App.jsx` (fuera de las rutas, junto a `AuthProvider` —
  no depende de en qué pantalla está el usuario ni de si está logueado). Usa
  `useRegisterSW()` de `virtual:pwa-register/react` (el hook oficial de
  `vite-plugin-pwa` para React): `needRefresh` pasa a `true` cuando el service worker
  detecta una versión nueva y la deja en estado "waiting" (instalada, sin activar), y recién
  ahí aparece el banner — "Hay una versión nueva disponible" + un botón "Actualizar". Al
  tocarlo, `updateServiceWorker(true)` manda el mensaje `SKIP_WAITING` al service worker en
  espera (eso SÍ lo activa) y dispara la recarga de la página con la versión nueva. Sin ese
  clic, el service worker viejo sigue sirviendo la app indefinidamente — no hay timeout ni
  reintento automático que fuerce la actualización por su cuenta.

  **Requiere `workbox-window` como dependencia explícita** (`pnpm add -D workbox-window`,
  agregado a `package.json`) — `virtual:pwa-register/react` lo importa internamente, pero
  `vite-plugin-pwa` lo declara como peer dependency opcional, así que con pnpm (linking
  estricto) no queda accesible desde el código de la app si no se agrega a mano. Sin este
  paso, `pnpm build` falla con `Rolldown failed to resolve import "workbox-window"` — gotcha
  real que pasó al implementar esto, documentado acá para no repetirlo.

  **Estilo del banner, colores del design system**: `bg-surface border border-primary` +
  texto `text-text-primary` (no `text-primary` — ver "Contraste de color de texto" más
  arriba: los colores de acento como `primary` no cumplen contraste como color de TEXTO,
  solo sirven para fondo/borde/ícono; `text-text-primary` es el token correcto para texto
  legible). El botón "Actualizar" es `.btn-secondary`, **no** `.btn-primary` — a propósito,
  por RNF-01 (como mucho un botón primario visible por pantalla): este banner puede
  aparecer flotando sobre CUALQUIER pantalla, incluidas las que ya tienen su propio
  primario (ej. "+ Nueva consulta" en la ficha del paciente) — un segundo `.btn-primary` ahí
  competiría con ese botón en vez de ser una acción secundaria y no intrusiva, que es
  justamente el pedido ("banner chico y no intrusivo"). Posición `fixed bottom-4` (no
  arriba): el `Header.jsx` de cada pantalla no es `sticky`, así que un banner fijo arriba
  competía más fácilmente con su contenido (título, botones, el menú desplegable en mobile)
  que uno fijo abajo.

  **Verificado, con una limitación real que quedó documentada en vez de forzada**: se armó
  un build de producción (`pnpm build` + `pnpm preview`, Playwright temporal) y se confirmó
  (a) el service worker se registra sin errores de consola, (b) el banner NO aparece en una
  carga normal sin actualización pendiente, y (c) modificando `dist/sw.js` en disco para
  simular un deploy nuevo y forzando `registration.update()`, el banner SÍ aparece —
  confirmando que la detección de versión nueva funciona y que en NINGÚN momento de estas
  pruebas la app se recargó sola sin un clic (el requisito de seguridad central del pedido).
  Confirmar el último paso — que el clic en "Actualizar" completa la recarga con la versión
  nueva — de punta a punta resultó poco confiable de simular en Chromium headless con un
  solo tab y un parche de archivo a mitad de sesión (temporización interna de
  `workbox-window` sensible a cuánto tiempo pasa entre el registro inicial y la
  actualización detectada, no reproducible de forma consistente fuera de un deploy real);
  `useRegisterSW`/`updateServiceWorker(true)` es el patrón oficial documentado por
  `vite-plugin-pwa` para exactamente este caso, así que se confía en la implementación de la
  librería para ese último tramo — si en el uso real el botón "Actualizar" no recargara,
  sería lo primero a verificar con una build desplegada real (dos versiones consecutivas en
  Vercel), no algo para forzar en local.

  **Chequeo periódico cada 5 minutos (antes 30 — bajado en una segunda vuelta a
  pedido explícito del cliente, mismo mecanismo, sin cambiar ninguna otra parte
  de la lógica)** — problema real que
  motivó esto: por default, el navegador solo revisa si `sw.js` cambió cuando la página se
  recarga o navega; si alguien deja la PWA abierta sin cerrarla nunca (el caso normal en el
  consultorio — la computadora queda prendida con la app abierta todo el día), el banner de
  "hay una versión nueva" no aparece hasta que la cierre y la vuelva a abrir, aunque haga
  días que se desplegó un cambio. `ActualizacionDisponible.jsx` arma un chequeo manual en
  `onRegisteredSW` (**no** `onRegistered`, que está deprecado en `vite-plugin-pwa`) — patrón
  oficial que documenta la librería para este caso exacto, con los mismos resguardos:
  `setInterval` cada `INTERVALO_CHEQUEO_MS` (5 min = `5 * 60 * 1000`) que:
  1. No hace nada si `registration.installing` ya está en verdadero — no pisa una
     instalación en curso con otro chequeo superpuesto.
  2. No hace nada si `!navigator.onLine` — sin conexión el `fetch` de abajo fallaría igual,
     esto solo evita un error de red de más en la consola sin necesidad.
  3. Pide `sw.js` con `fetch(swUrl, { cache: 'no-store', headers: { cache: 'no-store',
     'cache-control': 'no-cache' } })` — sin esto, el propio navegador podría devolver una
     copia cacheada del archivo y el chequeo creería que no cambió nada aunque el servidor
     ya tenga una versión nueva.
  4. Solo si la respuesta da `200`, llama a `registration.update()` — recién ahí el
     navegador compara bytes contra el service worker instalado; si difiere, dispara
     exactamente el mismo camino de siempre (`onNeedRefresh` → `needRefresh` → el banner
     aparece), nunca activa nada solo. **Esto no cambia el comportamiento "prompt" ya
     pedido antes** — el chequeo periódico solo repite la pregunta "¿hay algo nuevo?" cada
     5 minutos en vez de depender de un cierre/apertura de pestaña; la decisión de
     activar sigue siendo 100% del usuario, tocando "Actualizar".

  **Verificado en el navegador**: build de producción + `pnpm preview` + Playwright
  temporal, espiando `window.setInterval` antes de que cargara cualquier script de la app
  para confirmar sin ambigüedad que se registra un intervalo de `300000` ms (5 min) — sin
  alterar su comportamiento real, solo observándolo — y que el service worker se sigue
  registrando sin errores de consola. No se simuló el paso de 5 minutos reales (ni tenía
  sentido esperar eso en una verificación local) — el código del callback en sí es
  suficientemente simple (cuatro condicionales + un `fetch`) como para revisarlo por
  lectura con confianza, una vez confirmado que el `setInterval` se arma con el delay
  correcto y sin errores al montar.
- El service worker que genera (`generateSW`, default del plugin) **solo precachea los
  archivos estáticos del propio build** (JS/CSS/HTML/íconos). A propósito no tiene
  `runtimeCaching` para el dominio de Supabase — cualquier llamada a la base o a Auth sigue
  yendo siempre a la red, nunca a una copia cacheada. Verificado corriendo `pnpm build` y
  greppeando `dist/sw.js` por "supabase": no aparece. Si en algún momento se agrega
  `runtimeCaching`, hay que mantener esa regla — cachear una respuesta de Supabase
  significaría poder mostrar datos clínicos desactualizados (ej. una alergia que ya no
  está, o una que se cargó y no aparece) sin que se note que es una copia vieja.
- Íconos en `public/` (`pwa-192x192.png`, `pwa-512x512.png`, `maskable-icon-512x512.png`,
  `apple-touch-icon.png`, `favicon-96x96.png`), generados desde
  `src/assets/Logo-Circulo_FondoTransparente.png` con `scripts/generar-iconos-pwa.cjs`
  (script de uso único, no corre en el build — necesita `sharp` como dependencia temporal:
  `pnpm add -D sharp`, correr el script, `pnpm remove sharp`). El ícono maskable tiene más
  margen que los demás porque el SO lo recorta a círculo/rounded-square.
- Se aprovechó para reemplazar el favicon genérico de la plantilla de Vite
  (`favicon.svg`/`icons.svg`, ya borrados) por el logo real, y corregir `lang="en"` →
  `lang="es-AR"` en `index.html` (quedaba del template, la app entera está en español).

### Ping anti-pausa de Supabase (GitHub Actions)

`.github/workflows/ping-supabase.yml` — corre cada 3 días (`workflow_dispatch` también
disponible para probarlo a mano) y hace un `GET` a `/rest/v1/pacientes?select=id&limit=1`.
Como pega sin sesión (solo con la anon key) y RLS exige autenticación, siempre devuelve
`200` con una lista vacía — no expone ningún dato real, pero para Supabase cuenta igual
como actividad, que es lo único que importa para no pausar el proyecto del plan gratuito
a los 7 días sin llamadas a la API. 3 días deja margen de sobra sin depender de que el cron
corra exactamente a tiempo.

**Dos gotchas reales que ya pasaron, por si se vuelve a tocar este archivo**:
1. Mandar solo el header `apikey` da `401` — el gateway de Supabase exige `apikey` Y
   `Authorization: Bearer <la misma anon key>` juntos, no alcanza con uno solo. El cliente
   `supabase-js` manda los dos automáticamente por eso nunca se nota en la app; en un `curl`
   a mano hay que agregarlo explícitamente.
2. Pegarle a la RAÍZ `/rest/v1/` (sin tabla) también da `401` con la anon key, aunque los
   headers estén bien — esa ruta expone el esquema completo (OpenAPI) y Supabase la bloquea
   para anon, exige `service_role`. Por eso el ping apunta a una tabla real
   (`pacientes?select=id&limit=1`) en vez de a la raíz — NUNCA cambiar esto por la
   `service_role key` para "simplificar", la anon key alcanza y es la que corresponde acá.

Necesita dos secrets en GitHub (Settings → Secrets and variables → Actions →
"New repository secret", **el usuario los configura a mano, yo no tengo forma de leer el
`.env` ni de setear secrets del repo**):
- `SUPABASE_URL` — mismo valor que `VITE_SUPABASE_URL` en `.env`
- `SUPABASE_ANON_KEY` — mismo valor que `VITE_SUPABASE_ANON_KEY` en `.env`

### CRUD de las tablas clínicas: editar + baja lógica + auditoría (RNF-09/RNF-10)

**Aplica a `consultas`, `antecedentes`, `resultados_laboratorio`, `patologias` y
`medicacion`** (esta última tuvo una vuelta atrás real: perdió y después recuperó su
edición/baja desde la UI — ver el modelo de datos de `medicacion` más arriba para el
detalle completo, hoy vuelve a seguir este patrón de lleno). **`pacientes` queda
explícitamente AFUERA de todo este patrón** — no tiene
`eliminado_en`/`eliminado_por`, no tiene fila en `auditoria`, y no hay ni va a haber un
botón de eliminar en el listado de pacientes. Un paciente nunca se borra, bajo ningún
mecanismo, lógico o físico — es una decisión de diseño explícita, no un olvido.

**El estándar de baja lógica en tablas clínicas es `eliminado_en` (timestamptz, NULL =
activo) + `eliminado_por` (uuid → `profesionales.id`)** — no una columna `activo`. Esto
tuvo una vuelta atrás real: en una iteración se agregó por error una columna `activo` a
las tres tablas que existían en ese momento (confundiéndola con el patrón de
`medicamentos.activo`, que es un mecanismo distinto — ver más abajo), sin saber que
`consultas`/`antecedentes` ya tenían `eliminado_en`/`eliminado_por` de una migración
anterior. Se revirtió: `activo` se eliminó de las tres, y `resultados_laboratorio` sumó
`eliminado_en`/`eliminado_por` para igualar el patrón de las otras dos. `patologias` y
`medicacion` nacieron después ya siguiendo esta convención desde el principio. **Si se
agrega una tabla clínica nueva en el futuro que necesite baja lógica, usar
`eliminado_en`/`eliminado_por` — no `activo` —, para ser consistente con esta convención
ya establecida.**

**Auditoría (tabla genérica `auditoria`)**: antes de cada UPDATE de edición y antes de
cada baja lógica en estas cinco tablas, se inserta una fila en `auditoria` con el estado
COMPLETO del registro tal como estaba antes del cambio — `eliminado_en`/`eliminado_por`
dicen cuándo y quién borró, pero no qué decía el registro antes. Columnas reales de
`auditoria` (confirmadas por `information_schema.columns`, no asumidas): `id` (uuid, PK),
`tabla` (text), `registro_id` (uuid), `accion` (text: `'editar'` o `'eliminar'`),
`usuario_id` (uuid → `profesionales.id`), `valores_anteriores` (jsonb — el registro entero
tal como venía, incluyendo columnas embebidas del select si las tenía), `fecha`
(timestamptz, default `now()`). RLS solo permite insert/select, nunca update/delete —
mismo criterio que `movimientos_stock`: un libro contable, no un dato editable. Helper
compartido: `registrarAuditoria()` en `src/lib/auditoria.js`.

**Orden de operaciones, a propósito — auditoría primero, cambio real después**: si el
insert en `auditoria` falla, se corta ahí (se muestra el error y no se hace el UPDATE) en
vez de dejar pasar un cambio sin auditar. Ver el patrón repetido en
`ConsultaEntryForm.jsx`, `AntecedenteEntryForm.jsx`, `PatologiaEntryForm.jsx`,
`EditarResultadoLaboratorioModal.jsx`, `EditarMedicacionModal.jsx` y los cinco
`confirmarEliminar*` de `HistoriaClinica.jsx` (`confirmarEliminarMedicacion` se
había borrado junto con la sección de gestión de `medicacion` y se volvió a
agregar cuando se reintrodujo la edición/baja — ver el modelo de datos más
arriba).

**`usuario_id` de la auditoría es siempre el profesional elegido en el selector de la
pantalla ("¿quién atiende?"/"¿quién edita?"/"¿quién carga?"), nunca la sesión de Auth** —
mismo criterio que el resto de la app desde que el login pasó a ser una cuenta compartida
(ver "Selectores explícitos de profesional" más arriba). `ConsultaEntryForm.jsx` y las
bajas de las cinco tablas ya tenían un selector de profesional por otras razones
(trazabilidad médico-legal de "quién atendió", o el modal compartido
`ConfirmarConProfesionalModal.jsx`) y ese mismo valor se reutiliza como `usuario_id` de la
auditoría.

**Dos variantes distintas de "¿quién carga/edita?", no confundir una con otra**:
- **Inmutable tras la carga** (`antecedentes.usuario_id`, `medicacion.usuario_id`,
  `resultados_laboratorio.usuario_id`): el selector aparece siempre (alta y edición), pero
  solo el de ALTA se guarda en la columna del registro — el de edición alimenta
  ÚNICAMENTE la fila de `auditoria` de ese cambio puntual, la columna original nunca se
  reescribe. `AntecedenteEntryForm.jsx` muestra el mismo
  selector con label dinámico ("¿Quién carga?" al dar de alta, "¿Quién edita?" al editar)
  para dejar claro el rol distinto; `LaboratorioEntryForm.jsx` (alta) y
  `EditarResultadoLaboratorioModal.jsx` (edición) son directamente dos componentes
  separados que logran lo mismo. `medicacion` sigue el mismo criterio pero con el alta en
  un lugar distinto — vive en el quick-add de `ConsultaEntryForm.jsx`, no en un componente
  dedicado — y la edición en `EditarMedicacionModal.jsx`, que jamás toca `usuario_id`, solo
  lo usa para la fila de `auditoria` de ese cambio puntual.
- **Se reescribe en cada edición** (`consultas.profesional_id`, `patologias.usuario_id`):
  ahí "quién atendió/cargó" es en sí mismo dato clínico editable (corregir quién atendió
  realmente), no solo metadato de auditoría — el mismo valor sirve para las dos cosas: se
  guarda como columna del registro (pisando el anterior) Y se reutiliza como `usuario_id`
  de la fila de auditoría cuando la operación es una edición. `ConsultaEntryForm.jsx` y
  `PatologiaEntryForm.jsx` siguen este patrón.

  Cuál usar para una tabla nueva: si la columna representa **contenido clínico** que
  puede necesitar corrección (como "quién atendió"), reescribir. Si es **metadato de
  quién cargó el dato originalmente** (más parecido a una firma de alta), inmutable.

**Edición de `resultados_laboratorio`, una simplificación deliberada**: a diferencia de
`LaboratorioEntryForm.jsx` (que arma el resultado combinando varios campos — ver
`combinarCampos`/`combinarSimple` en `src/lib/laboratorio.js` — según el tipo de examen),
`EditarResultadoLaboratorioModal.jsx` edita directo el texto YA combinado que quedó
guardado (`tipo_examen` de solo lectura, `fecha` y `resultado` editables). No reconstruye
el formulario multi-campo original a partir del texto guardado — eso requeriría un
parser inverso de `combinarCampos` (separar por " · ", volver a partir cada
"Campo: valor unidad"), fràgil y con más superficie de bugs que el valor que aporta. Una
vez guardada, una fila es `(tipo_examen, resultado, fecha)` sin importar si salió de un
campo simple, de un examen con varios campos, o de una fila del atajo "Perfil lipídico" —
las tres se editan igual, con este mismo modal.

**Todo lugar que consulte `consultas`, `antecedentes`, `resultados_laboratorio`,
`patologias` o `medicacion` para listar/mostrar tiene que filtrar
`is('eliminado_en', null)`** — no alcanza con arreglarlo solo en `HistoriaClinica.jsx`.
Lugar que ya lo filtra, además de ahí: el selector de "consulta relacionada" en
`SalidaStockModal.jsx` (consultas). Si se agrega un nuevo lugar que lea estas tablas, hay
que acordarse de este filtro.

**Gotcha real que ya pasó**: agregar `eliminado_por uuid references profesionales(id)` a
`consultas` le dio a esa tabla una SEGUNDA foreign key hacia `profesionales` (la primera es
`profesional_id`, "quién atendió"). PostgREST no puede adivinar sola cuál usar para un
embed simple como `.select('*, profesionales(nombre)')` y tira "Could not embed because
more than one relationship was found" — hay que desambiguar con
`profesionales!profesional_id(nombre)` (nombre de la columna FK en `consultas`, no el de
la tabla). Se corrigió en `HistoriaClinica.jsx` y `ConsultaEntryForm.jsx`. Si se agrega un
`eliminado_por`/otra FK a `profesionales` en alguna otra tabla que ya embebe
`profesionales` en algún select, va a hacer falta el mismo `!nombre_columna`.

`documentos` de una consulta borrada **no se tocan** — ni se borran de Storage ni de la
tabla. Antes (con `DELETE` físico) sí se borraban los archivos al eliminar la consulta;
eso violaba la misma regla de retención para los documentos adjuntos (un estudio escaneado
también es parte de la historia clínica). Ahora, al ocultarse la consulta padre, sus
documentos simplemente dejan de ser alcanzables desde la UI (no se listan, porque
`consultaIds` sale de las consultas ya filtradas) pero siguen existiendo intactos en la
base y en el bucket — igual criterio que "ocultar, no destruir".

No hay UI de "papelera"/recuperar un registro borrado, ni una pantalla para visualizar
`auditoria` todavía — no se pidió, y no es necesario para cumplir la normativa (que exige
conservar el dato, no necesariamente poder restaurarlo o consultarlo desde la
aplicación). Si hace falta recuperar algo o revisar el historial de cambios de un
registro puntual, por ahora es una consulta manual en Supabase. Si en algún momento hace
falta una pantalla para esto, `auditoria` ya tiene todo lo necesario (`tabla` +
`registro_id` da el filtro, `valores_anteriores` da el diff contra el estado actual).

**`medicamentos.activo` es un mecanismo distinto, no tocar por analogía con lo de
arriba**: es de catálogo (dar de baja un medicamento para que no se pueda elegir en
nuevas entradas), no de retención legal de datos clínicos — no lleva auditoría, no usa
`eliminado_en`/`eliminado_por`, y está bien que sea así. La confusión entre estos dos
patrones fue justamente el error que generó la vuelta atrás documentada arriba.

### Responsive (celular/tablet)

La app es responsive de punta a punta — probado, no solo asumido (ver "Cómo se probó"
más abajo). El uso principal sigue siendo las 2 computadoras de escritorio del
consultorio; el celular/tablet importa por dos razones que NO son el consultorio: se
puede llegar a consultar la ficha de un paciente fuera de ahí, y es parte del portfolio
del desarrollador (no puede verse rota en una demo).

**Bug real que motivó esta auditoría**: el header de cada pantalla (logo + título +
link destacado + `ThemeToggle` + 1-2 botones más) usaba `flex justify-between
items-center` sin `flex-wrap` — a los anchos de celular (~375-390px) el contenido no
entraba y los botones quedaban superpuestos entre sí, ilegible. No era un caso límite:
pasaba en TODAS las pantallas con más de un botón en el header, siempre.

**Dónde se traza la línea entre "colapsado" y "en una fila" — `lg` (1024px), no `sm`
ni `md`**: se armó `src/components/Header.jsx`, un componente único que usan las 6
pantallas (antes cada una tenía su propio `<header>` duplicado). Por debajo de `lg`
(o sea, en CUALQUIER celular y CUALQUIER tablet, tanto vertical como horizontal) el
link destacado + `ThemeToggle` + los botones de la derecha se colapsan en un menú
hamburguesa; a partir de `lg` se muestran todos en una fila, como antes. La razón de
elegir `lg` y no `sm`/`md`: el header más cargado (Pacientes: link "Medicamentos" +
toggle + "Próximos controles" + "Cerrar sesión") mide bastante más de 768px de ancho
sumando todo — colapsarlo recién en `md` hubiera dejado tablets en portrait con el
mismo bug que motivó esto. Se verificó con capturas reales (Playwright, instalado
temporalmente solo para esto y desinstalado después) que a 1024px ese header, el más
cargado de los cinco, entra completo en una fila con margen de sobra. `lg` es
conservador a propósito: prioriza "nunca más superposición" por sobre "mostrar la fila
completa lo antes posible".

**Nota — el ejemplo de arriba quedó desactualizado, no la verificación en sí**: "Próximos
controles" ya no existe (se sacó, ver RF-20 en "Estado actual del desarrollo") — hoy el
header con más elementos es `Pacientes.jsx` (navLink "Medicamentos" + "Últimas
consultas" + "Buscar por medicación/patología" + "Cerrar sesión"), mismo total de 4
elementos que el que se verificó en su momento, pero con al menos una etiqueta bastante
más larga ("Buscar por medicación/patología" vs. "Próximos controles") — la cantidad de
botones sigue dentro de lo probado, el ancho exacto en píxeles no. Por debajo de `lg`
no hay ningún riesgo (colapsa a hamburguesa igual). Si en algún momento un header se ve
apretado en desktop a `lg` justo, conviene repetir la verificación con Playwright (mismo
método de arriba) en vez de asumir que sigue sosteniendo — más aún si se le siguen
agregando botones a algún header.

Los botones del menú desplegable son full-width y mantienen el mínimo táctil de 44px
(`min-h-11` en los que no usan ya `.btn-primary`/`.btn-secondary`, que lo traen incluido)
— no se redujo el tamaño de nada para "hacer entrar" más contenido en mobile.

**Tablas**: no todas usan el mismo patrón, a propósito, según el caso:
- Pacientes (`Pacientes.jsx`) — lista de tarjetas por debajo de `sm`, tabla completa
  ordenable desde `sm` (patrón que ya existía, sin cambios).
- Medicamentos y el historial de movimientos de stock — tabla real con
  `overflow-x-auto` alrededor: el scroll horizontal queda contenido adentro de esa
  tabla, nunca se lleva puesta la página entera. El historial tiene 11 columnas —
  convertirlo en tarjetas apiladas sería una tarjeta gigante por movimiento, peor que
  scrollear la tabla.
- Historial de laboratorio (dentro de la ficha del paciente) no es una tabla, es una
  lista — ya envuelve texto largo de forma natural, no necesitó cambios.

**Formularios y modales**: ya usaban en su mayoría `grid-cols-1 sm:grid-cols-2` (o
similar) y filas de botones con `flex-wrap` — la mayoría no tenía el bug. Se
encontraron y corrigieron dos casos puntuales sin ese fallback:
`EntradaStockModal.jsx` (la fila "Fecha de vencimiento"/"Cantidad" era `grid-cols-2`
fijo, sin bajar a una columna en mobile) y `LotesMedicamentoModal.jsx` (la fila de
cada lote no tenía `flex-wrap`, así que "Ya tiene salidas registradas" — el texto más
largo posible ahí — podía forzar overflow en vez de bajar de línea).

**Cómo se probó** (no alcanza con "debería andar" después del bug real de arriba): se
armó una ruta temporal (`/_debug`, en `App.jsx`) que renderizaba los 5 headers reales
sin necesitar login, se instaló Playwright de forma temporal (`pnpm add -D playwright`
+ `pnpm dlx playwright install chromium`) y se sacaron capturas reales a 375/390/768/
1024/1280px, incluyendo el menú desplegable abierto. Confirmado visualmente que no hay
superposición en ningún ancho y que el corte a `lg` es seguro. Todo lo temporal (ruta,
página de debug, scripts de captura, la dependencia de Playwright) se sacó después de
verificar — no queda nada de esto en el repo.

### Performance — revisión puntual, no una reescritura (pedido explícito del cliente)

Tres cambios concretos, deliberadamente acotados: **sin paginación ni capas de caché** —
el volumen real de esta clínica (3 profesionales, un consultorio) no lo justifica
todavía. Si en algún momento la cantidad de pacientes/medicamentos crece mucho, ahí se
reconsidera; hasta entonces, agregar esa complejidad sería público objetivo, no una
necesidad real.

1. **Fetches en paralelo en la ficha del paciente**: ya estaban bien —
   `HistoriaClinica.jsx` dispara paciente, antecedentes, patologías, medicación,
   consultas y resultados de laboratorio con un solo `Promise.all`, no `await`
   secuencial (así fue desde que se armaron esas seis secciones, no fue necesario
   tocar nada acá). El único fetch que va DESPUÉS (`documentos`) es una dependencia
   real, no una paralelización perdida: necesita los `id` de las consultas que
   recién devuelve el `Promise.all` de arriba (`.in('consulta_id', consultaIds)`) —
   no hay forma de dispararlo antes sin ese dato.

2. **`select()` acotado a las columnas que se muestran, en los listados
   principales — `Pacientes.jsx` y `Medicamentos.jsx`** (no se tocaron otras
   pantallas con el mismo patrón — `HistorialMovimientos.jsx`,
   `UltimasConsultas.jsx`, `MedicamentosInactivos.jsx` — porque no se pidió, aunque
   tienen el mismo `select('*')`; si en algún momento hace falta, es el mismo
   criterio de abajo aplicado ahí):
   - `Pacientes.jsx` (`fetchPacientes`): antes `select('*')`, ahora
     `select('id, nombre, apellido, dni, telefono, fecha_nacimiento, sexo')` — el
     listado (tarjetas en mobile, tabla en desktop) no muestra ni ordena por
     dirección, contacto familiar, obra social, grupo sanguíneo, ocupación ni
     estado civil; esos campos se traen recién al abrir la ficha completa
     (`HistoriaClinica.jsx`, que sigue pidiendo `pacientes.select('*')` a propósito
     — ahí sí hacen falta todos).
   - `Medicamentos.jsx` (`fetchTodo`): los tres `select('*')` de esa pantalla
     quedaron acotados — `medicamentos` a
     `id, nombre, droga, concentracion, presentacion, presentacion_detalle,
     activo` (exactamente los campos que usan la tabla, las alertas
     de stock bajo, y los modales que reciben esta lista como prop —
     `EntradaStockModal`/`SalidaStockModal`/`MedicamentoFormModal`/
     `LotesMedicamentoModal` —, verificado grepeando cada uno antes de acotar, no
     asumido), `stock_por_medicamento` a `medicamento_id, stock_total`, y
     `stock_por_lote` (la alerta de "vencen pronto") a
     `lote_id, medicamento_id, numero_lote, fecha_vencimiento` — el filtro
     `.gt('stock_actual', 0)` sigue funcionando aunque `stock_actual` no esté en
     el `select`, porque los filtros de PostgREST se aplican sobre la tabla/vista
     completa, no sobre las columnas pedidas. De paso, `handleDarDeBaja` (el
     `update` que da de baja un medicamento) se acotó al mismo set de columnas en
     su `.select()` de retorno, para que el objeto que vuelve a `setMedicamentos`
     tenga la misma forma que el resto de la lista en memoria.

3. **`React.lazy` + `Suspense` por ruta, en `App.jsx`**: todos los componentes de
   página (`Login`, `Pacientes`, `HistoriaClinica`, `UltimasConsultas`,
   `BusquedaClinica`, `Medicamentos`, `MedicamentosInactivos`,
   `HistorialMovimientos` — se suma cada pantalla nueva a esta lista según se
   agrega, no es un número fijo) pasaron de
   `import` estático a `lazy(() => import(...))`, con un único `<Suspense
   fallback={<CargandoPantalla />}>` envolviendo todo el árbol de `<Routes>` (un
   solo boundary alcanza — no hace falta uno por ruta, React re-muestra el
   fallback en cada transición de ruta que todavía no bajó su chunk).
   `ProtectedRoute` y los providers (`ThemeProvider`/`AuthProvider`) siguen con
   import estático a propósito: son parte del shell que se necesita siempre,
   antes de saber a qué ruta se va a navegar. Confirmado con `pnpm build` que
   Vite separa cada pantalla en su propio chunk (`HistoriaClinica-*.js` 65KB,
   `HistorialMovimientos-*.js` 24KB, `Medicamentos-*.js` 22KB, etc.) y que el
   bundle principal bajó de ~586KB a ~444KB — el peso de las pantallas que no se
   visitaron en esa sesión ya no viaja en la carga inicial. Mismo criterio de
   code splitting ya usado para `pdfmake` (ver RF-19 más arriba) — ahí ya se
   había establecido el patrón de `import()` dinámico para no inflar el bundle
   principal, esto lo extiende a las pantallas enteras.

### Leyenda de Antecedentes/patologías en el formulario de consulta

Por pedido del cliente, el campo que se mostraba como "Tratamiento" en
`ConsultaEntryForm.jsx` se etiqueta "Antecedentes/patologías", tanto al crear como
al editar una consulta. Es un cambio de leyenda únicamente: conserva el campo
`tratamiento`, su guardado y los borradores existentes. No inserta filas en las
tablas `antecedentes` o `patologias`; sus formularios dedicados siguen disponibles.
Las etiquetas de lectura de consultas históricas y de los PDF no se modificaron.

### Borradores de Nueva consulta y protección al salir

`ConsultaEntryForm.jsx` guarda automáticamente cada cambio de un ALTA en
`localStorage`, con una clave por paciente (`hc:consulta-borrador:v1:<pacienteId>`).
Incluye los tres campos de texto, signos vitales, profesional explícito, medicación
habitual pendiente y el estado de sus apartados. Es un borrador local de esta
computadora/navegador: no forma parte de la historia clínica hasta confirmar el
guardado en Supabase. Se conserva al navegar, recargar, cerrar la pestaña, cerrar el
formulario con Cancelar o expirar la sesión. La app sigue requiriendo internet para
trabajar con la base; esto no agrega modo offline ni sincronización entre equipos.
Los borradores contienen texto clínico en almacenamiento local del navegador,
independiente de las políticas RLS de Supabase.

`AbrirNuevaConsulta.jsx` muestra "Tenés una consulta sin terminar" al volver a la
ficha, con Continuar/Descartar (el descarte exige confirmación). Se elimina el
borrador solo después de un guardado exitoso o de un descarte explícito; un error
de Supabase lo conserva. Si el navegador no puede almacenar el borrador, se muestra
un mensaje y el aviso al salir informa que puede perderse el texto.

`AvisoSalirConsulta.jsx` usa `useBlocker` para Atrás/Adelante y enlaces de la SPA,
con Seguir escribiendo/Salir y conservar borrador. Para cerrar o recargar utiliza
`beforeunload`, cuyo mensaje y disponibilidad controla el navegador. El guardado
local automático es la protección principal. `App.jsx` usa `createBrowserRouter`
y `RouterProvider` para habilitar el bloqueo; conserva las mismas rutas, providers,
protección de acceso y páginas lazy. La edición de consultas existentes sigue
siendo modal y no modifica ni recupera el borrador del ALTA.

Si el quick-add de medicación tuvo éxito y la consulta falló, se conserva en el
borrador la fila ya insertada. Al reintentar se reutiliza para dejar la nota en la
consulta, sin insertar otra medicación; sus campos quedan de solo lectura. Descartar
ese borrador no elimina la medicación ya registrada. `HistoriaClinica.jsx` evita
duplicarla en memoria cuando ya llegó en el fetch inicial. No se agregaron tablas
ni migraciones y el orden medicación → consulta se mantiene.

Tests de flujo con React Testing Library + jsdom en `ConsultaEntryForm.test.jsx`,
con Supabase simulado: recuperación de texto extenso y campos opcionales, aislamiento
por paciente, navegación, cierre/recarga, fallo y reintento, medicación sin duplicar,
descarte confirmado y almacenamiento no disponible. Los tests de lógica pura
siguen en Node; los de componentes optan por jsdom con un comentario por archivo.

## Comandos habituales

- `pnpm install` — instalar dependencias (NUNCA usar npm en este proyecto)
- `pnpm dev` — levantar el servidor de desarrollo
- `pnpm build` — build de producción, usar para verificar que compila antes de dar
  algo por terminado

## Flujo de Git: Pull Request obligatorio a `main` (branch protection)

**Esto reemplaza el flujo anterior de todo el historial de este proyecto** — hasta acá
el patrón por defecto era commitear y pushear directo a `main` sin abrir PR. Desde que se
configuró la protección de rama (pedido explícito del cliente), **eso ya no es posible,
ni siquiera para el owner del repo** — un `git push origin main` directo va a ser
rechazado por GitHub. Si alguna sesión anterior de este mismo documento (o el hábito de
la conversación) sugiere "commit + push a main", esa parte quedó desactualizada por este
cambio — el flujo correcto de acá en adelante es:

1. Crear una rama nueva con nombre descriptivo del cambio (`git checkout -b
   feature/nombre-del-cambio` o `fix/nombre-del-bug`, según corresponda —
   partiendo siempre de `main` actualizado), commitear ahí.
2. Pushear esa rama (`git push -u origin nombre-de-la-rama`).
3. Abrir un Pull Request hacia `main` (`gh pr create` si `gh` está instalado y
   autenticado, si no, el link que devuelve `git push` o directo en GitHub).
4. Esperar a que el check `ci` (el job de `.github/workflows/ci.yml` — lint + test +
   build, ver esa sección más abajo) quede en verde.
5. Mergear el PR (desde GitHub, o `gh pr merge` si está disponible).

**Nunca dar un cambio por "terminado" con solo pushear la rama** — hasta que el PR se
mergea a `main` con el check `ci` en verde, el cambio no llega a Vercel (que solo
despliega lo que hay en `main`). Al cerrar cualquier tarea que haya tocado código, decir
explícitamente que el cambio quedó en una rama esperando el PR/merge, no desplegado
todavía — y si no se pudo crear el PR (ver el gotcha de `gh` más abajo), dejar el link o
los pasos exactos para que el usuario lo abra a mano, no asumir que alguien más se va a
ocupar de eso.

**`gh` — instalado (`winget install -e --id GitHub.cli`) pero sin autenticar**: crear el
PR yo mismo con `gh pr create` requiere `gh auth login`, que pide un flujo interactivo
por navegador o un token — ninguna de las dos cosas es algo que deba iniciar por mi
cuenta (generar o pedir un token es una acción de credenciales que le corresponde
decidir al usuario). Mientras `gh auth status` siga sin loguear a nadie, el paso 3 cae en
el fallback: el link que imprime `git push` al pushear una rama nueva, o crear el PR a
mano desde GitHub.

**Por qué existe esto**: Vercel (donde se despliega la app) no tiene "Deployment
Checks" en el plan gratuito — sin esto, un push a `main` con el build roto se
despliega igual. La protección de rama logra el mismo resultado práctico sin pagar
nada: como Vercel solo despliega lo que hay en `main`, y a `main` no puede llegar nada
sin pasar antes por un PR con el check `ci` en verde, código roto nunca llega a estar
ahí para empezar.

**Configuración exacta de la regla** (GitHub → Settings → Branches → regla para
`main`, configurada a mano por el usuario, no por mí — ni siquiera con `gh` instalado
tengo forma de autenticarlo para aplicar esto por API, ver el gotcha de arriba):
- **Require a pull request before merging**, con **0 aprobaciones requeridas** — el
  repo tiene un solo desarrollador, exigir aprobaciones dejaría todo bloqueado sin
  nadie que pueda aprobar. Alcanza con que el PR exista.
- **Require status checks to pass before merging**, chequeo requerido: **`ci`** — OJO,
  no son tres checks separados ("lint"/"test"/"build") aunque `ci.yml` corra esos tres
  pasos: al ser un solo job (`jobs: ci:`) que los corre secuencialmente, GitHub
  reporta un único status check llamado `ci` (si `lint` falla, ni `test` ni `build`
  llegan a correr, y ese único check queda en rojo).
- **Include administrators** activado — la regla aplica incluso al owner del repo, sin
  atajos para "emergencias". Coherente con "de ahora en más el flujo pasa a ser..." —
  sin excepciones, no una sugerencia.

## Entorno y detalles a tener en cuenta

- El usuario está en Windows y formateó su PC hace poco — no asumir herramientas
  preinstaladas (Node, Git, pnpm, etc.), confirmar antes de dar por hecho
- Si PowerShell bloquea la ejecución de scripts npm/pnpm, la solución es
  `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`, o usar
  Git Bash como alternativa
- Vite solo lee `.env` al arrancar — si se edita `.env`, hay que reiniciar
  `pnpm dev` (recargar la página sola no alcanza)
- `.env` está en `.gitignore` — nunca commitear credenciales

## Preferencias de trabajo

- Cuando el usuario dice "add md", sumar lo nuevo al documento ERS (`ers-historia-clinica.md`)
- Cuando el usuario pide un "commit", dar el mensaje de commit resumiendo lo hecho
- Priorizar simplicidad: el usuario formateó su PC recientemente y está reinstalando
  herramientas de desarrollo de a poco, no asumir nada preinstalado

## Traído desde Codex (dic 2026)

- El `AGENTS.md` de Codex (septiembre 2026) quedó desactualizado: describe el login compartido con
  selectores "¿Quién atiende?", reemplazado por la identidad de sesión individual. Manda `CLAUDE.md`.
- **DNI duplicado en el alta general de pacientes (PR #29, mergeado y desplegado el 03/12/2026):**
  el formulario de Nuevo paciente mostraba el error crudo de PostgreSQL (`pacientes_dni_key`, código
  `23505`). Se aplicó el mismo criterio que el alta rápida desde salidas de medicamentos: al crear,
  avisa que ya existe una ficha con ese DNI y sugiere buscarla; al editar, avisa que el DNI pertenece
  a otra ficha. La restricción única se conserva y nunca se pisan datos automáticamente.

## Matrícula y especialidad de profesionales (05/12/2026)

Pedido explícito del cliente, con dos sellos/firmas como referencia (Dr. Mario Tizzoni —
Médico Cardiólogo — M.P. 7030; Lic. Silvestre Amanda — enfermería, Policía de Entre Ríos
Of. Ppal. — M.P. 12879) más el dato suelto de la tercera profesional por chat (Dra.
Cichitti Leticia — Médica Clínica — M.P. 7112). Es un dato legal/identificatorio
importante que faltaba mostrar, tanto en el sistema como en los PDF para imprimir.

**Columnas nuevas en `profesionales`** (migración
`202612050001_matricula_especialidad_profesionales.sql`): `matricula` y `especialidad`,
las dos `text` nullable. `matricula` se guarda SIN el prefijo "M.P." (solo el número, como
texto) — el prefijo se agrega al mostrar (`formatearMatricula()` en
`src/lib/profesionales.js`), mismo criterio que `formatearDni`/`formatFechaAR`: guardar
crudo, formatear en un solo lugar compartido. Los tres registros existentes se
actualizaron por `id` (confirmados antes por `select id, nombre from profesionales`, no
por nombre — más seguro si dos profesionales tuvieran nombres parecidos).

**`identidad_profesional_actual()` ampliada** para devolver también `matricula` y
`especialidad` (antes solo `id, nombre, debe_cambiar_password`) — es la única forma en
que el frontend conoce la identidad del profesional de la sesión (`AuthContext.jsx`), así
que sin este cambio el objeto `profesional` nunca iba a traer los campos nuevos aunque la
columna ya existiera en la tabla. Mismo patrón `security definer`/`search_path = ''` que
ya tenía, solo se amplió el `returns table` y el `select`.

**`src/lib/profesionales.js` (nuevo)**: `formatearMatricula()` y `identificarProfesional()`
— esta última arma "Nombre — Especialidad — M.P. X" filtrando los que falten (útil para
profesionales viejos que todavía no tengan especialidad/matrícula cargada).

**Dónde se usa** (identificación clínica completa, con especialidad + matrícula):
- `Header.jsx`: "Sesión de: {nombre} (M.P. X)" — compacto, solo matrícula, no especialidad
  completa, para no alargar el header.
- Atribución de una consulta, en los tres lugares que ya mostraban "Profesional: X": la
  ficha del paciente (`HistoriaClinica.jsx`, `ConsultaCard`), el feed global
  (`UltimasConsultas.jsx`) y el PDF de historia clínica (`pdfExport.js`,
  `bloqueConsulta`) — ahí sí con nombre + especialidad + matrícula completos, porque es
  justamente la identificación médico-legal que reproducen los sellos de referencia.
  Los tres `select` que embeben `profesionales(nombre)` para una consulta (el fetch de
  `HistoriaClinica.jsx`, el de `UltimasConsultas.jsx`, y el que devuelve
  `ConsultaEntryForm.jsx` después de guardar) se ampliaron a `(nombre, matricula,
  especialidad)` — si falta en alguno, la consulta recién guardada o el PDF muestran
  matrícula/especialidad vacías hasta un refetch.

**Deliberadamente fuera de alcance** (no se tocó, para no inflar el pedido): el
"Responsable: X" de `ConfirmarConProfesionalModal.jsx` (confirmación de bajas, no una
identificación clínica), el "Cargado por X" de antecedentes y los embeds de
`usuario_id` en patologías/medicación (autoría de carga de datos, no firma de un acto
médico), y toda la atribución de movimientos de stock
(`HistorialMovimientos.jsx`/`pdfExportMedicamentos.js`). Si en algún momento se pide
ahí también, es la misma receta: ampliar el `select` embebido y pasar por
`identificarProfesional()`.

## Descarte de lotes vencidos rediseñado (dic 2026)

Los profesionales usaban "Dar de baja" de la fila (que desactivaba el medicamento del catálogo)
creyendo que descartaban un lote vencido. Cambios, sin tocar la base:
- El cartel de lotes vencidos tiene un botón "Descartar vencido" por lote (abre `DarDeBajaLoteModal`
  con cantidad y motivo "Vencido" precargados).
- Verbos separados: "Desactivar medicamento" (catálogo) y "Descartar vencido/unidades" (stock).
  "Medicamentos dados de baja" pasó a "Medicamentos desactivados".
- "Desactivar medicamento" salió de la fila y quedó al pie del modal Editar, con confirmación que
  avisa si quedan stock o lotes vencidos y ofrece descartarlos.
- Las filas con lotes vencidos muestran la etiqueta "Lote vencido"; "Ver lotes" pasó a
  "Lotes y vencimientos".
