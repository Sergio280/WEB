// ─────────────────────────────────────────────────────────────────────────────
// Página del plan Empresa (/empresa/ y /en/enterprise/). scripts/paginas.mjs la
// convierte en HTML, igual que las páginas por tarea.
//
// Los importes NO se escriben aquí: salen de pricing.js. En inglés no hay precio
// porque fuera de Perú el plan se cotiza.
//
// Regla: nada que BIMS no haga hoy. Lo que se promete aquí hay que cumplirlo.
// ─────────────────────────────────────────────────────────────────────────────
import { PRECIOS_EMPRESA_PEN, PILOTO_EMPRESA, formatoPen, desglosarIgv } from './pricing.js';
import { WHATSAPP_URL } from './nav.js';

export const RUTA_EMPRESA = { es: '/empresa/', en: '/en/enterprise/' };

const { desde, diasHabiles, diasParaDescontar } = PILOTO_EMPRESA;
const masIgv = (total) => `${formatoPen(desglosarIgv(total).base)} + IGV`;
const whatsapp = (texto) => `${WHATSAPP_URL}?text=${encodeURIComponent(texto)}`;

export const EMPRESA = {
  es: {
    menu: 'Plan Empresa y piloto',
    title: 'BIMS Empresa: encofrado y acero en Revit para tu equipo | BIMS',
    desc: 'Plan para constructoras, contratistas y oficinas de estructuras que usan Revit. Empieza con un piloto sobre un proyecto tuyo y decide con los resultados.',
    h1: 'Encofrado y acero metrados desde Revit, para todo tu equipo',
    resumen: 'BIMS Empresa es para constructoras, contratistas y oficinas de estructuras con varios modeladores. Empiezas con un piloto sobre un proyecto tuyo y decides con los resultados delante.',
    boton: 'Pedir el piloto por WhatsApp',
    whatsapp: whatsapp('Hola, me interesa el piloto de BIMS Empresa. Mi empresa es ____ y somos ____ personas usando Revit.'),
    nota: 'Te respondemos el mismo día. También puedes escribir a',
    asunto: 'Piloto de BIMS Empresa',

    pilotoH: 'El piloto: tu proyecto metrado en una semana',
    pilotoPrecio: `Desde ${formatoPen(desde)} con IGV`,
    pilotoDetalle: `${masIgv(desde)}, según el tamaño del proyecto. Si contratas el plan Empresa en los ${diasParaDescontar} días siguientes a la entrega, te lo descontamos completo.`,
    pasos: [
      ['Elegimos un proyecto', 'Una edificación con la estructura ya modelada en Revit 2024 a 2027. Antes de que pagues acordamos por escrito el alcance, el precio y la fecha de entrega.'],
      ['Lo procesamos con BIMS', 'Generamos el encofrado de columnas, vigas, losas y escaleras, y descontamos los encuentros. Si la armadura está modelada, calculamos también el corte de las barras.'],
      [`Te lo entregamos en ${diasHabiles} días hábiles`, 'Recibes el modelo con el encofrado, las tablas en m² por categoría y nivel y, si hay armadura, la planilla de corte en Excel. El plazo cuenta desde que tenemos el modelo completo.'],
      ['Lo revisamos contigo', 'En una reunión de una hora comparamos el resultado y el tiempo con tu forma actual de metrar.'],
    ],
    noIncluyeH: 'Qué no incluye',
    noIncluye: 'Modelar la estructura a partir de planos, hacer diseño estructural ni firmar metrados. Tu equipo revisa y aprueba las cantidades.',

    planH: 'El plan Empresa',
    tabla: {
      cols: ['Equipos (PC)', 'Precio por año, con IGV', 'Sin IGV'],
      filas: [
        ...PRECIOS_EMPRESA_PEN.map(({ equipos, anual }) => [`Hasta ${equipos}`, formatoPen(anual), masIgv(anual)]),
        [`Más de ${PRECIOS_EMPRESA_PEN.at(-1).equipos}`, 'Cotización', ''],
      ],
    },
    tablaNota: 'Fuera de Perú cotizamos en dólares.',
    incluyeH: 'Qué incluye',
    incluye: [
      'Todos los paneles de BIMS, sin los límites de la prueba gratuita.',
      'Dos sesiones de capacitación en línea, de una hora cada una, para tu equipo.',
      'Ayuda para configurar BIMS con tu plantilla y los tipos que ya usas.',
      'Soporte dedicado por WhatsApp y correo.',
      'Acceso anticipado a funciones beta, como importar IFC.',
      'Una sola factura a nombre de tu empresa.',
    ],

    tareasH: 'Qué puede hacer tu equipo',
    faqH: 'Preguntas frecuentes',
    faq: [
      ['¿Por qué no comprar varias licencias Individual?', 'Puedes hacerlo, y si solo necesitas el plugin te saldrá más barato. El plan Empresa añade la capacitación, la ayuda con la configuración, el soporte dedicado y una sola factura para todo el equipo.'],
      ['¿Mi modelo sale de la oficina?', 'El plugin trabaja en tu equipo y no nos envía tu modelo. El asistente de IA es opcional y manda datos al proveedor que tú configures. En el piloto sí nos envías el modelo: lo usamos solo para ese trabajo y lo borramos después de la entrega. Si no puede salir de tu red, hacemos el piloto contigo por videollamada, en tu equipo.'],
      ['¿Funciona con el firewall de la empresa?', 'BIMS necesita internet para validar la licencia. Si tu red bloquea los servidores de Google, lo intenta a través de bimsaddin.com. Lo comprobamos contigo durante el piloto.'],
      ['¿Puedo pasar la licencia a otra PC?', 'Sí. Libera el equipo anterior en «Mi cuenta», en bimsaddin.com, o escríbenos y lo hacemos nosotros.'],
      ['¿Cómo se paga?', 'Te enviamos la factura con el RUC de tu empresa y los datos para el pago. El plan se contrata por un año.'],
      ['¿Puedo probar BIMS antes por mi cuenta?', 'Sí. La prueba gratuita dura 14 días, no pide tarjeta y limita cuántos elementos puedes procesar.'],
    ],
  },

  en: {
    menu: 'Enterprise plan and pilot',
    title: 'BIMS Enterprise: Revit Formwork and Rebar for Your Team | BIMS',
    desc: 'A plan for contractors and structural offices that work in Revit. Start with a pilot on one of your own projects and decide with the results in hand.',
    h1: 'Formwork and rebar quantities from Revit, for your whole team',
    resumen: 'BIMS Enterprise is for contractors and structural offices with several modelers. You start with a pilot on one of your own projects and decide with the results in front of you.',
    boton: 'Ask for the pilot on WhatsApp',
    whatsapp: whatsapp('Hi, I am interested in the BIMS Enterprise pilot. My company is ____ and ____ of us use Revit.'),
    nota: 'We reply the same day. You can also write to',
    asunto: 'BIMS Enterprise pilot',

    pilotoH: 'The pilot: quantities for your project in a week',
    pilotoPrecio: 'Fixed price, quoted up front',
    pilotoDetalle: `The price depends on the size of the project. If you sign up for the Enterprise plan within ${diasParaDescontar} days of delivery, we deduct it in full.`,
    pasos: [
      ['We pick a project', 'A building whose structure is already modeled in Revit 2024 to 2027. Before you pay, we agree in writing on the scope, the price and the delivery date.'],
      ['We process it with BIMS', 'We generate the formwork for columns, beams, slabs and stairs, and deduct the areas where they meet. If the rebar is modeled, we also work out how to cut the bars.'],
      [`We deliver in ${diasHabiles} working days`, 'You get the model with its formwork, schedules in m² by category and level and, if there is rebar, the cutting list in Excel. The time starts once we have the complete model.'],
      ['We review it with you', 'In a one-hour meeting we compare the result and the time taken with the way you work today.'],
    ],
    noIncluyeH: 'What it does not include',
    noIncluye: 'Modeling the structure from drawings, structural design or signing off quantities. Your team reviews and approves the numbers.',

    planH: 'The Enterprise plan',
    tablaNota: 'For 5, 10 or more computers. The price depends on how many you need: write to us and we will send you a quote.',
    incluyeH: 'What you get',
    incluye: [
      'Every BIMS panel, without the limits of the free trial.',
      'Two online training sessions for your team, one hour each.',
      'Help setting BIMS up with your template and the types you already use.',
      'Dedicated support on WhatsApp and by email.',
      'Early access to beta features, such as IFC import.',
      'A single invoice in your company’s name.',
    ],

    tareasH: 'What your team can do',
    faqH: 'Frequently asked questions',
    faq: [
      ['Why not buy several Individual licenses?', 'You can, and if the add-in is all you need it may cost less. The Enterprise plan adds training, help with the setup, dedicated support and a single invoice for the whole team.'],
      ['Does my model leave the office?', 'The add-in works on your computer and does not send us your model. The AI assistant is optional and sends data to the provider you set up. For the pilot you do send us the model: we use it only for that job and delete it after delivery. If it cannot leave your network, we run the pilot with you on a video call, on your computer.'],
      ['Does it work behind a company firewall?', 'BIMS needs internet access to validate the license. If your network blocks Google’s servers, it tries through bimsaddin.com. We check this with you during the pilot.'],
      ['Can I move a license to another computer?', 'Yes. Release the old computer in “My account”, at bimsaddin.com, or write to us and we will do it.'],
      ['How do I pay?', 'We send you the invoice and the payment details. The plan runs for one year.'],
      ['Can I try BIMS on my own first?', 'Yes. The free trial lasts 14 days, needs no card and limits how many elements you can process.'],
    ],
  },
};
