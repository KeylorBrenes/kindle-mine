# kindle-mine: plan de implementación

**Meta:** CLI headless que lleva subrayados de Kindle a una cola JSON que un LLM convierte en tarjetas de Anki.

**Arquitectura:** se conserva la capa `src/amazon` del fork y se reemplaza Obsidian por un almacén JSON y un CLI. La lógica de cola es pura y se prueba sin navegador.

**Stack:** TypeScript, Node 22+, pnpm, esbuild, vitest, linkedom.

**Diseño:** `docs/superpowers/specs/2026-12-24-kindle-mine-design.md`

## Restricciones

- Región por defecto `global` (amazon.com). Tope diario de 5 tarjetas.
- El perfil del navegador va con permisos `700` y fuera del repositorio.
- stdout solo lleva el resultado; los registros van a stderr.

## Casos que hay que cuidar

- Subrayados ocultos por el límite de la editorial: se informan, no se pierden en silencio.
- Libro con subrayados que devuelve cero: error, sin tocar la cola.
- Token de página repetido: error, no un bucle infinito.
- Subrayado nocturno en UTC-6: margen de 2 días.
- Dos ejecuciones a la vez: un candado deja pasar solo una.

## Tareas

- [x] 1. Quitar Obsidian; pnpm, build y lint propios; las pruebas heredadas siguen pasando.
- [x] 2. Parser y cliente: color, paginación, subrayados ocultos y margen de fecha.
- [x] 3. Cola: `state.json`, `config.json`, clasificación por color, tope diario y candado.
- [x] 4. CLI: `login`, `logout`, `books`, `follow`, `unfollow`, `sync`, `pending`, `done`, `skip`, `status`.
- [x] 5. Prueba de punta a punta con un navegador real contra un Amazon simulado.
- [x] 6. Skill, ejecutor y timer de systemd (sin activar), README y CI.
- [x] 7. Compartir la cola entre computadoras con rclone.
- [ ] 8. Validar con una cuenta real. Requiere a la persona dueña de la cuenta.
