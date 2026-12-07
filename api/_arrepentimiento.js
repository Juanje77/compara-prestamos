// El pedido de arrepentimiento: validación y armado de los mails.
//
// La Resolución 424/2020 de la Secretaría de Comercio Interior obliga a que quien vende por
// internet tenga un "Botón de Arrepentimiento" en su sitio, accesible SIN tener que registrarse ni
// iniciar sesión, y que al usarlo se le entregue a la persona una constancia del pedido. De ahí
// las dos decisiones de este archivo: no se pide sesión, y se mandan dos mails —uno al titular del
// servicio con el pedido y uno a la persona como constancia—.
//
// La validación vive acá, separada del endpoint, para poder testearla sin red ni mails.

/** Tope de caracteres de lo que escribe la persona. Un motivo no necesita más, y sin tope
 * cualquiera puede mandar megabytes por un formulario abierto. */
const MAXIMO_MOTIVO = 2000
const MAXIMO_NOMBRE = 200

/** Mínimo indispensable para poder identificar la contratación y contestarle. El motivo es
 * opcional a propósito: la ley no obliga a justificar el arrepentimiento, así que exigirlo sería
 * ponerle una traba al derecho. */
export function validarPedido(cuerpo) {
  const nombre = String(cuerpo?.nombre ?? '').trim()
  const correo = String(cuerpo?.correo ?? '').trim()
  const motivo = String(cuerpo?.motivo ?? '').trim()

  if (nombre.length < 2) return { valido: false, error: 'Poné tu nombre completo.' }
  if (nombre.length > MAXIMO_NOMBRE) return { valido: false, error: 'El nombre es demasiado largo.' }
  // Deliberadamente laxo: la dirección se verifica mandándole el mail, no con una expresión
  // regular. Lo único que se descarta es lo que seguro no es un correo.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { valido: false, error: 'Revisá el correo electrónico.' }
  if (motivo.length > MAXIMO_MOTIVO) return { valido: false, error: 'El motivo es demasiado largo.' }

  return { valido: true, pedido: { nombre, correo, motivo } }
}

/** El mail que recibe el titular del servicio: tiene que alcanzar para actuar sin pedir más datos. */
export function mailParaElTitular(pedido, fechaISO) {
  const lineas = [
    'Alguien usó el botón de arrepentimiento en FinCorp.',
    '',
    `Nombre: ${pedido.nombre}`,
    `Correo: ${pedido.correo}`,
    `Fecha del pedido: ${fechaISO}`,
    `Motivo: ${pedido.motivo || '(no indicó)'}`,
    '',
    'Hay que dar de baja la suscripción y devolver lo abonado dentro de los plazos del artículo 34',
    'de la Ley 24.240. El plazo corre desde la fecha de arriba.',
  ]
  return { asunto: `Arrepentimiento — ${pedido.nombre}`, texto: lineas.join('\n') }
}

/** La constancia que recibe la persona. Es la parte que exige la resolución: sin esto, el pedido
 * no le queda documentado a quien lo hizo. */
export function mailDeConstancia(pedido, fechaISO) {
  const lineas = [
    `Hola ${pedido.nombre},`,
    '',
    'Recibimos tu pedido de arrepentimiento de la contratación de FinCorp.',
    `Quedó registrado el ${fechaISO} con este correo: ${pedido.correo}.`,
    '',
    'Vamos a dar de baja la suscripción y a devolverte lo abonado. Si hiciste el pedido dentro de',
    'los 10 días corridos de la contratación, te corresponde la devolución sin costo ni',
    'justificación, según el artículo 34 de la Ley 24.240.',
    '',
    'Guardá este correo como constancia del pedido.',
  ]
  return { asunto: 'Tu pedido de arrepentimiento — FinCorp', texto: lineas.join('\n') }
}
