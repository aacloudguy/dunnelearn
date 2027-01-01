# DunneLearn: instalación y guía de uso

**Idiomas:** [English](../en/GUIDE.md) · [Deutsch](../de/GUIDE.md) · [Français](../fr/GUIDE.md) · **Español** · [日本語](../ja/GUIDE.md)

DunneLearn es una app de lectura gratuita y de código abierto para personas que aprenden idiomas. Abre una página web, pega un texto o suelta una imagen, y te muestra el texto en el idioma que estás aprendiendo junto a una traducción a tu propio idioma. Unas notas al margen te explican la gramática y las palabras. Puedes aprender **alemán, francés, español, japonés o inglés**, y tu propio idioma puede ser uno de unos 25.

Esta guía es para todo el mundo, no solo para personas con conocimientos técnicos. Si un paso te parece difícil, pide a alguien que lo haga contigo (un amigo, un familiar o un asistente de IA). En [AI-HELPER.md](AI-HELPER.md) te explicamos cómo pedir ayuda a un asistente de IA y te damos un mensaje para copiar y pegar.

---

## ⚠️ Lee esto primero: 7 reglas de seguridad

1. **Descarga DunneLearn solo desde <https://dunnecorp.com/download>** (o desde la página oficial de GitHub a la que enlaza). Las copias de otras páginas web pueden estar modificadas para robarte las claves de API.

2. **Tus cuentas son solo tuyas.** Usa tu propia cuenta de Anthropic o de Google. No compartas tus contraseñas y no dejes que otras personas usen DunneLearn con tu cuenta.

