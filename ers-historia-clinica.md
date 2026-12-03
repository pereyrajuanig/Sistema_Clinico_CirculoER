# Especificación de Requisitos de Software (ERS)
## Sistema de Historia Clínica — Círculo de Retirados y Pensionados de la Policía de Entre Ríos

*Última actualización: diciembre 2026. Refleja el sistema en producción. El detalle técnico
de cada decisión está en `CLAUDE.md`; los requerimientos formales, en
`requerimientos-funcionales-no-funcionales.md`.*

---

## 1. Datos generales del proyecto

- [x] Cliente privado real — primer proyecto profesional del desarrollador
- [x] Sistema de gestión de historia clínica para uso interno de médicos y enfermera
- [x] **En producción y en uso diario** por los 3 profesionales

## 2. Usuarios y alcance de uso

- [x] 3 usuarios: 2 médicos y 1 enfermera (Amanda)
- [x] Todos con el mismo rol y los mismos permisos
- [x] Uso desde las 2 computadoras del consultorio; también responsive para celular y tablet
- [x] Conexión a internet estable → **sin soporte offline** (la PWA es solo para instalar la app)
- [x] Usuarios mayores, poco cómodos con la tecnología → prioridad absoluta en simplicidad

## 3. Alcance funcional

- [x] Cualquier profesional puede atender a cualquier paciente y ve la historia clínica completa
- [x] Sin derivaciones formales entre profesionales
- [x] Sistema cerrado: sin integración con obras sociales ni laboratorios
- [ ] *Descartado por ahora, no eliminado*: agenda/turnos y próximos controles (RF-20)
- [ ] *Descartado por ahora*: recordatorios por WhatsApp (la API oficial tiene costo por mensaje)

## 4. Autenticación y seguridad

- [x] **Acceso individual por profesional** (desde el 19/10/2026): se elige el nombre en pantalla
  y se ingresa la contraseña propia. Tres cuentas, vinculadas por `profesionales.auth_user_id`.
  La cuenta que antes se compartía quedó para Amanda; los médicos tienen cuentas nuevas
- [x] En el primer ingreso se exige cambiar la contraseña provisoria
- [x] Sesión persistente por computadora, con cierre tras **25 minutos de inactividad**
- [x] "Cambiar usuario" sin cerrar la app, respetando el aviso de consulta sin guardar
- [x] Cada carga queda registrada automáticamente a nombre de quien tiene la sesión
- [x] Sin pantalla pública de registro: las cuentas se administran desde Supabase
- [x] RLS en todas las tablas: solo profesionales autenticados y vinculados acceden a los datos
- [x] Baja lógica con auditoría en las tablas clínicas (nada clínico se borra físicamente)
- [x] Interfaz con contraste WCAG AA y botones reconocibles como tales

*Reemplazado:* el login único compartido y el selector "¿Quién atiende?" fueron etapas
intermedias. Los reemplazó el acceso individual.

## 5. Modelo de datos (vigente)

**PACIENTES** — nombre, apellido, DNI (solo dígitos, único), fecha de nacimiento, sexo (F/M),
teléfono, dirección, contacto familiar, obra social, grupo sanguíneo (selector fijo),
ocupación, estado civil. Sin borrado físico.

**ANTECEDENTES** — historia pasada: alergia, quirúrgico, familiar, hábito, vacuna.
Con resaltado de color opcional (6 colores, como el resaltador de las fichas en papel).

**PATOLOGIAS** — diagnósticos vigentes: nombre + estado (Activa / Controlada / Resuelta) +
observaciones. Mismo resaltado de color. *Reemplazó al tipo "patológico" de antecedentes.*

**MEDICACION** — medicación habitual: nombre + dosis. *Reemplazó al tipo "medicación crónica"
de antecedentes.* Distinta del campo de texto "medicación" de cada consulta.

**CONSULTAS** — fecha y hora, profesional, motivo, tratamiento (en pantalla figura como
"Antecedentes/patologías", a pedido del cliente), conclusión y signos vitales
(presión, frecuencia cardíaca, temperatura, frecuencia respiratoria, saturación, peso, talla,
glucemia). Las columnas viejas (examen físico, diagnóstico, medicación, pronóstico, próximo
control, observaciones) siguen en la base sin pedirse, por si se retoman.

**RESULTADOS_LABORATORIO** — 22 tipos de examen precargados; se carga solo el resultado.

**DOCUMENTOS** — adjuntos por consulta, en almacenamiento privado.

**MEDICAMENTOS** — catálogo: marca comercial, droga, presentación (selector fijo, incluye
"Combinado" y "Otra"), concentración, activo (dar de baja / reactivar).

