# Docencia del pandeo: tensiones, modo pregunta y apoyos

Los modelos docentes de pandeo (repositorio `sap2000-miscelanea`) añaden al JSON tres bloques
opcionales que el visor aprovecha en la vista **Modos de pandeo**. En escritorio aparecen en
**Análisis**, bajo la amplitud de la forma; en Meta Quest, en el botón
**DOCENCIA: TENSIONES Y PREGUNTAS** de la página de resultados.

- **Mostrar en las placas.** Hay tres opciones:
  - **Forma del modo**: la vista habitual.
  - **Tensiones antes de pandear**: tensión principal de membrana más compresiva (azul) o tracción
    (rojo), a la carga de referencia o multiplicada por λ.
  - **¿Pandea o plastifica?**: cada placa se colorea con λ_cr·σ_vm/fy. En verde pandea antes de
    plastificar; en rojo, a la carga crítica esa placa ya habría plastificado.

  El resumen da λ_cr, la carga de primera plastificación λ_y = fy/σ_vm,máx, la esbeltez
  λ̄ = √(λ_y/λ_cr) y el veredicto. Para λ_y no se cuentan las placas que tocan un apoyo, donde las
  reacciones concentran tensiones.
- **Modo pregunta.** Oculta la forma y λ. El alumno:
  1. ordena las piezas del modelo de menor a mayor carga crítica;
  2. en cada caso, dice el tipo de pandeo entre cuatro opciones;
  3. señala con el ratón o el mando dónde pandea; acierta si el punto está por encima del 50 % de
     la amplitud máxima del modo;
  4. estima λ entre cuatro valores separados un factor 2.

  Después se revela el modo, con una explicación y enlaces a otros modos de interés. Las respuestas
  se descargan en CSV, con el nombre del alumno. Las respuestas correctas van en el JSON: es una
  herramienta de aprendizaje, no de examen.
- **Apoyos por grupos.** Los grupos de nudos de SAP2000 llamados `BC_<TIPO>_<lugar>` se dibujan como
  **un símbolo por apoyo**, en lugar de uno por nudo restringido, que en un modelo de placas llena
  la base de símbolos. Se ajustan al tamaño de la sección. Tipos: `FORK` (horquilla), `PIN`,
  `FIXED`, `GUIDED`, `BEARING`, `BASEPLATE`, `LATERAL` (coacción continua: marcas a lo largo de la
  línea), `STAY` (coacción puntual), `RIGIDJOINT`, `ENDPLATE` y `EDGE`. Al hacer clic en un símbolo
  se muestra su descripción.

El conversor lee para ello cuatro tablas, todas opcionales:
- `Groups 2 - Assignments`: grupos `BC_*` de nudos.
- `Element Stresses - Area Shells`: las tensiones del caso estático con la misma carga que cada caso
  de pandeo. El caso se empareja con `Case - Static 1 - Load Assigns`. Basta una fila por placa.
- `MatProp 03a - Steel Data`: fy.

Escribe `supports`, `areaStresses` (MPa) y `materials[...].fy_MPa`. El bloque `teaching`, con las
preguntas y las respuestas, lo añade el generador de modelos. Sin estos datos el visor funciona como
antes.

Para exportar desde SAP2000 a mano, añade a las tablas habituales `Element Stresses - Area Shells`
(solo el caso estático con la carga del pandeo), `Groups 2 - Assignments`, `Case - Static 1 - Load Assigns`
y `MatProp 03a - Steel Data`.


## Experiencia 04 · Pandeo de estructuras y códigos QR

Los modelos se publican con la web en `public/pandeo/<id>.json` y se listan, por grupos, en
`public/pandeo/catalog.json` (`buckling-catalog.mjs`). Hay tres formas de abrirlos, todas con
`app.openBucklingModel(id)`:

- **Web**: pestaña *Recursos docentes* → tarjeta *Experiencia 04 · Pandeo de estructuras metálicas* → un
  botón por modelo. Abre el modelo en la vista «Modos de pandeo» y pasa a la pestaña *Análisis*, donde está el
  panel docente.
- **Quest**: *Recursos docentes · Elegir experiencia* → *04 · Pandeo de estructuras* → modelo. Se abre
  directamente la página docente; *Otro modelo* vuelve a la lista.
- **Enlace o QR**: `https://enriquegarmac.github.io/Structural_IFC_XR/?pandeo=A1`. La hoja de QR se genera en
  sap2000-miscelanea con `tools/make_qr_sheet.py`, que lee este mismo catálogo.

Para añadir un modelo: copia su `_XR.json` como `public/pandeo/<id>.json` y añade una entrada (id, título,
nombre corto y resumen) a su grupo en `catalog.json`. Una prueba comprueba que cada entrada tiene su JSON.

## Enunciado y orden de las preguntas

El bloque `TEACHING` de cada modelo puede llevar un `statement` (`text` y filas `data` [etiqueta, valor]) con
los datos para estimar λ a mano, y un `magnitude_prompt` para la pregunta de λ. El modo pregunta empieza por el
enunciado (en la web, también en el desplegable *Enunciado*; en las Quest, botón *Enunciado*). Después: ordenar
las piezas, identificar el tipo de pandeo **viendo la forma del modo** (λ oculto), señalar dónde pandea (forma
oculta, solo si `ask_where`) y estimar λ. λ no se muestra hasta revelar la respuesta.

