# Tipo de nota `KindleMine`

Crea el mazo con `create_deck` y el tipo con `create_model`:

```json
{
  "model_name": "KindleMine",
  "is_cloze": true,
  "in_order_fields": ["Text", "Meaning", "Explanation", "Sentence", "Source", "HighlightId"],
  "card_templates": [
    {
      "Name": "Recordar",
      "Front": "<div class=\"s\">{{cloze:Text}}</div>",
      "Back": "<div class=\"s\">{{cloze:Text}}</div><hr id=answer><div class=\"m\">{{Meaning}}</div><div class=\"e\">{{Explanation}}</div>{{#Sentence}}{{tts en_US:Sentence}}{{/Sentence}}<div class=\"o\">{{Source}}</div>"
    }
  ],
  "css": ".card{font-family:system-ui,sans-serif;font-size:20px;line-height:1.5;text-align:left;max-width:34em;margin:auto;padding:1em}.cloze{font-weight:700}.m{font-weight:600}.e{margin:.5em 0}.o{margin-top:1em;font-size:14px;opacity:.65}"
}
```

| Campo | Contenido |
| --- | --- |
| `Text` | Oración con el hueco: `{{c1::respuesta::pista}}` |
| `Meaning` | Forma base y significado en este contexto |
| `Explanation` | Dos líneas como máximo y, debajo, la traducción completa en `<i>` |
| `Sentence` | La misma oración, sin hueco, para que Anki la lea; vacío si la tarjeta lleva audio generado |
| `Source` | Título del libro; si el ejemplo es tuyo, dilo |
| `HighlightId` | `id` completo del subrayado; evita duplicados |

Etiquetas: `kindle` y `vocabulary` o `grammar`, según lo que pregunte la tarjeta.

## Audio

Antes de crear las notas, genera el audio con Kokoro. `<clave>` son los primeros 16 caracteres del `id` del subrayado.

1. Con la herramienta de escritura, guarda la oración sin hueco en `~/.local/share/kindle-mine-tts/text/<clave>.txt`.
2. Ejecuta `kindle-mine-say <clave>`. Imprime `[sound:kindlemine-<clave>.mp3]` y deja el archivo en los medios de Anki.
3. Añade `<br>` y esa marca al final de `Explanation`, y deja `Sentence` vacío. Dos tarjetas de la misma oración comparten el audio.

Si el comando no existe o falla, llena `Sentence` y se usa la voz del dispositivo. AnkiDroid la trae; Anki en Linux puede necesitar un complemento, y sin él la tarjeta funciona igual, sin audio.