3. **Trata una clave de API como el número de una tarjeta de crédito.** Una *clave de API* es una contraseña larga de Anthropic (empieza por `sk-ant-`) o de Google. Cualquiera que la tenga puede gastar el dinero de esa cuenta.
   - Introdúcela solo en **⚙ Ajustes → Motores → Claves de API** de DunneLearn. DunneLearn la guarda en el llavero de tu sistema (la caja fuerte de contraseñas que viene en tu ordenador o tu teléfono) y no la vuelve a mostrar.
   - **Nunca** la pegues en un correo, un mensaje de chat, un documento o un asistente de IA.
   - Si crees que se ha filtrado, bórrala enseguida (en <https://platform.claude.com> o en <https://aistudio.google.com>) y crea una nueva.

4. **Tu biblioteca es tu diario.** DunneLearn guarda en su carpeta de datos tu historial de lectura, tu vocabulario, tus tarjetas de estudio, las imágenes que has añadido, el texto que has pegado y lo que has gastado (mira [Tu biblioteca](#tu-biblioteca)). No la subas a internet, no la envíes por correo y no la pongas en GitHub.

5. **Lo que lees se envía al motor que elijas.** Con **Claude**, cada párrafo o imagen va a Anthropic, y con **Gemini**, a Google, para traducirlo y explicarlo. Eso no es problema para noticias, artículos y libros. No pegues nada privado o confidencial, como cartas de otras personas, documentos del trabajo, información médica o contraseñas. Con **Ollama**, todo se queda en tus propios ordenadores.

6. **Las notas pueden tener errores.** Los modelos son muy buenos, pero a veces se equivocan. Es más probable en las notas marcadas con **«compruébalo»**, que vienen de los modelos más baratos o más pequeños. Si algo te parece raro, compruébalo en un diccionario.

7. **No desactives la protección de tu ordenador.** Para instalar DunneLearn nunca hace falta `sudo`, escribir tu contraseña en una terminal ni desactivar Gatekeeper, SmartScreen o tu antivirus. Si alguien te dice que lo hagas, detente.

---

## Lo que necesitas

- **Un ordenador o una tableta:**
  - **Mac** con macOS 13 (Ventura) o posterior, con Apple silicon o Intel.
  - **Windows** 10 u 11 (64 bits).
  - **Linux** (64 bits; Ubuntu 22.04 o posterior, o un sistema parecido).
  - **iPad o iPhone** con iOS/iPadOS 18 o posterior: próximamente, a través de la app TestFlight de Apple.
- **Conexión a internet.**
- **Un "motor"** que haga la traducción. Puedes configurar más de uno y cambiar cuando quieras:

| Motor | Lo que necesitas | Lo que cuesta |
|---|---|---|
| **Claude** (de Anthropic) | Una cuenta de API de Anthropic con créditos, y una clave de API | Pagas lo que usas: medio centavo de dólar o menos por párrafo con el modelo predeterminado, es decir, unos 10 centavos por un artículo largo. |
| **Gemini** (de Google) | Una cuenta de Google AI Studio y una clave de API | Pagas lo que usas, unas tres veces más que con Claude: alrededor de 1 centavo de dólar por párrafo con el modelo predeterminado. Google también ofrece un nivel gratuito, pero entonces puede usar lo que lees para mejorar sus productos. |
| **Ollama** (en tu propio ordenador) | La app gratuita Ollama y un modelo descargado en ella | Gratis. Necesita un ordenador potente (16 GB de memoria o más es un buen punto de partida); las notas son más sencillas que las de Claude o Gemini. Un iPad o un iPhone puede usar Ollama en un ordenador de casa. |

DunneLearn deja de usar Claude y Gemini cuando llega a un límite de gasto mensual: 5 USD, salvo que lo cambies. Los costes de arriba se midieron en diciembre de 2026 con párrafos completos de unas 35 palabras; los cortos cuestan menos. Volver a leer la misma página no cuesta nada.

---

## Instalación

### En un Mac

1. En <https://dunnecorp.com/download>, descarga **DunneLearn for macOS** (un archivo `.dmg`).
2. Haz doble clic en él. En la ventana que se abre, arrastra **DunneLearn** a la carpeta **Aplicaciones**.
3. Abre DunneLearn desde **Aplicaciones** (o pulsa **⌘ Espacio** y escribe *DunneLearn*). La primera vez, tu Mac te pregunta si quieres abrir una app descargada de internet: haz clic en **Abrir**. DunneLearn está firmado y revisado por Apple, así que no aparece ningún otro aviso.

### En Windows

1. En <https://dunnecorp.com/download>, descarga **DunneLearn for Windows** (un archivo que termina en `-setup.exe`).
2. Haz doble clic en él. Puede que Windows muestre un recuadro azul, *«Windows protegió su PC»*, porque DunneLearn es nuevo y todavía no está firmado para Windows. Haz clic en **Más información**, comprueba que la app es **DunneLearn** y después haz clic en **Ejecutar de todas formas**. (No desactives SmartScreen.)
3. Sigue los pasos del instalador. Después tendrás DunneLearn en el menú Inicio.

Si el instalador dice que necesita **WebView2**, deja que lo descargue: es la parte de Windows que dibuja la ventana de DunneLearn, y la mayoría de los ordenadores con Windows 10 y 11 ya la tienen.

### En Linux

1. En <https://dunnecorp.com/download>, descarga una de estas dos opciones:
   - el **`.deb`** para Ubuntu, Debian y sistemas parecidos: ábrelo con tu instalador de software, o ejecuta `sudo apt install ./DunneLearn_*.deb` en una terminal (este es el único caso en que `sudo` es normal: es el propio instalador de tu sistema);
   - o la **AppImage** para cualquier otro sistema: haz clic derecho sobre ella → **Propiedades** → permite ejecutarla como programa, y después haz doble clic en ella.
2. DunneLearn guarda las claves de API en el llavero de tu escritorio (GNOME Keyring o KWallet). Si el llavero está bloqueado, puede que tu escritorio te pida desbloquearlo cuando se abre DunneLearn. Es lo esperado.

### En un iPad o un iPhone

DunneLearn para iPad y iPhone llegará a través de **TestFlight**, la app de Apple para probar apps antes de que lleguen al App Store. La página de descarga avisará cuando esté. Entonces:

1. Instala **TestFlight** desde el App Store.
2. Abre el enlace de invitación que has recibido (o el enlace público de TestFlight en la página de descarga) y toca **Aceptar** y después **Instalar**.
3. Abre DunneLearn desde tu pantalla de inicio. Las versiones de TestFlight duran 90 días; TestFlight te avisa cuando hay una nueva.

Tu iPad o tu iPhone tiene su propia biblioteca: lo que lees en el ordenador no aparece ahí.

---

## Conecta un motor

Abre DunneLearn y haz clic en **⚙** (Ajustes), arriba a la derecha. Elige **A**, **B** o **C**, o más de uno.

**A. Claude (Anthropic)**

1. Ve a <https://platform.claude.com>, crea una cuenta y añade créditos en **Billing** (facturación). Ya que estás ahí, pon un límite de gasto mensual como protección extra.
2. Abre **API Keys** (claves de API) y crea una clave. Cópiala. Empieza por `sk-ant-`.
3. En DunneLearn, abre **⚙ → Motores → Claves de API**. En **Clave de API de Claude**, pega la clave y haz clic en **Guardar**. Entonces aparece **clave guardada**, y la clave no se vuelve a mostrar.

**B. Gemini (Google)**

1. Ve a <https://aistudio.google.com>, inicia sesión con tu cuenta de Google y elige **Get API key** (conseguir una clave de API). Si quieres pagar lo que usas en lugar de usar el nivel gratuito, configura ahí la facturación.
2. Crea una clave y cópiala.
3. En DunneLearn, abre **⚙ → Motores → Claves de API**. En **Clave de API de Gemini**, pégala y haz clic en **Guardar**.

En un Mac, la primera vez que DunneLearn usa una clave, puede que macOS te pregunte si DunneLearn puede usarla desde tu Llavero. Haz clic en **Permitir siempre**.

**C. Ollama (gratis, en tu propio ordenador)**

1. Descarga Ollama desde <https://ollama.com> y ábrelo.
2. Descarga un modelo. Abre Terminal (Mac, Linux) o PowerShell (Windows) y escribe, por ejemplo (son varios gigabytes, así que tarda un rato):

   ```
   ollama pull qwen3
   ```

   Los modelos más grandes escriben mejores notas, pero necesitan más memoria. Si DunneLearn dice que Ollama va demasiado lento, prueba uno más pequeño.
3. En DunneLearn, abre **⚙ → Motores → Ollama**. Si Ollama funciona en este ordenador, deja la dirección vacía, haz clic en **Buscar modelos** y elige el modelo.

**Ollama en otro ordenador** (por ejemplo, un PC potente en casa para tu iPad o para un portátil pequeño)

1. En ese ordenador, deja que Ollama acepte conexiones de tu red de casa: en los ajustes de la app Ollama, activa *Expose Ollama to the network* (mostrar Ollama en la red). Haz esto solo en tu propia red de casa.
2. Busca la dirección de ese ordenador en sus ajustes de red. Se parece a `192.168.1.20`.
3. En DunneLearn, abre **⚙ → Motores → Ollama**. Escribe la dirección en **Dirección**, arriba del todo en el recuadro de Ollama, y haz clic en **Buscar modelos**. (Un iPad o un iPhone te pregunta una vez si DunneLearn puede buscar dispositivos en tu red local: toca **Permitir**.)
4. En **Modelo**, elige uno. La lista muestra todos los modelos que tiene ese ordenador; puedes cambiar cuando quieras.
5. En **Motor de anotación**, elige **Ollama**. El recuadro «Dos pasos antes de empezar» desaparece entonces de la página de inicio.

**Compartir ese ordenador** con otros dispositivos o programas (opcional), para que no usen todos su tarjeta gráfica a la vez. Haz primero los cinco pasos de arriba.

1. En ese ordenador, descarga DunneTurnstile (gratis, <https://github.com/aacloudguy/dunneturnstile/releases/latest>) y haz doble clic en su instalador. Pregunta, en inglés, si otros dispositivos de tu red doméstica pueden turnarse allí: responde **Yes** si DunneLearn funciona en otro dispositivo. (En Windows aún no está firmado: haz clic en **Más información → Ejecutar de todas formas**.)
2. En DunneLearn, activa **Turnarse con otros programas** en **⚙ → Motores → Ollama**. Deja vacía la dirección de **Avanzado**: DunneLearn busca por sí mismo donde está Ollama.
3. Si pide un código, ve a la página de DunneTurnstile en ese ordenador. La abre su instalador; más tarde, usa su icono junto al reloj en Windows, o escribe `~/.local/bin/dunneturnstile open` en un terminal en Mac o Linux. Elige **An app** y haz clic en **Add a device**.
4. Escribe los 12 dígitos en DunneLearn y haz clic en **Conectar**. DunneLearn dice entonces que está conectado. Un código sirve una sola vez, durante 10 minutos.

La conexión va cifrada, y DunneLearn comprueba que habla con el ordenador que creó el código. Sin DunneTurnstile, Ollama funciona como siempre. Está pensado para tu red doméstica, no para internet.

---

## Ajústalo a ti

Todo esto está en **⚙ Ajustes**. Las secciones aparecen en la parte de arriba del panel.

1. **⚙ → Lectura → Tu idioma.** Elige el idioma que mejor hablas. Las traducciones, los significados de las palabras, las notas y el modo estudio se escriben entonces en ese idioma.
2. **Elige el idioma que estás aprendiendo** con los botones de idioma de la barra de herramientas (**DE · FR · ES · JA · EN**).
3. **⚙ → Lectura → Tu nivel:** para cada idioma que estás aprendiendo, elige **Principiante**, **Intermedio**, **Retomándolo (lo aprendí hace tiempo)** o **Avanzado**. Las notas se escriben para ese nivel.
4. **⚙ → Motores → Motor de anotación:** elige el motor que has conectado. Si un motor no está listo, te dice por qué y qué hacer.
5. Si quieres, en **Si llega a un límite de uso, cambiar a**, elige un segundo motor. DunneLearn lo usa cuando el primero llega a un límite.

> **«Tu idioma», «Tu nivel» e «Idioma de la interfaz» son tres cosas distintas.**
>
> - **Tu idioma** es el idioma que *hablas*. Decide qué idiomas puedes *aprender*: tu propio idioma desaparece de los botones de idioma y de la lista **Tu nivel**, y **EN** (inglés) aparece ahí si tu idioma no es el inglés. Por eso, cuando cambias **Tu idioma**, la lista **Tu nivel** también cambia. Es a propósito.
> - **Tu nivel** es lo bien que conoces cada idioma que estás aprendiendo.
> - **⚙ → Idioma de la interfaz** solo cambia los textos del propio DunneLearn: sus botones, menús y mensajes. Puede estar en inglés, alemán, francés, español o japonés, o en **El de este ordenador**. No cambia lo que aprendes, el idioma de las traducciones ni la lista de niveles.
>
> Por ejemplo: una persona que habla alemán y aprende inglés y francés elige **Tu idioma: alemán**. Los botones de idioma muestran entonces **FR · ES · JA · EN**, y **Tu nivel** muestra esos cuatro. Con **Idioma de la interfaz: El de este ordenador**, un ordenador en alemán también muestra los botones de DunneLearn en alemán.

---

## Uso diario

- **Abre una página:** escribe o pega una dirección en la barra de arriba y pulsa **Intro** (o **Return**), o haz clic en un marcador de la página de inicio. Los enlaces se abren dentro de DunneLearn, y **‹ ›** funcionan como los botones de atrás y adelante de un navegador.
- **Pega un texto:** en la página de inicio, **Pegar un texto** acepta un correo, un artículo o el texto de un cómic, en el idioma que estás aprendiendo o en tu propio idioma.
- **Las páginas en el idioma que estás aprendiendo** se traducen a tu idioma. **Las páginas en tu propio idioma** se traducen al idioma que estás aprendiendo.
- **Señala una palabra** (o tócala, en una pantalla táctil) para ver su ficha: forma de diccionario, género o cortesía, gramática y significado. **Haz clic** en una palabra para dejar la ficha abierta.
- **Colores del subrayado**
  - **Alemán, francés y español** muestran el género: **azul** masculino, **rojo** femenino, **verde** neutro (solo en alemán), **morado** plural.
  - **Japonés** muestra la cortesía. Las palabras informales no llevan línea. **Azul** es cortés, **morado** (línea doble) es honorífico, **ámbar** es humilde.
  - **Inglés** no tiene colores: los sustantivos ingleses no tienen género.
- **Japonés:** sobre los kanji aparecen pequeñas lecturas (furigana). Actívalas o desactívalas en el menú **Vista**.
- **Notas al margen:** unos puntos de colores numerados unen cada palabra con la nota del mismo color. El menú **Vista** decide cuántas notas ves y si la traducción va al lado del texto o se pliega en una línea debajo.
- **Escucha:** señala una frase y haz clic en **🔊** para oírla en voz alta.
- **Vocabulario:** el botón de vocabulario muestra todas las palabras que has consultado, una lista por idioma. Las que has visto muchas veces se ven más claras, para que las nuevas destaquen.
- **Imágenes** (manga, cómics, carteles, menús, fotos): en la página de inicio, suelta una imagen, pégala (**⌘V** en un Mac, **Ctrl+V** en los demás) o haz clic para elegir una. Cada bocadillo o trozo de texto se convierte en una fila con su traducción y sus notas. (Con Ollama necesitas un modelo que pueda leer imágenes.)
- **¿Un artículo de pago o un sitio que bloquea DunneLearn?** Copia el texto en tu navegador normal y pégalo en la página de inicio. (Reddit dejó de permitir que apps como DunneLearn lo lean en noviembre de 2026; sus enlaces se abren en tu navegador.)
- **Aspecto y tamaño del texto:** el botón **Aspecto y tamaño del texto** de la barra de herramientas (**Aa** en un teléfono), o **⚙ → Apariencia**, tiene los colores (Día, Noche, Sepia, Papel), el contraste y el tamaño del texto.
- **Coste:** todo se guarda, así que volver a leer la misma página es gratis. **⚙ → Motores** muestra lo que han costado Claude y Gemini este mes.

---

## Modo estudio (opcional)

El modo estudio te ayuda a recordar lo que lees. Está apagado hasta que lo activas en **⚙ → Modo estudio → Activar el modo estudio**.

- **Guarda palabras:** en la ficha de una palabra, **Aprender** crea una tarjeta en la que escribirás la palabra en su frase; **Decirla** te muestra la traducción y tú escribes la palabra. Una ☆ en una nota al margen guarda la idea de la nota. Al final de una página, **Palabras que has consultado aquí** te deja marcar varias a la vez.
- **Cierra el libro:** al final de una página, **Cerrar el libro** oculta el texto. Escribe lo que recuerdas, en cualquiera de los dos idiomas; bastan unas pocas palabras. DunneLearn lo compara con la página, te dice qué recordaste, qué se te escapó y en qué te equivocaste, y **Guardar** convierte las ideas clave en tarjetas. Lo que escribes se envía a tu motor para compararlo; DunneLearn solo guarda la puntuación.
- **Repasa:** el botón **Repasar** muestra las tarjetas pendientes. DunneLearn las espacia para que cada una vuelva justo antes de que la olvides. La duración de la sesión, las tarjetas nuevas al día y cuánto quieres recordar se ajustan en **⚙ → Modo estudio**.

---

## Tu biblioteca

DunneLearn guarda todo lo que has leído, tu vocabulario, tus tarjetas de estudio, tus imágenes y lo que has gastado en una carpeta de tu dispositivo:

| Sistema | Carpeta |
|---|---|
| Mac | `~/Library/Application Support/com.dunnecorp.dunnelearn` (en el Finder: **Ir → Ir a la carpeta…** y pégala) |
| Windows | `%APPDATA%\com.dunnecorp.dunnelearn` (pégala en la barra de direcciones del Explorador de archivos) |
| Linux | `~/.local/share/com.dunnecorp.dunnelearn` |
| iPad, iPhone | dentro de la app (se incluye en la copia de seguridad del dispositivo) |

- **Haz una copia de seguridad** con tu copia habitual (Time Machine, Historial de archivos…). Si copias la carpeta a mano, cierra DunneLearn antes.
- **Un ordenador nuevo:** instala DunneLearn en él, ciérralo y copia la carpeta en el mismo sitio antes de empezar a leer.
- **La carpeta de datos de un DunneLearn anterior:** mientras la biblioteca siga vacía, **⚙ → Historial de lectura → Copiar desde una carpeta de DunneLearn…** copia su historial, su vocabulario y sus imágenes. La carpeta antigua solo se lee, nunca se modifica.

## Cambiar más ajustes

Casi todo está en ⚙. Algunos ajustes están en un pequeño archivo de texto, **`settings.toml`**, dentro de la carpeta de la biblioteca de arriba. Si no existe, créalo con un editor de texto sencillo (TextEdit en modo de texto sin formato, el Bloc de notas…), y reinicia DunneLearn después de cambiarlo. Por ejemplo:

```toml
[annotation]
monthly_cap_usd = 10.00          # lo máximo que DunneLearn puede gastar en Claude y Gemini en un mes

[claude]
model = "claude-sonnet-5-6"      # notas más completas, a un precio más alto
```

También puedes poner ahí tus propios marcadores de la página de inicio (`[[bookmarks]]`, como en el `config.toml` de DunneLearn); sustituyen a la lista que viene incluida. Si no lo tienes claro, pregunta a quien te ayuda.

---

## Cuando algo sale mal

| Lo que ves | Lo que puedes hacer |
|---|---|
| Windows dice *«Windows protegió su PC»* | Haz clic en **Más información** y después en **Ejecutar de todas formas** (mira *En Windows*). |
| ⚙ dice **«No hay ninguna clave de API de Claude guardada.»** o **«No hay ninguna clave de API de Gemini guardada.»** | Guarda una clave en **⚙ → Motores → Claves de API** (mira *Conecta un motor*). |
| *«Anthropic rechazó la clave de API»* o *«Google rechazó la clave de API de Gemini»* | Crea una clave nueva, pégala en **⚙ → Motores → Claves de API** y haz clic en **Guardar**. |
| *«Se agotaron los créditos de la API de Anthropic»* o *«La facturación de Gemini necesita atención»* | Añade créditos en <https://platform.claude.com> (**Billing**) o revisa la facturación en Google AI Studio. |
| *«… ha llegado a un límite de uso»* | Espera un poco, o haz clic en el botón para usar otro motor por ahora. Para que esto pase solo, elige un segundo motor en **⚙ → Motores**. |
| Un mensaje sobre el **límite de gasto mensual** | Has llegado a tu límite de gasto. Las páginas que ya has leído siguen funcionando, y Ollama también. Espera al mes que viene o sube `monthly_cap_usd` (mira *Cambiar más ajustes*). |
| *«No se puede conectar con Ollama en …»* u *«Ollama no está en marcha»* | Abre la app Ollama en ese ordenador. Si es otro ordenador, comprueba su dirección y que acepta conexiones de tu red. |
| *«DunneLearn se turna en …, pero busca Ollama en …»*, o el recuadro «Dos pasos antes de empezar» no desaparece de la página de inicio | DunneLearn aún no sabe dónde está Ollama o qué modelo usar. En **⚙ → Motores → Ollama**, escribe la dirección de ese ordenador en **Dirección** (no en la de **Avanzado**), haz clic en **Buscar modelos** y elige uno en **Modelo**. |
| *«El modelo … no está instalado»* | Ejecuta el comando `ollama pull …` que te muestra, o elige otro modelo en **⚙ → Motores → Ollama**. |
| *«Ollama tardó más de … s»* | Puede que ese ordenador sea demasiado lento para ese modelo. Prueba uno más pequeño, o usa Claude o Gemini. |
| *«Demasiado largo para el contexto de este modelo»* | El párrafo no cabía en el espacio de trabajo del modelo. Prueba otro modelo, o pide a quien te ayuda que suba `num_ctx` para Ollama. |
| *«no puede leer imágenes»* | El modelo de Ollama no tiene visión. Para las imágenes, usa un modelo que pueda leerlas, o Claude o Gemini. |
| *«esperando turno en …»* | Otro programa está usando ese ordenador. DunneLearn empieza solo cuando le toca. Si no quieres esperar, desactiva **Turnarse con otros programas** en **⚙ → Motores → Ollama**. |
| *«DunneTurnstile en … pide un código»* | En ese ordenador, abre la página de DunneTurnstile y haz clic en **Add a device**. En DunneLearn, haz clic en **Introducir el código** y escribe los 12 dígitos. |
| *«… muestra un certificado distinto del anterior»* | Si DunneTurnstile se ha configurado de nuevo en ese ordenador, pide allí un código nuevo con **Add a device**. Si nadie lo ha hecho, puede que otra cosa de tu red esté respondiendo en su lugar: desactiva **Turnarse con otros programas** solo si estás seguro de que ese ordenador está libre. |
| *«El DunneTurnstile en … es demasiado antiguo»* | Instala su versión actual en ese ordenador y pide allí un código nuevo. |
| *«DunneLearn se detuvo en …»* | Alguien necesitaba ese ordenador para otra cosa. No se pierde nada: haz clic en **Continuar** cuando vuelva a estar libre. |
| **🔊 no dice nada**, o usa una voz equivocada | Instala una voz para ese idioma. **Mac:** Ajustes del Sistema → Accesibilidad → Contenido leído → Voz del sistema → Gestionar voces. **Windows:** Configuración → Hora e idioma → Voz → Agregar voces. **iPad, iPhone:** Ajustes → Accesibilidad → Contenido leído → Voces. **Linux:** instala speech-dispatcher y una voz (por ejemplo espeak-ng). Después reinicia DunneLearn. |
| Un párrafo muestra un error y **reintentar** | Lee el mensaje que aparece al lado y búscalo en esta tabla. Después haz clic en **reintentar**. |
| Toda la página dice **«Algo salió mal.»** | La web está bloqueando DunneLearn o tiene un muro de pago. Copia el texto en tu navegador normal y pégalo en la página de inicio. |
| En Linux, un recuadro te pide **desbloquear el llavero** | Ahí es donde DunneLearn guarda las claves de API. Desbloquéalo con tu contraseña de inicio de sesión. |

Si te quedas atascado, pregunta a la persona que te ayuda y enséñale [AGENTS.md](../../AGENTS.md). **Antes de compartir una captura de pantalla o un texto copiado, comprueba que no contiene ninguna clave de API.** Cuando informes de un problema, di qué versión usas: aparece abajo del todo en ⚙.

---

## Actualizar a una versión nueva

Descarga la versión nueva desde <https://dunnecorp.com/download> e instálala encima de la antigua, igual que la primera vez. Tu biblioteca se queda donde está. En un iPad o un iPhone, TestFlight te ofrece la actualización.

## Desinstalar DunneLearn

1. **Mac:** arrastra DunneLearn de Aplicaciones a la Papelera. **Windows:** Configuración → Aplicaciones → DunneLearn → Desinstalar. **Linux:** desinstala el paquete o borra la AppImage. **iPad, iPhone:** mantén pulsado el icono → Eliminar app.
2. Si también quieres borrar tu biblioteca, borra su carpeta (mira *Tu biblioteca*).
3. Borra tus claves de API en <https://platform.claude.com> y en <https://aistudio.google.com>. Para quitarlas también del ordenador, usa **⚙ → Motores → Claves de API → Quitar** antes de desinstalar.
