# Tipo de nota `KindleMine`

Crea el mazo con `createDeck` y el tipo con `createModel`:

```json
{
  "modelName": "KindleMine",
  "isCloze": true,
  "inOrderFields": ["Text", "Meaning", "Explanation", "Sentence", "Source", "HighlightId"],
  "cardTemplates": [
    {
      "Name": "Recordar",
      "Front": "<div class=\"s\">{{cloze:Text}}</div>",
      "Back": "<div class=\"s\">{{cloze:Text}}</div><hr id=answer><div class=\"m\">{{Meaning}}</div><div class=\"e\">{{Explanation}}</div>{{tts en_US:Sentence}}<div class=\"o\">{{Source}}</div>"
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
| `Sentence` | La misma oración, sin hueco; Anki la lee en voz alta |
| `Source` | Título del libro; si el ejemplo es tuyo, dilo |
| `HighlightId` | `id` completo del subrayado; evita duplicados |

Etiquetas: `kindle` y `vocabulary` o `grammar`, según lo que pregunte la tarjeta.

El audio usa la voz del dispositivo. AnkiDroid la trae; Anki en Linux puede necesitar un complemento de voz, y si no lo tiene la tarjeta funciona igual, sin audio.
