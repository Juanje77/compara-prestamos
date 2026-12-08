// Términos y Condiciones y Política de Privacidad.
//
// No son un trámite: para cobrar una suscripción hace falta tener publicado qué se contrata, y
// para guardar datos fiscales de los clientes de otro hace falta decir dónde van y quién los
// toca. La Ley 25.326 obliga a lo segundo, y Mercado Pago exige lo primero para una cuenta de
// cobro.
//
// Los dos textos salen de lo que la app REALMENTE hace, no de una plantilla: cada tercero que se
// nombra abajo es uno al que el código le manda datos de verdad —ver api/ y src/lib—, y los
// precios se leen de precios.ts para que no se desactualicen solos. Si mañana se agrega un
// servicio que recibe datos, va acá también.
//
// Los datos del titular viven en las cuatro constantes de abajo, no desparramados por el texto:
// si cambia el correo de contacto o el domicilio, se toca un solo lugar y queda consistente en los
// dos documentos.

import { Link } from 'react-router-dom'
import { PRECIOS } from '../lib/precios'
import { formatoMoneda } from '../lib/finance'

/** La fecha de la última actualización de los textos. Se toca a mano cuando se cambia algo de
 * fondo: una política sin fecha no sirve para demostrar qué decía cuando alguien se suscribió. */
const ULTIMA_ACTUALIZACION = '7 de diciembre de 2026'

const TITULAR = 'Juan Jesús Costantini'
const CUIT = '20-41548860-3'
const DOMICILIO = 'Santa Rosa, Provincia de La Pampa'
const CORREO = 'juanjesuscostantini@gmail.com'

function Documento({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
        {titulo}
      </h1>
      <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
        Última actualización: {ULTIMA_ACTUALIZACION}
      </p>
      <div className="mt-6 space-y-6 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        {children}
      </div>
      <p className="mt-10 text-xs" style={{ color: 'var(--text-muted)' }}>
        <Link to="/terminos" className="underline">
          Términos y Condiciones
        </Link>
        {' · '}
        <Link to="/privacidad" className="underline">
          Política de Privacidad
        </Link>
        {' · '}
        <Link to="/" className="underline">
          Volver al inicio
        </Link>
      </p>
    </article>
  )
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
        {titulo}
      </h2>
      {children}
    </section>
  )
}

