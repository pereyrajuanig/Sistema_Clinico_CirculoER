# Documento de Requerimientos
## Sistema de Historia Clínica — Círculo de Retirados y Pensionados de la Policía de Entre Ríos

*Última actualización: diciembre 2026. Los requerimientos reemplazados o descartados se
conservan marcados como tales, para no perder la historia de las decisiones.*

---

## 1. Alcance del sistema

El sistema digitaliza la gestión de historias clínicas de los pacientes atendidos por los
profesionales del Círculo, y el stock de medicamentos que se entrega en el consultorio,
de forma centralizada, segura y accesible desde las computadoras del consultorio.

## 2. Actores del sistema

| Actor | Descripción |
|---|---|
| Profesional | Médico o enfermera del Círculo. Rol único: los 3 profesionales tienen los mismos permisos. Cada uno ingresa con su propia cuenta. |

## 3. Requerimientos Funcionales

### Autenticación y sesión

| ID | Requerimiento | Estado |
|---|---|---|
| RF-01 | El sistema debe permitir a cada profesional ingresar eligiendo su nombre y su contraseña personal. | Implementado |
| RF-02 | El sistema debe mantener la sesión en la computadora hasta que el profesional la cierre o pasen 25 minutos de inactividad. | Implementado |
| RF-03 | El sistema debe permitir cerrar sesión y cambiar de usuario. | Implementado |
| RF-04 | El sistema debe registrar automáticamente qué profesional realiza cada carga, a partir de la sesión activa. | Implementado (reemplaza al selector "¿Quién atiende?") |
| RF-05 | El sistema no debe ofrecer registro público; las cuentas se administran desde Supabase. | Implementado |
| RF-27 | El sistema debe exigir el cambio de la contraseña provisoria en el primer ingreso. | Implementado |

### Gestión de pacientes

| ID | Requerimiento | Estado |
|---|---|---|
| RF-06 | El sistema debe permitir registrar un paciente con sus datos personales (nombre, apellido, DNI, fecha de nacimiento, sexo, teléfono, dirección, contacto de un familiar, obra social, grupo sanguíneo, ocupación, estado civil). | Implementado |
| RF-07 | El sistema debe impedir dos pacientes con el mismo DNI y avisarlo con un mensaje claro. | Implementado |
| RF-08 | El sistema debe permitir buscar pacientes por nombre, apellido o DNI. | Implementado |
| RF-09 | El sistema debe permitir ver el listado completo de pacientes. | Implementado |

### Historia clínica

| ID | Requerimiento | Estado |
|---|---|---|
| RF-10 | El sistema debe mostrar el historial completo de consultas de un paciente, en orden cronológico, como un cuaderno continuo. | Implementado |
| RF-11 | El sistema debe permitir registrar antecedentes por tipo (alergia, quirúrgico, familiar, hábito, vacuna). | Implementado ("patológico" y "medicación crónica" pasaron a RF-28 y RF-29) |
| RF-12 | El sistema debe permitir registrar una consulta con motivo, tratamiento y conclusión. | Implementado (simplificado a pedido de los médicos) |
| RF-13 | El sistema debe permitir registrar signos vitales dentro de cada consulta. | Implementado |
| RF-14 | El sistema debe registrar qué profesional realizó cada consulta, para trazabilidad médico-legal. | Implementado |
| RF-15 | El sistema debe permitir adjuntar documentos a una consulta. | Implementado |
| RF-16 | El sistema debe permitir cargar resultados de laboratorio eligiendo el tipo de examen de una plantilla y completando solo el resultado. | Implementado |
| RF-28 | El sistema debe permitir registrar patologías vigentes con su estado (Activa, Controlada, Resuelta). | Implementado |
| RF-29 | El sistema debe permitir registrar la medicación habitual del paciente (nombre y dosis), también desde la consulta. | Implementado |
| RF-30 | El sistema debe guardar automáticamente el borrador de una consulta y avisar antes de salir sin guardar. | Implementado |
| RF-31 | El sistema debe permitir resaltar antecedentes y patologías con un color. | Implementado |
| RF-32 | El sistema debe permitir editar y dar de baja registros clínicos, conservando el registro original y su auditoría. | Implementado |

### Alertas y visualización

