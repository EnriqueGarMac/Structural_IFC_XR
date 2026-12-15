# StrucVerse

**XR-EDU - Integración curricular de la realidad extendida en ingeniería civil, edificación, arquitectura y patrimonio construido.**  
Proyecto de Innovación Docente 2026 · Universidad de Granada

### 🌐 [Abrir la aplicación web — StrucVerse](https://enriquegarmac.github.io/Structural_IFC_XR/)

**Visualización interactiva de modelos BIM y análisis estructural en 3D, realidad aumentada, mixta y virtual.** Funciona desde el navegador, con experiencias inmersivas para Meta Quest y opciones móviles según el dispositivo.

## ¿Qué permite hacer?

- **Explorar modelos BIM/IFC:** visualizar edificios y estructuras, seleccionar elementos, ocultar capas, ajustar transparencias e inspeccionar la estructura resistente.
- **Visualizar resultados estructurales:** cargas, deformadas amplificadas, desplazamientos nodales, esfuerzos internos, reacciones, modos de vibración y pandeo lineal, cuando están disponibles en los datos importados.
- **Comparar modelo arquitectónico y modelo analítico:** superponer IFC y resultados, o mostrar únicamente barras, nudos y resultados del modelo de cálculo.
- **Interactuar en XR:** recorrer y manipular los modelos con mandos de Meta Quest en realidad mixta (RM) o realidad virtual (VR). También hay visualización 3D web y opciones de AR móvil.
- **Exportar ejemplos docentes:** descargar modelos IFC4 y resultados FEM en JSON.

## Experiencias incluidas

| Experiencia | Contenido |
| --- | --- |
| **Edificio residencial de tres plantas** | Modelo BIM con espacios interiores, cerramientos y estructura. Casos de peso propio y viento con análisis matricial simplificado de pórticos planos. |
| **Nave industrial metálica** | Pórticos y cerchas, cubierta y entorno industrial. Visualización de cargas, deformaciones, esfuerzos y reacciones. |
| **Celosías articuladas** | Actividad docente para modificar cargas y secciones y calcular desplazamientos, reacciones, axiles, tensiones y deformaciones mediante el método matricial de rigidez. |
| **Concurso de pasarelas** | Diseñar una pasarela entre dos apoyos con barras y tirantes, aplicar una carga, comprobar resistencia y flecha, comparar el peso y observar una representación esquemática del fallo. |

Las experiencias docentes se encuentran en la sección **Recursos docentes** de la aplicación.

## Modos de visualización

- **Vista 3D:** navegador de escritorio o móvil, sin gafas.
- **Meta Quest RM:** superposición del modelo sobre el entorno real mediante WebXR y passthrough. La detección de superficies depende del navegador.
- **Meta Quest VR:** inspección en un entorno virtual, con menú inmersivo y controles mediante mandos.
- **Android AR:** colocación e interacción en realidad aumentada en dispositivos compatibles con WebXR.
- **iPhone/iPad:** visualización en AR Quick Look mediante exportación USDZ de una instantánea de la escena. No permite editar interactivamente el modelo dentro de Quick Look.

