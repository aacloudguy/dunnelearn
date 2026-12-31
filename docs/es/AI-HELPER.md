# Cómo pedir ayuda a un asistente de IA

**Idiomas:** [English](../en/AI-HELPER.md) · [Deutsch](../de/AI-HELPER.md) · [Français](../fr/AI-HELPER.md) · **Español** · [日本語](../ja/AI-HELPER.md)

Un asistente de IA, como ChatGPT, Claude, Gemini o Copilot, puede guiarte paso a paso para instalar y configurar DunneLearn. En esta página te explicamos cómo hacerlo de forma segura y te damos un mensaje para copiar y pegar.

DunneLearn tiene un archivo llamado **`AGENTS.md`**, escrito para asistentes de IA: les explica cómo se instala y se configura DunneLearn, y qué reglas de seguridad deben seguir. **Asegúrate de que tu asistente lo lee.** Lo encontrarás en la página de DunneLearn en GitHub (enlazada desde <https://dunnecorp.com/download>): abre `AGENTS.md` allí y usa **Download raw file** (descargar el archivo sin formato, el botón ⤓), o copia su texto.

---

## Elige cómo quieres que te ayuden

### Opción 1: Un asistente de chat en tu navegador (lo más fácil)

Por ejemplo **ChatGPT** (chatgpt.com), **Claude** (claude.ai), **Gemini** (gemini.google.com) o **Microsoft Copilot** (copilot.microsoft.com).

1. Empieza un chat nuevo.
2. **Adjunta `AGENTS.md`**: arrastra el archivo descargado a la ventana del chat, o usa el botón 📎 / **+**. Si no puedes adjuntar archivos, pega su texto en el chat.
3. Copia **el mensaje de abajo**, rellena las partes entre [corchetes] y envíalo.
4. Ve paso a paso. Cuando el asistente te pregunte qué ves, descríbelo, o copia el mensaje de DunneLearn y pégalo en el chat.

Un asistente de chat **no puede ver tu pantalla ni tocar tu ordenador**. Cada paso lo haces tú, así que tú tienes el control.

### Opción 2: Un asistente que trabaja en tu ordenador (si te manejas un poco mejor)

Por ejemplo **Claude Code**, **OpenAI Codex**, **Gemini CLI**, **Cursor** o **GitHub Copilot** en VS Code. Pueden ejecutar comandos por ti, algo que casi nunca necesitas para DunneLearn: instalarlo es una descarga normal. Son más útiles para Ollama, o si algo sale mal.

Te preguntarán antes de ejecutar cada comando. **Lee qué hace cada comando antes de aprobarlo.** Si no coincide con la guía o con las reglas de abajo, di que no.

**No actives ningún modo de "aprobación automática", "YOLO", "full auto" ni "saltar permisos".** El asistente tiene que preguntarte antes de cada comando.

### Opción 3: Una persona

Un amigo o un familiar puede ayudarte con [GUIDE.md](GUIDE.md) y `AGENTS.md`. Las reglas de seguridad también valen para esa persona.

---

## El mensaje para copiar

Copia todo lo que hay en el recuadro, cambia las partes entre [corchetes] y envíaselo a tu asistente junto con `AGENTS.md`.

```text
¡Hola! Por favor, ayúdame a instalar y configurar DunneLearn, una app de
lectura para personas que aprenden idiomas. No tengo conocimientos técnicos.

Primero, lee el archivo adjunto AGENTS.md y sigue sus instrucciones y sus
reglas de seguridad.

Cómo me gustaría que me ayudaras:
- Respóndeme en español, con palabras sencillas de todos los días, y
  explícame cualquier término técnico.
- Dame UN solo paso cada vez. Espera a que te diga que ha funcionado (o a
  que te cuente lo que veo) antes de darme el siguiente paso.
- Antes de cada comando, dime en una frase qué hace.
- Si algo sale mal, ayúdame a entenderlo con calma. No te adelantes.

Reglas de seguridad que debes seguir:
- Nunca me pidas mi clave de API, mis contraseñas ni nada de la biblioteca
  de DunneLearn, y nunca los pongas en un archivo ni en un comando. La
  clave de API la pegaré yo en los Ajustes de DunneLearn (Motores, Claves
  de API).
- Para DunneLearn, mándame solo a dunnecorp.com/download o a la página de
  DunneLearn en GitHub, para Ollama, a ollama.com, y para
  DunneTurnstile, a github.com/aacloudguy/dunneturnstile. Nada de otras
  descargas ni scripts.
- No me des ningún comando que use "sudo" (salvo para instalar el propio
  archivo .deb de DunneLearn en Linux, como dice la guía).
- No hagas que se pueda acceder a DunneLearn desde otros ordenadores, y no
  me digas que desactive Gatekeeper, SmartScreen ni mi antivirus.
- No subas, publiques ni compartas ninguno de mis archivos de DunneLearn.
- Si alguna vez ves una clave de API en lo que pego (las de Anthropic
  empiezan por "sk-ant-"), para y dime que borre esa clave y cree una nueva.
- Si no puedes leer AGENTS.md, avísame antes de darme ningún comando.

Sobre mí:
- Mi ordenador: [Mac / Windows / Linux / iPad / iPhone, y el modelo si lo
  sabes, o "no lo sé"]
- El idioma que mejor hablo: [por ejemplo español, alemán, italiano…]
- El idioma que quiero aprender: [alemán / francés / español / japonés /
  inglés]
- El motor que me gustaría usar: [Claude / Gemini / Ollama en mi propio
  ordenador / no lo tengo claro, ayúdame a elegir]
```

---

## Señales de alarma: detente si quien te ayuda…

- **te pide tu clave de API o una contraseña.** Nunca las necesita. Tu clave solo la pegas en **⚙ → Motores → Claves de API** de DunneLearn.
- **te da un comando que empieza por `sudo`**, o te pide que escribas tu contraseña en una terminal (instalar el propio `.deb` de DunneLearn en Linux es la única excepción).
- **quiere "abrir un puerto", "compartir en tu red", configurar un túnel o "hacerlo público".**
- **quiere subir, hacer "push" o publicar** tus archivos, o enviar la biblioteca de DunneLearn a cualquier sitio.
- **quiere desactivar la seguridad de tu ordenador**: Gatekeeper, SmartScreen, tu antivirus o tu cortafuegos.
- **te manda a descargar DunneLearn desde cualquier sitio que no sea dunnecorp.com o su página de GitHub.**
- **te da comandos que no vienen de la guía ni de `AGENTS.md`**, y no sabe explicar por qué hacen falta.

Si pasa cualquiera de estas cosas, di que no y pide ayuda a alguien de confianza.

**Antes de pegar texto o una captura de pantalla en un chat, comprueba que no contiene ninguna clave de API** (un código largo; las de Anthropic empiezan por `sk-ant-`). Si alguna vez pegas una clave en algún sitio, bórrala (en <https://platform.claude.com> o en <https://aistudio.google.com>) y crea una nueva.