| ID | Requerimiento | Estado |
|---|---|---|
| RF-17 | El sistema debe mostrar una alerta visible al abrir la ficha de un paciente con alergias registradas. | Implementado |
| RF-18 | El sistema debe mostrar un panel resumen con patologías, antecedentes resaltados y medicación actual. | Implementado |
| RF-33 | El sistema debe mostrar un listado de las últimas consultas de todos los pacientes. | Implementado |
| RF-34 | El sistema debe permitir buscar pacientes por medicación o patología. | Implementado |

### Reportes y seguimiento

| ID | Requerimiento | Estado |
|---|---|---|
| RF-19 | El sistema debe permitir exportar la historia clínica a PDF, en versión completa o resumida. | Implementado |
| RF-20 | El sistema debe mostrar un listado de próximos controles pendientes. | Descartado por ahora (se retomaría junto con una agenda) |

### Medicamentos y stock

| ID | Requerimiento | Estado |
|---|---|---|
| RF-21 | El sistema debe permitir registrar un catálogo de medicamentos (marca comercial, droga, presentación, concentración) y darlos de baja o reactivarlos. | Implementado (sin "unidad de medida", redundante con la presentación) |
| RF-22 | El sistema debe permitir registrar lotes de un medicamento, cada uno con su fecha de vencimiento. | Implementado |
| RF-23 | El sistema debe registrar movimientos de stock (entradas, salidas y bajas) sin permitir editar el stock directamente. | Implementado |
| RF-24 | El sistema debe registrar en cada salida quién la realizó, a qué paciente, cuándo y, opcionalmente, en qué consulta. | Implementado |
| RF-25 | El sistema debe alertar cuando el stock de un medicamento caiga por debajo de un mínimo. | Sacado a pedido del cliente (un umbral único no sirve para todo el catálogo) |
| RF-26 | El sistema debe alertar sobre lotes vencidos y lotes a 30 días o menos de vencer. | Implementado |
| RF-35 | El sistema debe repartir una salida entre varios lotes por orden de vencimiento, permitiendo ajustar el reparto. | Implementado |
| RF-36 | El sistema no debe ofrecer lotes vencidos para una salida, y debe permitir dar de baja su stock. | Implementado |
| RF-37 | El sistema debe permitir corregir un movimiento registrando un movimiento compensatorio. | Implementado |
| RF-38 | El sistema debe exportar a PDF el historial de un medicamento y un reporte general por período. | Implementado |
| RF-39 | El sistema debe mostrar el consumo de medicamentos del mes en curso. | Implementado |

## 4. Requerimientos No Funcionales

| ID | Categoría | Requerimiento |
|---|---|---|
| RNF-01 | Usabilidad | La interfaz debe ser simple, con botones reconocibles y un solo botón principal por pantalla, apta para usuarios con poco manejo de la tecnología. |
| RNF-02 | Disponibilidad | El sistema debe funcionar con conexión a internet; no se requiere modo offline. |
| RNF-03 | Seguridad | El acceso a los datos debe restringirse a profesionales autenticados mediante Row Level Security. |
| RNF-04 | Confidencialidad | Las credenciales no deben quedar expuestas en el código ni en el control de versiones. |
| RNF-05 | Portabilidad | El sistema debe funcionar en navegadores modernos, en computadora, celular y tablet, e instalarse como PWA. |
| RNF-06 | Escalabilidad | El modelo de datos debe soportar años de crecimiento sin degradar el rendimiento. |
| RNF-07 | Mantenibilidad | El código debe organizarse en componentes y páginas independientes, con tests automatizados y CI obligatorio antes de desplegar. |
| RNF-08 | Cumplimiento legal | El sistema debe contemplar el contenido mínimo de la historia clínica exigido por la Ley 26.529. |
| RNF-09 | Retención de datos | La información clínica no debe eliminarse antes de los 10 años exigidos por la Ley 26.529. |
| RNF-10 | Integridad de datos | El borrado de registros clínicos debe ser lógico, no físico. |
| RNF-11 | Trazabilidad | El sistema debe registrar quién modificó o dio de baja un dato clínico, cuándo y cómo estaba antes. |
| RNF-12 | Accesibilidad | Todo texto debe cumplir contraste WCAG AA (4.5:1). |
| RNF-13 | Respaldo | La base de datos debe respaldarse automáticamente cada semana. |

---
*Este documento se deriva de `ers-historia-clinica.md`. Se actualiza junto con él.*
