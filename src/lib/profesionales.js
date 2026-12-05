// `matricula` se guarda en la base sin el prefijo "M.P." (solo el número, como texto) — se
// agrega acá al mostrar, mismo criterio que formatearDni/formatFechaAR: guardar crudo,
// formatear en un solo lugar compartido.
export function formatearMatricula(matricula) {
  return matricula ? `M.P. ${matricula}` : null
}

// Identificación completa de un profesional para contextos de trazabilidad médico-legal
// (PDFs clínicos, atribución de una consulta) — nombre, especialidad y matrícula juntos.
// Cualquiera de los tres puede faltar (profesionales viejos sin especialidad/matrícula
// cargada todavía) sin que falte el resto.
export function identificarProfesional(profesional) {
  if (!profesional) return null
  return [profesional.nombre, profesional.especialidad, formatearMatricula(profesional.matricula)]
    .filter(Boolean)
    .join(' — ')
}