export function TerminosPage() {
  return (
    <Documento titulo="Términos y Condiciones">
      <Seccion titulo="1. Quién presta el servicio">
        <p>
          FinCorp es un servicio de software prestado por {TITULAR}, CUIT {CUIT}, con domicilio en{' '}
          {DOMICILIO}. Para cualquier consulta sobre estos términos: {CORREO}.
        </p>
        <p>
          Usar FinCorp implica aceptar estos términos. Si no estás de acuerdo con alguno, no uses el
          servicio.
        </p>
      </Seccion>

      <Seccion titulo="2. Qué es y qué no es FinCorp">
        <p>
          FinCorp es una herramienta de gestión y análisis financiero: ordena la información que vos
          cargás y la muestra en indicadores, proyecciones e informes.
        </p>
        <p>
          <strong>No es asesoramiento profesional.</strong> Los números, alertas, proyecciones y
          sugerencias que muestra son el resultado de cálculos sobre los datos que cargaste. No
          constituyen asesoramiento contable, impositivo, financiero ni legal, y no reemplazan el
          criterio de tu contador. Las decisiones que tomes a partir de lo que muestra la app son
          tuyas.
        </p>
        <p>
          Las funciones que leen comprobantes automáticamente o estiman valores pueden equivocarse.
          Antes de usar un dato para una presentación fiscal, un pago o un reclamo, revisalo.
        </p>
      </Seccion>

      <Seccion titulo="3. Tu cuenta">
        <p>
          Para usar FinCorp hace falta una cuenta. Sos responsable de mantener la confidencialidad de
          tu clave y de todo lo que se haga desde tu cuenta. Si notás un acceso que no reconocés,
          avisanos a {CORREO}.
        </p>
        <p>
          Podés invitar a otras personas de tu empresa con permisos limitados. Lo que esos usuarios
          hagan con los datos de tu empresa es tu responsabilidad, no nuestra.
        </p>
      </Seccion>

      <Seccion titulo="4. Planes, precios y prueba gratis">
        <p>
          FinCorp ofrece una prueba gratis de 15 días con acceso completo al plan Full. La prueba se
          otorga una sola vez por cuenta y no requiere medio de pago.
        </p>
        <p>Terminada la prueba, los planes son mensuales:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Básico: {formatoMoneda(PRECIOS.basico.precio)} por mes.</li>
          <li>Medio: {formatoMoneda(PRECIOS.premium.precio)} por mes.</li>
          <li>Full: {formatoMoneda(PRECIOS.full.precio)} por mes.</li>
        </ul>
        <p>
          Los precios están expresados en pesos argentinos e incluyen los impuestos que
          correspondan. Los importes vigentes son siempre los que se muestran al momento de
          contratar. Podemos modificarlos: si cambia el precio de tu plan, te avisamos por correo
          antes de que el cambio se aplique a tu próxima renovación, y podés dar de baja la
          suscripción si no lo aceptás.
        </p>
      </Seccion>

      <Seccion titulo="5. Pagos y renovación">
        <p>
          Los pagos se procesan a través de Mercado Pago. No almacenamos los datos de tu tarjeta:
          los administra Mercado Pago bajo sus propios términos.
        </p>
        <p>
          La suscripción se renueva automáticamente cada mes hasta que la des de baja. Si un pago no
          se acredita, el acceso a las funciones del plan se suspende hasta que se regularice; tus
          datos no se borran por eso.
        </p>
      </Seccion>

      <Seccion titulo="6. Baja y arrepentimiento">
        <p>
          Podés dar de baja la suscripción cuando quieras, desde el{' '}
          <Link to="/arrepentimiento" className="underline">
            Botón de Arrepentimiento
          </Link>{' '}
          o escribiendo a {CORREO}. La baja detiene
          las renovaciones siguientes; el período ya pagado se mantiene activo hasta su
          vencimiento.
        </p>
        <p>
          Si contrataste a distancia y sos consumidor final, tenés derecho a revocar la contratación
          dentro de los 10 días corridos desde la contratación, sin costo ni justificación (artículo
          34 de la Ley 24.240). Para ejercerlo, usá el{' '}
          <Link to="/arrepentimiento" className="underline">
            Botón de Arrepentimiento
          </Link>{' '}
          o escribinos a {CORREO}, y te devolvemos lo abonado.
        </p>
      </Seccion>

      <Seccion titulo="7. Tus datos son tuyos">
        <p>
          La información que cargás en FinCorp es tuya. No la vendemos, no la cedemos a terceros con
          fines comerciales y no la usamos para otra cosa que prestarte el servicio. El detalle de
          cómo se guarda y quién puede procesarla está en la{' '}
          <Link to="/privacidad" className="underline">
            Política de Privacidad
          </Link>
          .
        </p>
        <p>
          Podés exportar tus datos desde la app en cualquier momento, y pedir que se eliminen
          escribiendo a {CORREO}.
        </p>
      </Seccion>

      <Seccion titulo="8. Uso aceptable">
        <p>
          No podés usar FinCorp para cargar datos de los que no tengas derecho a disponer, para
          consultar información de terceros sin un motivo legítimo, para intentar acceder a datos de
          otras cuentas, ni para revender el servicio sin autorización. Podemos suspender una cuenta
          que haga cualquiera de esas cosas.
        </p>
      </Seccion>

      <Seccion titulo="9. Disponibilidad y responsabilidad">
        <p>
          Hacemos lo razonable para que el servicio esté disponible, pero no garantizamos
          funcionamiento ininterrumpido: puede haber cortes por mantenimiento o por fallas de los
          servicios de los que dependemos.
        </p>
        <p>
          Nuestra responsabilidad frente a cualquier reclamo relacionado con el servicio se limita a
          los importes que hayas abonado en los últimos 12 meses. No respondemos por decisiones
          comerciales que tomes a partir de la información que muestra la app, ni por la exactitud
          de los datos que vos cargaste.
        </p>
        <p>
          Esta limitación no se aplica a los casos en que la ley no permita limitarla, ni a nuestros
          deberes como responsable del tratamiento de tus datos personales.
        </p>
      </Seccion>

      <Seccion titulo="10. Cambios en estos términos">
        <p>
          Si cambiamos algo de fondo, actualizamos la fecha de arriba y te avisamos por correo o
          dentro de la app. Seguir usando el servicio después de ese aviso implica aceptar la nueva
          versión.
        </p>
      </Seccion>

      <Seccion titulo="11. Ley aplicable">
        <p>
          Estos términos se rigen por las leyes de la República Argentina. Para cualquier
          controversia son competentes los tribunales ordinarios de Santa Rosa, Provincia de La Pampa, sin
          perjuicio del derecho del consumidor a demandar en su propio domicilio.
        </p>
      </Seccion>
    </Documento>
  )
}

