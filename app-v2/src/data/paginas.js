// ─────────────────────────────────────────────────────────────────────────────
// Páginas por tarea: una por cada cosa que alguien busca en Google («encofrado
// en Revit», «pasar CYPECAD a Revit»…). La portada habla de todo a la vez y no
// puede posicionar bien para ninguna de ellas.
//
// Aquí vive SOLO lo propio de cada página: dirección, título, respuesta corta y
// preguntas. Los pasos salen de useCases en i18n/translations.js, para no tener
// dos versiones del mismo texto. scripts/paginas.mjs las convierte en HTML.
//
// Regla: nada que BIMS no haga hoy. Si una función tiene límites, se dicen.
// ─────────────────────────────────────────────────────────────────────────────
export const PAGINAS = [
  {
    caso: 'encofrado', video: 'ZKd-99eEF50',
    es: {
      slug: 'encofrado-en-revit', menu: 'Encofrado en Revit',
      title: 'Encofrado en Revit: modelado y metrado automático | BIMS',
      desc: 'Genera el encofrado de columnas, vigas, losas y escaleras en Revit como muros y suelos nativos, sin duplicar áreas en los encuentros, y saca el metrado en m².',
      h1: 'Encofrado automático en Revit, con el metrado en m² listo',
      resumen: 'Revit no trae una herramienta de encofrado. Las salidas habituales son modelar un muro por cada cara, pintar caras con un material o estimar el área en una hoja aparte. BIMS crea el encofrado a partir de los elementos estructurales que selecciones y descuenta los encuentros entre ellos.',
      faq: [
        ['¿Cómo se calcula el área de encofrado en Revit?', 'El área que interesa es la de contacto con el concreto: caras laterales de columnas y muros, costados y fondo de vigas, y fondo de losas. Donde dos elementos se tocan no hay encofrado, así que esas zonas se descuentan. BIMS genera cada cara como elemento nativo y agrupa el área por categoría en tablas de planificación.'],
        ['¿El encofrado queda editable?', 'Sí. Son muros y suelos nativos de Revit: se pueden mover, cambiar de tipo, etiquetar y filtrar como cualquier otro.'],
        ['¿Sirve si la estructura está en un vínculo?', 'Varios comandos de encofrado reconocen elementos de modelos vinculados. Compruébalo con tu proyecto durante la prueba gratuita antes de decidir.'],
      ],
    },
    en: {
      slug: 'revit-formwork', menu: 'Formwork in Revit',
      title: 'Revit Formwork Add-in: Automatic Modelling and Takeoff | BIMS',
      desc: 'Generate formwork for columns, beams, slabs and stairs in Revit as native walls and floors, with no double-counted joints, and get the area takeoff in schedules.',
      h1: 'Automatic formwork in Revit, with the area takeoff ready',
      resumen: 'Revit has no formwork (shuttering) tool. The usual workarounds are modelling one wall per face, painting faces with a material, or estimating the area in a separate spreadsheet. BIMS creates the formwork from the structural elements you select and deducts the areas where they meet.',
      faq: [
        ['How is formwork area calculated in Revit?', 'What matters is the concrete contact area: the sides of columns and walls, the sides and soffit of beams, and the soffit of slabs. Where two elements touch there is no formwork, so those areas are deducted. BIMS creates each face as a native element and groups the area by category in schedules.'],
        ['Is the formwork editable?', 'Yes. It is made of native Revit walls and floors, so you can move, retype, tag and filter it like anything else in the model.'],
        ['Does it work when the structure is a linked model?', 'Several formwork commands recognise elements in linked models. Check it on your own project during the free trial before you decide.'],
      ],
    },
  },
  {
    caso: 'ifc', video: { es: '_HXvNKKLr9s', en: '3sRRIMvPq3w' },
    es: {
      slug: 'cypecad-tekla-ifc-a-revit', menu: 'CYPECAD y Tekla (IFC) a Revit',
      title: 'Pasar CYPECAD o Tekla a Revit con elementos nativos (IFC) | BIMS',
      desc: 'Convierte el IFC de CYPECAD, Tekla o Advance Steel en columnas, vigas, muros y losas nativas y editables de Revit, con una auditoría de cada elemento.',
      h1: 'De CYPECAD o Tekla a Revit, con elementos nativos y editables',
      resumen: 'Al vincular un IFC, el modelo llega a Revit como geometría que no se edita ni se cuantifica por tipo. BIMS lee los datos del archivo y reconstruye columnas, vigas, muros, losas, escaleras y zapatas como elementos de Revit. La función está en beta y viene con el acceso anticipado de los planes Profesional y Empresa.',
      faq: [
        ['¿Cómo paso un modelo de CYPECAD a Revit?', 'Exporta el modelo de CYPECAD a IFC. En Revit abre el importador de BIMS, indica que el archivo viene de otro programa y selecciónalo.'],
        ['¿Qué pasa con lo que no se puede convertir?', 'Se conserva como geometría exacta en vez de perderse. El resumen final cuenta lo que no pasó la comparación con el IFC original.'],
        ['¿Convierte las uniones de acero de Tekla?', 'Las que Revit tiene en su catálogo, como placas base o cartelas, se crean como conexiones de acero. Las demás llegan como una familia editable cada una.'],
      ],
    },
    en: {
      slug: 'ifc-to-native-revit', menu: 'IFC to native Revit',
      title: 'IFC to Native Revit Elements: Tekla, CYPECAD, Advance Steel | BIMS',
      desc: 'Turn an IFC from Tekla, CYPECAD or Advance Steel into native, editable Revit columns, beams, walls and slabs, with an audit of every element.',
      h1: 'Turn an IFC into native, editable Revit elements',
      resumen: 'When you link an IFC, the model reaches Revit as geometry you cannot edit or schedule by type. BIMS reads the data in the file and rebuilds columns, beams, walls, slabs, stairs and footings as Revit elements. The feature is in beta and ships with the early access of the Professional and Company plans.',
      faq: [
        ['How do I bring a Tekla model into Revit?', 'Export the model from Tekla to IFC. In Revit, open the BIMS importer, tell it the file comes from another program, and select it.'],
        ['What happens to elements that cannot be converted?', 'They are kept as exact geometry instead of being lost. The final summary counts whatever did not pass the comparison with the original IFC.'],
        ['Does it convert Tekla steel connections?', 'Connections that exist in the Revit catalogue, such as base plates or haunches, are created as Revit steel connections. The rest arrive as one editable family each.'],
      ],
    },
  },
  {
    caso: 'tarrajeo', video: 'b-g0enh0D6o',
    es: {
      slug: 'tarrajeo-en-revit', menu: 'Tarrajeo en Revit',
      title: 'Tarrajeo en Revit por habitación, con metrado | BIMS',
      desc: 'Crea el tarrajeo (revoque, pañete, enlucido) y el contrapiso de cada ambiente en Revit a partir de las habitaciones, como muros y suelos nativos que se pueden metrar.',
      h1: 'Tarrajeo en Revit a partir de las habitaciones',
      resumen: 'El tarrajeo (revoque, pañete o enlucido, según el país) se puede meter como una capa más del muro, pero así no se controla por ambiente. BIMS lo crea como elementos aparte que siguen el contorno de cada habitación, y así se mide y se presupuesta ambiente por ambiente.',
      faq: [
        ['¿Capa del muro o elemento aparte?', 'Como capa es más rápido de dibujar, pero hereda los límites del muro. Como elemento aparte puede cambiar de un ambiente a otro y medirse por habitación. BIMS sigue el segundo camino.'],
        ['¿Hace falta tener las habitaciones creadas?', 'Sí. BIMS usa las habitaciones (rooms) para saber qué muros y columnas limitan cada ambiente. También las lee de modelos vinculados.'],
        ['¿También crea el piso?', 'Sí. Puede generar el contrapiso con el contorno del ambiente y el tipo de suelo que elijas.'],
      ],
    },
    en: {
      slug: 'revit-plastering', menu: 'Plastering in Revit',
      title: 'Revit Plastering and Wall Finishes by Room | BIMS',
      desc: 'Create plaster, render and screed in Revit from the rooms in your model, as native walls and floors you can quantify room by room.',
      h1: 'Plaster and wall finishes in Revit, room by room',
      resumen: 'You can add plaster as another layer of the wall, but then you cannot control it by room. BIMS creates it as separate elements that follow the outline of each room, so you can measure and price finishes one room at a time.',
      faq: [
        ['Wall layer or separate element?', 'A layer is quicker to draw, but it inherits the limits of the wall. A separate element can change from one room to the next and be measured by room. BIMS takes the second approach.'],
        ['Do I need rooms in the model?', 'Yes. BIMS uses the rooms to know which walls and columns bound each space. It can also read them from linked models.'],
        ['Does it create the floor finish too?', 'Yes. It can generate the screed from the room outline, using the floor type you choose.'],
      ],
    },
  },
  {
    caso: 'acero', extra: 'despiece', video: '',
    es: {
      slug: 'acero-de-refuerzo-en-revit', menu: 'Acero de refuerzo en Revit',
      title: 'Acero de refuerzo en Revit: armado y planilla de corte | BIMS',
      desc: 'Modela y detalla en Revit el acero de columnas, vigas, muros, losas y escaleras con E.060, ACI 318 o NSR-10, y exporta la planilla de corte a Excel.',
      h1: 'Acero de refuerzo en Revit: del armado a la planilla de corte',
      resumen: 'Colocar barra por barra en Revit es lento, y la planilla de corte suele rehacerse a mano en Excel. Con BIMS indicas los diámetros y el número de barras de tu diseño. El complemento pone el detallado (desarrollo, ganchos, traslapes y confinamiento) y saca la planilla del propio modelo.',
      faq: [
        ['¿BIMS diseña la estructura?', 'No. Modela y detalla el acero que tú defines, o propone la cuantía mínima de la norma para que la revises. El diseño por cargas y su firma son del ingeniero estructural.'],
        ['¿Qué normas incluye?', 'NTP E.060 (Perú), ACI 318-19, ACI 318-25 y NSR-10 (Colombia).'],
        ['¿La planilla de corte sirve con barras que no puso BIMS?', 'Sí. El despiece lee la armadura que ya está en el modelo, la haya colocado quien la haya colocado, y no modifica el proyecto.'],
      ],
    },
    en: {
      slug: 'revit-rebar', menu: 'Rebar in Revit',
      title: 'Revit Rebar Add-in: Detailing and Cutting List to Excel | BIMS',
      desc: 'Model and detail rebar in Revit for columns, beams, walls, slabs and stairs to ACI 318, NSR-10 or E.060, and export the cutting list to Excel.',
      h1: 'Rebar in Revit: from detailing to the cutting list',
      resumen: 'Placing rebar one bar at a time in Revit is slow, and the cutting list is often rebuilt by hand in Excel. With BIMS you enter the bar diameters and counts of your design. The add-in handles the detailing (development, hooks, laps and confinement) and takes the cutting list from the model itself.',
      faq: [
        ['Does BIMS design the structure?', 'No. It models and details the rebar you define, or proposes the code minimum for you to review. Designing for loads, and signing the design, belongs to the structural engineer.'],
        ['Which codes are included?', 'ACI 318-19, ACI 318-25, NSR-10 (Colombia) and NTP E.060 (Peru).'],
        ['Does the cutting list work with rebar that BIMS did not place?', 'Yes. It reads whatever rebar is already in the model, whoever placed it, and does not modify the project.'],
      ],
    },
  },
  {
    caso: 'dwg-export', video: 'no7dvQfRitI',
    es: {
      slug: 'exportar-revit-a-dwg-con-imagenes', menu: 'Exportar Revit a DWG con imágenes',
      title: 'Exportar planos de Revit a DWG con las imágenes incluidas | BIMS',
      desc: 'Revit exporta las imágenes de las láminas como archivos sueltos y se pierden al enviar el DWG. BIMS las inserta dentro del archivo.',
      h1: 'Exportar de Revit a DWG sin perder las imágenes',
      resumen: 'Si el DWG que enviaste se abre sin el logo o sin las fotos, suele ser porque Revit guarda las imágenes de la lámina en archivos aparte y el DWG solo apunta a ellos. Puedes enviar siempre la carpeta completa o usar BIMS, que inserta las imágenes dentro del DWG.',
      faq: [
        ['¿Por qué desaparecen las imágenes al enviar el DWG?', 'Porque el DWG guarda solo la ruta de cada imagen. Si quien lo recibe no tiene esos archivos, AutoCAD no las encuentra.'],
        ['¿Se puede arreglar sin un complemento?', 'Sí: envía el DWG junto con todos los archivos de imagen, por ejemplo con ETRANSMIT de AutoCAD. Funciona mientras nadie los separe.'],
        ['¿Puedo exportar varias láminas a la vez?', 'Sí. Eliges las láminas en una lista y BIMS respeta tu configuración de exportación.'],
      ],
    },
    en: {
      slug: 'revit-export-dwg-with-images', menu: 'Export Revit to DWG with images',
      title: 'Export Revit Sheets to DWG with Embedded Images | BIMS',
      desc: 'Revit exports sheet images as loose files that go missing when you send the DWG. BIMS embeds them inside the file.',
      h1: 'Export Revit to DWG without losing the images',
      resumen: 'If the DWG you sent opens without the logo or the photos, it is usually because Revit saves sheet images as separate files and the DWG only points to them. You can always send the whole folder, or use BIMS, which embeds the images inside the DWG.',
      faq: [
        ['Why do images disappear when I send the DWG?', 'Because the DWG only stores the path to each image. If the recipient does not have those files, AutoCAD cannot find them.'],
        ['Can I fix it without an add-in?', 'Yes: send the DWG together with every image file, for example with ETRANSMIT in AutoCAD. It works as long as nobody separates them.'],
        ['Can I export several sheets at once?', 'Yes. You pick the sheets from a list, and BIMS follows your export settings.'],
      ],
    },
  },
  {
    // Solo con licencia de pago: el botón principal lleva a los planes y no a la prueba.
    caso: 'asistente', video: '', soloPago: true,
    es: {
      slug: 'asistente-ia-revit', menu: 'Asistente de IA para Revit',
      title: 'Asistente de IA para Revit: Claude, Gemini y GPT | BIMS',
      desc: 'Chat de IA dentro de Revit: consulta tu modelo, mide encofrado y acero y usa las herramientas de BIMS con tu permiso. Claude, Gemini, GPT o modelos locales.',
      h1: 'Un asistente de IA dentro de Revit que te pide permiso',
      resumen: 'Escribe lo que necesitas y BIMS lo consulta o lo hace en el modelo abierto. Tú eliges la IA, usas tu propia clave y, por defecto, apruebas cada cambio antes de que se aplique.',
      aviso: 'Incluido en las licencias de pago. No está disponible en la prueba gratuita.',
      faq: [
        ['¿Qué datos de mi modelo se envían?', 'Lo que escribes y lo que la IA consulta para responder: nombres, parámetros, cantidades y rutas de archivos, entre otros. Va de tu equipo al proveedor que elijas, según sus condiciones. BIMS no recibe ni guarda tus conversaciones ni tu clave.'],
        ['¿Puedo usarlo sin enviar datos fuera?', 'Sí, con un modelo local en tu equipo, por ejemplo con Ollama. La calidad de las respuestas depende del modelo que instales.'],
        ['¿Cuánto cuesta usar la IA?', 'El asistente viene con tu licencia de pago de BIMS. El consumo de la IA lo pagas aparte a tu proveedor, según tu plan con él. El chat muestra las unidades de texto (tokens) usadas.'],
        ['¿Puede cambiar mi modelo sin preguntarme?', 'Por defecto, no: pide tu permiso antes de cada cambio. Si quieres, puedes activar un modo automático para cambios pequeños o para todos.'],
        ['¿Funciona con Claude u otros asistentes externos?', 'Sí. BIMS incluye un conector MCP para Claude y otras aplicaciones compatibles, que funciona en el mismo equipo donde tienes abierto Revit. En ese caso, los permisos se gestionan en la aplicación externa.'],
        ['¿La IA diseña la estructura?', 'No. Consulta el modelo y usa las herramientas de BIMS. La IA puede equivocarse: revisa siempre el resultado. El diseño y su firma son del ingeniero estructural.'],
      ],
    },
    en: {
      slug: 'revit-ai-assistant', menu: 'AI assistant for Revit',
      title: 'AI Assistant for Revit: Claude, Gemini and GPT | BIMS',
      desc: 'AI chat inside Revit: query your model, measure formwork and rebar, and run BIMS tools with your permission. Works with Claude, Gemini, GPT or local models.',
      h1: 'An AI assistant inside Revit that asks for your permission',
      resumen: 'Type what you need and BIMS looks it up or does it in the open model. You choose the AI, use your own key and, by default, approve each change before it is applied.',
      aviso: 'Included in paid licenses. Not available in the free trial.',
      faq: [
        ['What data from my model is sent?', 'What you type and what the AI reads to answer: names, parameters, quantities and file paths, among others. It goes from your computer to the provider you choose, under its terms. BIMS does not receive or store your conversations or your key.'],
        ['Can I use it without sending data out?', 'Yes, with a local model on your computer, for example with Ollama. The quality of the answers depends on the model you install.'],
        ['How much does the AI cost?', 'The assistant comes with your paid BIMS license. You pay your provider separately for AI usage, under your plan with them. The chat shows the text units (tokens) used.'],
        ['Can it change my model without asking?', 'Not by default: it asks for your permission before each change. If you prefer, you can turn on an automatic mode for small changes or for all of them.'],
        ['Does it work with Claude or other external assistants?', 'Yes. BIMS includes an MCP connector for Claude and other compatible applications, which works on the same computer where Revit is open. In that case, permissions are managed in the external application.'],
        ['Does the AI design the structure?', 'No. It reads the model and uses the BIMS tools. AI can make mistakes: always check the result. Designing and signing the design belong to the structural engineer.'],
      ],
    },
  },
];

/** Dirección de una página en un idioma. */
export const rutaPagina = (p, lang) => (lang === 'en' ? `/en/${p.en.slug}/` : `/${p.es.slug}/`);
