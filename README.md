# kindle-mine

Subraya en Kindle, repasa en Anki. `kindle-mine` baja tus subrayados y los deja en una cola que un LLM convierte en tarjetas. Funciona desde la terminal, sin Obsidian.

Es un fork headless de [Kindle Bridge](https://github.com/x5gtrn/kindle-bridge), de Daisuke Masuda.

> **Estado:** probado con un navegador real contra una copia simulada de la página de Amazon, y con rclone real contra una carpeta y un servidor WebDAV. Google Drive y MEGA aún no se han probado. Falta validarlo con una cuenta real.

## Cómo subrayar

Subraya la oración completa. El color indica qué necesitas:

| Color | Resultado |
| --- | --- |
| Amarillo | Tarjeta de vocabulario |
| Azul | Tarjeta de gramática |
| Naranja | No entendí la oración |
| Rosa | Solo me gustó; sin tarjeta |

Si quieres, agrega una nota con la palabra o la duda exacta. La nota manda sobre el color.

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

```sh
kindle-mine login          # abre el navegador; inicias sesión tú
kindle-mine books          # libros con subrayados
kindle-mine follow <id>    # elige una novela
kindle-mine sync           # trae lo nuevo
kindle-mine pending        # lo que espera tarjeta
```

Luego, en Claude Code y con el [MCP de Anki](https://github.com/ankimcp/anki-mcp-server) registrado como `anki`: «crea mis tarjetas de Kindle pendientes».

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