export function PrivacidadPage() {
  return (
    <Documento titulo="Política de Privacidad">
      <Seccion titulo="1. Quién es responsable de tus datos">
        <p>
          El responsable del tratamiento es {TITULAR}, CUIT {CUIT}, con domicilio en {DOMICILIO}.
          Para ejercer tus derechos o hacer cualquier consulta sobre tus datos: {CORREO}.
        </p>
      </Seccion>

      <Seccion titulo="2. Qué datos tratamos">
        <p>
          <strong>De tu cuenta:</strong> tu correo electrónico, tu nombre si lo cargás, y —si entrás
          con Google— los datos básicos de ese perfil. Guardamos además la fecha de tus accesos y el
          plan contratado.
        </p>
        <p>
          <strong>De tu empresa:</strong> todo lo que cargues en la app. Esto incluye comprobantes,
          clientes y proveedores con su CUIT, cuentas bancarias, cheques, sueldos de tus empleados,
          precios y stock. Parte de esta información es de terceros (tus clientes, proveedores y
          empleados): la tratamos por cuenta tuya, y sos vos quien debe tener un motivo legítimo
          para haberla cargado.
        </p>
        <p>
          <strong>De uso:</strong> visitas por página, sin cookies y sin identificarte
          individualmente.
        </p>
        <p>
          No pedimos ni guardamos datos de tarjetas de crédito ni claves bancarias. Nunca te vamos a
          pedir las claves de tu home banking ni de ARCA.
        </p>
      </Seccion>

      <Seccion titulo="3. Para qué los usamos">
        <p>
          Para prestarte el servicio: mostrarte tus indicadores, emitir los comprobantes que pidas,
          cobrarte la suscripción, mandarte el código de verificación cuando inicias sesión y
          responderte cuando escribís. Nada más. No hacemos perfilado publicitario ni vendemos
          información a nadie.
        </p>
      </Seccion>

      <Seccion titulo="4. Con quién se comparten">
        <p>
          Para que la app funcione, algunos datos pasan por servicios de terceros. Esta es la lista
          completa y qué recibe cada uno:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Google (Firebase y Google Cloud)</strong>: aloja la base de datos y maneja el
            inicio de sesión. Ahí viven tus datos.
          </li>
          <li>
            <strong>Vercel</strong>: aloja la aplicación y mide las visitas por página.
          </li>
          <li>
            <strong>Mercado Pago</strong>: procesa los pagos de la suscripción. Recibe lo necesario
            para cobrar; nosotros no vemos tu tarjeta.
          </li>
          <li>
            <strong>Resend / el servidor de correo configurado</strong>: envía los correos del
            sistema, como el código de verificación. Recibe tu dirección de correo.
          </li>
          <li>
            <strong>Anthropic</strong>: cuando usás la lectura automática de comprobantes, la foto o
            el PDF del comprobante se envía a su servicio para transcribirlo. Según las condiciones
            de su API, ese contenido no se usa para entrenar modelos. Si preferís que no salga de tu
            equipo, cargá el comprobante a mano.
          </li>
          <li>
            <strong>Sistemas 360</strong>: intermedia la facturación electrónica ante ARCA. Recibe
            los datos del comprobante que estás emitiendo y los de su receptor.
          </li>
          <li>
            <strong>BCRA</strong>: cuando consultás la situación crediticia de un CUIT, ese CUIT se
            envía a la central de deudores del Banco Central. Es información pública, pero
            consultarla requiere un motivo legítimo de tu parte.
          </li>
        </ul>
        <p>
          Las cotizaciones del dólar se consultan a un servicio público sin enviarle ningún dato
          tuyo.
        </p>
        <p>
          Varios de estos servicios tienen servidores fuera de la Argentina, así que tratarlos
          implica una transferencia internacional de datos. Se hace para poder prestarte el
          servicio que contrataste, y son proveedores que ofrecen niveles adecuados de protección.
        </p>
        <p>
          Además, podemos entregar datos cuando una autoridad competente lo requiera por una vía
          legal.
        </p>
      </Seccion>

      <Seccion titulo="5. Cuánto tiempo los guardamos">
        <p>
          Mientras tengas la cuenta activa, y después por el tiempo que las obligaciones contables e
          impositivas nos exijan conservar los comprobantes de la relación comercial. Si pedís la
          eliminación, borramos lo que no estemos obligados a conservar.
        </p>
      </Seccion>

      <Seccion titulo="6. Seguridad">
        <p>
          Los datos viajan cifrados y cada cuenta sólo puede leer lo suyo. El acceso puede
          protegerse además con un segundo factor por correo. Ningún sistema es infalible: si
          detectamos un incidente que afecte tus datos, te avisamos.
        </p>
      </Seccion>

      <Seccion titulo="7. Tus derechos">
        <p>
          Podés pedir acceso a tus datos, rectificarlos, actualizarlos o suprimirlos, de forma
          gratuita, escribiendo a {CORREO}. El titular de los datos tiene derecho a solicitar la
          supresión o actualización en forma gratuita a intervalos no inferiores a seis meses, salvo
          que acredite un interés legítimo (artículo 14, inciso 3 de la Ley 25.326).
        </p>
        <p>
          La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, tiene
          atribuida la atención de las denuncias y reclamos que se interpongan con relación al
          incumplimiento de las normas sobre protección de datos personales.
        </p>
      </Seccion>

      <Seccion titulo="8. Cambios">
        <p>
          Si cambiamos esta política, actualizamos la fecha de arriba. Si el cambio afecta de forma
          significativa cómo tratamos tus datos, te avisamos por correo o dentro de la app.
        </p>
      </Seccion>
    </Documento>
  )
}
