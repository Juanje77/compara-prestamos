// Lo que se puede hacer SIN iniciar sesión, en un endpoint elegido por `accion` (igual que mfa.js
// y empresa.js, por el tope de funciones de Vercel: el plan Hobby permite 12 y ya están usadas).
//
// Las acciones:
//   situacion-crediticia  — proxy hacia la Central de Deudores del BCRA, para el comparador de
//                           préstamos, que es público.
//   arrepentimiento       — el pedido de baja del Botón de Arrepentimiento. La Resolución 424/2020
//                           exige que se pueda hacer sin registrarse, así que no puede pedir
//                           sesión: por eso vive acá y no en empresa.js.
//
// Las dos tienen tope por IP. Sin eso, cualquiera usa esto como proxy gratis contra el BCRA a
// nuestro nombre, o llena la casilla de pedidos falsos.
import { dentroDelLimite, ipDe } from './_rateLimit.js'
import { enviarMail, configuracionDeMail } from './_mail.js'
import { mailDeConstancia, mailParaElTitular, validarPedido } from './_arrepentimiento.js'

const LIMITE_BCRA = { maximo: 20, ventanaMs: 60_000 }
// Mucho más bajo: nadie se arrepiente cinco veces por minuto, y acá cada pedido manda dos mails.
const LIMITE_ARREPENTIMIENTO = { maximo: 3, ventanaMs: 600_000 }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  const accion = req.query?.accion || req.body?.accion || 'situacion-crediticia'
  if (accion === 'arrepentimiento') {
    await arrepentimiento(req, res)
    return
  }
  if (accion !== 'situacion-crediticia') {
    res.status(400).json({ error: 'Acción desconocida.' })
    return
  }

  if (!dentroDelLimite(`bcra:${ipDe(req)}`, LIMITE_BCRA).permitido) {
    res.status(429).json({ error: 'Demasiadas consultas seguidas. Esperá un minuto y volvé a intentar.' })
    return
  }

  const cuit = String(req.query?.cuit || '').replace(/\D/g, '')

  if (!/^\d{11}$/.test(cuit)) {
    res.status(400).json({ error: 'CUIT/CUIL inválido. Debe tener 11 dígitos.' })
    return
  }

  try {
    const upstream = await fetch(`https://api.bcra.gob.ar/centraldedeudores/v1.0/Deudas/${cuit}`, {
      headers: { Accept: 'application/json' },
    })

    if (upstream.status === 404) {
      res.status(200).json({ sinRegistros: true })
      return
    }

    if (!upstream.ok) {
      res.status(502).json({ error: `El servicio del BCRA respondió con un error (${upstream.status}).` })
      return
    }

    const data = await upstream.json()
    res.status(200).json(data)
  } catch {
    res.status(502).json({
      error: 'No se pudo contactar al servicio del BCRA en este momento. Intentá nuevamente en unos minutos.',
    })
  }
}

/**
 * El pedido del Botón de Arrepentimiento.
 *
 * Manda dos mails: el pedido al titular del servicio y la constancia a la persona. Si el envío
 * falla, se responde con error en vez de decir que salió todo bien: un "listo" sin mail deja a la
 * persona creyendo que pidió la baja cuando nadie se enteró, que es lo peor que puede pasar acá.
 */
async function arrepentimiento(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido.' })
    return
  }
  if (!dentroDelLimite(`arrepentimiento:${ipDe(req)}`, LIMITE_ARREPENTIMIENTO).permitido) {
    res.status(429).json({ error: 'Ya enviaste varios pedidos. Si no te llegó la constancia, escribinos por mail.' })
    return
  }

  const { valido, error, pedido } = validarPedido(req.body)
  if (!valido) {
    res.status(400).json({ error })
    return
  }

  const config = configuracionDeMail()
  const destinoInterno = config.remitente
  if (config.transporte === 'ninguno' || !destinoInterno) {
    res.status(503).json({
      error: 'No se pudo registrar el pedido por un problema nuestro. Escribinos por mail y lo resolvemos igual.',
    })
    return
  }

  const fechaISO = new Date().toISOString().slice(0, 10)
  const aviso = mailParaElTitular(pedido, fechaISO)
  const constancia = mailDeConstancia(pedido, fechaISO)

  // Primero el aviso interno: es el que hace que el pedido exista para alguien. Si ese no sale, no
  // se le promete nada a la persona.
  const avisado = await enviarMail({ para: destinoInterno, asunto: aviso.asunto, texto: aviso.texto })
  if (!avisado) {
    res.status(502).json({
      error: 'No se pudo registrar el pedido en este momento. Escribinos por mail y lo resolvemos igual.',
    })
    return
  }

  const conConstancia = await enviarMail({ para: pedido.correo, asunto: constancia.asunto, texto: constancia.texto })
  res.status(200).json({ registrado: true, conConstancia, fecha: fechaISO })
}