**LOTES** — uno por ingreso, cada uno con su propia fecha de vencimiento.

**MOVIMIENTOS_STOCK** — libro contable inmutable: entrada, salida (siempre con paciente) y
baja (vencidos o dañados, sin paciente). El stock nunca se edita: se calcula.

**AUDITORIA** — copia completa del registro antes de cada edición o baja clínica.

**PROFESIONALES** — catálogo de las 3 personas, vinculado a sus cuentas de acceso.

## 6. Funcionalidades en producción

**Pacientes**
- [x] Listado con búsqueda (nombre, apellido, DNI) y orden por columna
- [x] Alta y edición; DNI normalizado; aviso claro si el DNI ya existe (nunca pisa datos)

**Ficha del paciente (historia clínica)**
- [x] Diseño de "cuaderno continuo": consultas en orden cronológico, la nueva al final,
  sin pestañas ni modales para cargar
- [x] Tres columnas en escritorio: datos y alergias a la izquierda, consultas al centro,
  resumen (patologías, antecedentes resaltados, medicación actual) a la derecha, fijas al scrollear
- [x] Alerta visible de alergias (RF-17)
- [x] Consulta simplificada a 3 campos de texto; signos vitales desplegables
- [x] Alta rápida de medicación habitual desde la consulta
- [x] Accesos rápidos a antecedentes/patologías y laboratorio desde la consulta en curso
- [x] **Borradores automáticos** de la consulta, con aviso al salir sin guardar
- [x] Antecedentes y patologías en una sola sección, con un único botón de alta
- [x] Laboratorio agrupado por tipo de examen
- [x] Editar y eliminar (baja lógica con auditoría) en todas las secciones clínicas
- [x] Exportar a PDF: variante Completa y variante Resumen (RF-19)

**Consultas y búsquedas**
- [x] "Últimas consultas": feed de las 50 consultas más recientes de todos los pacientes
- [x] Buscador de pacientes por medicación o patología

**Medicamentos y stock**
- [x] Catálogo con buscador por marca o droga; pantalla aparte de medicamentos dados de baja
- [x] Entrada de stock con alta de medicamento nuevo en el mismo paso; selector con filtro por teclado
- [x] **Salidas repartidas entre varios lotes**, propuestas por vencimiento y ajustables
  (operación atómica validada en el servidor)
- [x] Los lotes vencidos no se ofrecen para salidas
- [x] Baja de stock vencido o dañado, sin inventar un paciente
- [x] Corrección de movimientos con un movimiento compensatorio (nunca se edita el original)
- [x] Corrección de la cantidad de un lote que todavía no tuvo salidas
- [x] Alertas de lotes vencidos y por vencer (RF-26), en columna izquierda fija
- [x] Historial global de movimientos con filtros y exportación a PDF (por medicamento o
  reporte general por fechas)
- [x] "Consumo del mes"

*Reemplazado:* la alerta de stock bajo mínimo (RF-25) se sacó a pedido del cliente: un umbral
único no sirve para todo el catálogo.

## 7. Migración de datos

- [x] Las fichas en papel no se transcriben: al volver un paciente, se escanea su ficha y se
  adjunta como documento

## 8. Infraestructura y calidad

- [x] Supabase (plan gratuito) + Vercel, desplegado desde `main`
- [x] Pull Request obligatorio a `main` con CI (lint + tests + build) en verde
- [x] Tests automatizados con Vitest
- [x] Backup semanal automático a un repositorio privado separado
- [x] Ping anti-pausa de Supabase cada 3 días
- [x] PWA instalable, con aviso de actualización que nunca recarga sola y chequeo cada 5 minutos
- [x] Responsive para celular y tablet
- [x] Optimizaciones de rendimiento (índices, consultas en paralelo, carga diferida por pantalla)

## 9. Temas administrativos

- [x] Charla con el presidente de la entidad realizada; trabajo inicial cobrado
- [ ] Mejoras nuevas pedidas por los médicos: definir alcance y presupuesto antes de desarrollarlas

## 10. Pendientes

- [ ] Definir con el cliente qué va en la columna derecha de la pantalla de Medicamentos
- [ ] Cotizar y desarrollar las mejoras nuevas pedidas por los médicos

## 11. Preferencias de trabajo (con Claude)

- "add md" → sumar lo nuevo a este documento
- "commit" → dar el mensaje de commit resumiendo lo hecho
- SQL siempre en texto en el chat, no como archivo

---
*Documento vivo: se actualiza a medida que cambian decisiones o avanza el desarrollo.*