Para utilizar las gafas, abre el **[enlace de la aplicación](https://enriquegarmac.github.io/Structural_IFC_XR/)** en Quest Browser y selecciona el modo RM o VR.

## Controles en Quest

- Gatillo izquierdo mantenido: mueve el menú con el mando, sin saltos al agarrarlo.
- Mientras mantienes el gatillo izquierdo, mueve el joystick izquierdo arriba/abajo para aumentar/reducir el menú.
- Suelta el gatillo para fijar el menú. Pulsa X en el mando izquierdo para recentrarlo y recuperar su escala inicial.
- Gatillo derecho: botones y selección estructural. Se conservan los controles de la maqueta.
- En VR, se muestran los modelos 3D de los mandos mediante WebXR Input Profiles, con seguimiento de posición y animación de sus componentes compatibles. Se descargan al conectar los mandos; requieren acceso a la CDN. En realidad mixta se conservan únicamente los rayos virtuales.

Las herramientas de benchmark y diagnóstico están ocultas por defecto. Para habilitarlas, abre la aplicación con `?diagnostics=1`.

## Modelos y resultados propios

Puedes cargar un archivo **IFC** para la geometría BIM y un archivo **JSON** compatible para el modelo analítico y los resultados. La aplicación incluye un conversor de exportaciones Excel de **SAP2000**:

```bash
python scripts/sap2000_to_xr.py Modelo.xlsx -o Modelo_XR.json
```

Exporta desde SAP2000 las tablas de geometría y los resultados que necesites antes de ejecutar el conversor. La aplicación **no ejecuta SAP2000**: visualiza los resultados previamente calculados. La alineación entre IFC y modelo analítico puede ajustarse en el visor.

Los ejemplos docentes incluyen, además del edificio y la nave, la **cubierta del Santiago Bernabéu**: una idealización docente de la cubierta fija (celosía espacial de 1462 nudos y 3136 barras) calculada en SAP2000, con desplazamientos, esfuerzos y reacciones de peso propio (`PP`), una carga de demostración de 1 kN/m² (`DEMO_Q`) y la cubierta retráctil (`DEMO_CARRIL`). Se carga junto con el **IFC del estadio** (`public/ejemplos/bernabeu.ifc`: estructura de la cubierta, retráctil abierta, cubrición, fachada, graderío, campo, torres y calle), en los mismos ejes que SAP2000, de modo que las capas se encienden y apagan como en cualquier IFC: *Modelo BIM completo*, *Estructura resistente* (solo las 3136 barras, que se reconocen por su nombre de SAP2000) y *Modelo de cálculo*. El visor respeta la transparencia del IFC (fachada y cubrición). Los resultados están en `public/ejemplos/bernabeu.json`; se abre también con `?ejemplo=bernabeu` y se regenera con `tools/export_xr.py` de `sap2000-miscelanea`.

Los modelos docentes de pandeo (generados con `sap2000-miscelanea`) añaden a la vista **Modos de pandeo** las tensiones antes de pandear, el mapa **¿pandea o plastifica?**, un **modo pregunta** con descarga de respuestas en CSV y un símbolo por apoyo. En Quest se abren con **DOCENCIA: TENSIONES Y PREGUNTAS**. Detalles y tablas necesarias en [docs/DOCENCIA_PANDEO.md](docs/DOCENCIA_PANDEO.md).

## Ejecutar localmente

Requiere Node.js:

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Para ejecutar las pruebas automatizadas, utiliza `npm test`. La publicación web se realiza mediante GitHub Pages. Más información en [GITHUB_PAGES.md](GITHUB_PAGES.md).

## Alcance y limitaciones

**Prototipo de investigación y docencia.** Los ejemplos incorporan modelos mecánicos simplificados, no análisis tridimensionales completos. Las deformadas y animaciones de colapso pueden estar amplificadas o ser ilustrativas. El concurso no verifica pandeo ni todos los estados límite de una pasarela real. **No debe utilizarse para dimensionar estructuras ni certificar su seguridad.**

Desarrollado con **Three.js, WebXR, web-ifc y Vite**.

### Depuración docente de métodos energéticos

Abre la URL habitual de StrucVerse y pulsa **Modo profesor** en la barra superior o en el menú de recursos docentes de Quest. Introduce la clave docente para habilitar **PROF. · PASAR**, que completa y valida la etapa actual con los resultados de referencia, o avanza desde una pantalla de revisión. Puedes desactivar el modo desde el mismo control. Se mantiene durante la sesión de la página, no tras recargar. Es un modo de depuración del cliente, no un sistema de autenticación ni una garantía de integridad para exámenes.

### Compartir la vista VR durante la práctica de métodos energéticos

1. En el PC, pulsa **Compartir VR → Crear sala desde PC**. Aparecen dos QR grandes, separados verticalmente: **QR 1 · SOLO GAFAS VR** y **QR 2 · SOLO MÓVILES**. Pulsa **Ampliar QR de gafas** o **Ampliar QR de espectadores** para mostrar únicamente el código elegido a pantalla completa. Pulsa **Volver a la sala** o Esc para regresar. Mantén abierta la pestaña del PC durante la práctica.
2. En las Quest, utiliza el lector de QR del sistema (si está disponible) para abrir el enlace privado en Quest Browser. La aplicación se vincula automáticamente a la sala. Pulsa **Ocultar**, abre la práctica y activa VR mediante el botón correspondiente. Si no puedes escanear el QR, abre el enlace privado manualmente.
3. Los otros tres integrantes escanean el QR de espectadores con la cámara del móvil. También pueden introducir el código de sala en **Compartir VR → Unirme como espectador**. No necesitan una cuenta de Meta.
4. **Seguir vista VR** reproduce la posición y orientación del visor respecto a la celosía, los dos menús docentes flotantes, sus cambios de posición, escala y contenido, y los punteros de los mandos. Los botones reflejan la selección del usuario de las gafas, no son interactivos para el espectador. **Exploración libre** permite orbitar y ampliar el modelo sin alterar el ejercicio y oculta los menús y punteros. En el móvil se recomienda la orientación horizontal. El anfitrión puede pulsar **Ver desde este PC** y regresar al panel sin cerrar la sala.
5. Para finalizar, pulsa **Cerrar sala** en el PC. Si no hay PC disponible, la opción **Crear sala desde gafas (sin PC)** mantiene la modalidad directa anterior.

La sala admite una fuente VR y tres espectadores. El servidor retransmite el estado estructural, la cámara, los rayos de los mandos y copias comprimidas de los menús docentes (incluidos los valores del ejercicio visibles para el grupo). No se captura el vídeo, el entorno real ni las páginas de registro, correo o contraseña. Las texturas se actualizan cuando cambia el menú, con un máximo de cuatro capturas por segundo y un límite de tamaño por imagen, mientras la pose se actualiza a 15 Hz. La invitación privada de las gafas incluye una clave aleatoria de 128 bits, distinta del enlace de espectadores; debe compartirse exclusivamente con el participante VR. No constituye un sistema de autenticación para exámenes. Los QR se generan en el navegador usando qrcode-generator 1.4.4 desde jsDelivr, sin enviar los enlaces a un servicio de generación de imágenes. La comunicación utiliza WebSocket seguro (WSS) con el Worker strucverse-relay.imis-laboratory.workers.dev y un Durable Object por sala. No se requieren conexiones directas entre dispositivos ni una Wi-Fi común. Se necesita internet y acceso WSS al servidor por el puerto 443. Las salas expiran a las cuatro horas. La aplicación intenta reconectarse automáticamente ante cortes temporales. Esta primera versión cubre las celosías de métodos energéticos, no los IFC importados ni el concurso, y no transmite passthrough ni modelos físicos de los mandos. Comprueba el lector QR del sistema de las Quest y el funcionamiento real en la red del aula.
