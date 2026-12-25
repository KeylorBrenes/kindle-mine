# kindle-mine

Subraya en Kindle, repasa en Anki. `kindle-mine` baja tus subrayados y los deja en una cola que un LLM convierte en tarjetas. Funciona desde la terminal, sin Obsidian.

Es un fork headless de [Kindle Bridge](https://github.com/x5gtrn/kindle-bridge), de Daisuke Masuda.

> **Estado:** probado con un navegador real contra una copia simulada de la página de Amazon, y con rclone real contra una carpeta y un servidor WebDAV. Google Drive y MEGA aún no se han probado. Falta validarlo con una cuenta real.

## Cómo funciona

```text
Subrayas en Kindle  →  kindle-mine baja lo nuevo  →  un LLM crea la tarjeta  →  repasas en Anki
  (celular o PC)            (tu computadora)            (Claude Code)           (celular o PC)
```

1. **Lees y subrayas** en la app de Kindle, en cualquier dispositivo. Amazon sincroniza los subrayados.
2. **`kindle-mine sync`** trae los subrayados nuevos de las novelas que sigues y los pone en una cola.
3. **El LLM convierte la cola en tarjetas**, hasta 5 al día para que no se acumulen los repasos.
4. **Repasas** en Anki. Cada tarjeta muestra la oración de tu novela con un hueco que debes completar.

## Cómo subrayar

**Subraya la oración completa, no solo la palabra.** Así la tarjeta conserva la escena que leíste, y recordar el contexto ayuda a fijar la palabra.

### Los colores

Al subrayar, Kindle te deja elegir un color. Ese color decide qué pasa con la oración:

| Color | Úsalo cuando… | Qué obtienes | Etiqueta en Anki |
| --- | --- | --- | --- |
| 🟡 Amarillo | No conoces una palabra o expresión | Tarjeta de vocabulario | `vocabulary` |
| 🔵 Azul | Entiendes las palabras, pero no la estructura | Tarjeta de gramática | `grammar` |
| 🟠 Naranja | No entiendes la oración | Tarjeta de lo que más la bloquea, con la traducción completa | `sentence` |
| 🩷 Rosa | Solo te gustó la frase | Nada: no entra en la cola | — |

Si dudas, usa amarillo. Todas las tarjetas llevan además la etiqueta `kindle`, así que en Anki puedes repasar solo gramática buscando `tag:kindle tag:grammar`.

¿Te equivocaste de color? Cámbialo en Kindle: se corrige en el siguiente `sync`, siempre que la tarjeta aún no exista.

### Las notas

Son opcionales. Sirven para señalar algo exacto, y mandan sobre lo que el LLM habría elegido:

| Nota | Resultado |
| --- | --- |
| *(sin nota)* | El LLM elige la palabra o estructura menos común |
| `grudge` | La tarjeta pregunta por esa palabra |
| `¿por qué had been?` | La explicación responde esa duda |

No hace falta que escribas la traducción. Un subrayado rosa **con** nota sí genera tarjeta.

### Ejemplo

Subrayas en amarillo, con la nota `grudge`:

> She still held a grudge against him.

La tarjeta te muestra:

> She still **[guardaba rencor]** against him.

Intentas decirlo en voz alta y la volteas:

> She still **held a grudge** against him.
>
> **hold a grudge (against someone): guardar rencor**
>
> Habla de un enojo viejo que no se suelta, no de uno del momento.

## Instalación

Requiere Node 22 o superior, pnpm y Chromium, Chrome, Edge o Brave.

```sh
git clone https://github.com/KeylorBrenes/kindle-mine.git
cd kindle-mine
pnpm install && pnpm build
mkdir -p ~/.local/bin ~/.claude/skills
ln -s "$PWD/dist/kindle-mine.cjs" ~/.local/bin/kindle-mine
ln -s "$PWD/skills/kindle-mine" ~/.claude/skills/kindle-mine
```

## Uso

La primera vez, inicia sesión y elige una novela:

```sh
kindle-mine login          # abre el navegador; inicias sesión tú
kindle-mine books          # libros con subrayados y su id
kindle-mine follow <id>    # elige una novela
```

Al seguir una novela solo cuentan los subrayados que hagas desde ese momento. Para incluir también los anteriores, agrega `--include-old`.

Después, cada vez que quieras tarjetas nuevas:

```sh
kindle-mine sync           # trae lo nuevo
kindle-mine pending        # lo que espera tarjeta
```

Luego, en Claude Code y con el [MCP de Anki](https://github.com/ankimcp/anki-mcp-server) registrado como `anki`: «crea mis tarjetas de Kindle pendientes».

Otros comandos útiles:

```sh
kindle-mine skip <id>      # descarta un subrayado
kindle-mine status         # resumen de la cola
kindle-mine unfollow <id>  # deja de seguir una novela
```

Todos los comandos aceptan `--json`. `kindle-mine --help` los lista completos.

### Automatizarlo

Cuando las tarjetas te convenzan:

```sh
ln -s "$PWD/contrib/kindle-mine-run" ~/.local/bin/kindle-mine-run
mkdir -p ~/.config/systemd/user
cp contrib/systemd/kindle-mine.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now kindle-mine.timer
```

Se ejecuta cada cuatro horas entre las 8:00 y las 20:00 y recupera la ejecución perdida si la PC estaba apagada. Solo llama a Claude si hay pendientes y Anki está abierto.

## Varias computadoras

Para leer en varios dispositivos no hace falta nada: Amazon sincroniza los subrayados y AnkiWeb las tarjetas. Esto es solo para crear tarjetas desde más de una computadora.

Instala [rclone](https://rclone.org/install/) y configura tu almacenamiento con `rclone config`. Luego, en cada computadora:

```sh
kindle-mine share drive:kindle-mine      # Google Drive
kindle-mine share mega:kindle-mine       # MEGA
kindle-mine share servidor:kindle-mine   # SFTP, WebDAV, Nextcloud...
kindle-mine share /ruta/a/una/carpeta    # carpeta que ya sincroniza otro programa
```

`drive`, `mega` y `servidor` son los nombres que elegiste en `rclone config`. Desde ahí es automático: se comparten las novelas que sigues, lo ya convertido, lo descartado y el tope diario. Sin conexión sigue funcionando y se pone al día después. `kindle-mine share off` lo desactiva.

Cada computadora escribe solo su propio archivo, así que no hay conflictos. Esos archivos no llevan el texto de los libros ni la sesión de Amazon: cada computadora necesita su propio `kindle-mine login`.

**Google Drive** requiere una credencial propia, porque rclone está retirando la compartida. Sigue [su guía](https://rclone.org/drive/#making-your-own-client-id) y ten en cuenta:

- Publica la app; si queda en «Testing», el acceso vence cada semana.
- Elige el permiso `drive.file`: rclone solo verá los archivos que él mismo cree.
- Usa la misma credencial en todas las computadoras, o no verán los archivos de las demás.

## Configuración

`~/.local/share/kindle-mine/config.json`: `dailyCap` (5 tarjetas al día) y `region` (`global` es amazon.com).

| Variable | Uso |
| --- | --- |
| `KINDLE_MINE_BROWSER` | Ruta absoluta de otro navegador basado en Chromium |
| `KINDLE_MINE_HOME` | Otra carpeta de datos |
| `KINDLE_MINE_DEBUG` | Registros detallados en stderr |

## Límites

- Si sigues una novela sin `--include-old`, sus subrayados anteriores quedan descartados de forma permanente.
- Solo lee tus subrayados y notas, no el texto de los libros.
- Las editoriales limitan cuánto se puede exportar. Pasado ese límite, Amazon oculta el texto y `sync` avisa.
- Amazon no ofrece una API para esto: se lee la página del cuaderno, y puede cambiar.

## Privacidad

Tu contraseña se escribe solo en la página de Amazon. La sesión queda en `~/.local/share/kindle-mine/browser-profile`, con permisos solo para tu usuario. **Trata esa carpeta como una contraseña:** quien la copie puede entrar a tu cuenta. `kindle-mine logout` borra la sesión.

El texto de los subrayados que conviertes en tarjetas sí se envía al LLM que uses.

## Desarrollo

```sh
pnpm test        # unitarias
pnpm test:e2e    # CLI compilado con un navegador y rclone reales
pnpm lint
```

El diseño está en [docs/superpowers/specs](docs/superpowers/specs). MIT; consulta [LICENSE](LICENSE).
