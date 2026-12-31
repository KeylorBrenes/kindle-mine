# Tipo de nota `KindleMine 2`

Crea el mazo con `create_deck` y el tipo con `create_model`:

```json
{
  "model_name": "KindleMine 2",
  "is_cloze": true,
  "in_order_fields": [
    "Text",
    "Text2",
    "Text3",
    "Meaning",
    "Explanation",
    "Sentence",
    "Source",
    "HighlightId"
  ],
  "card_templates": [
    {
      "Name": "Recordar",
      "Front": "<div class=\"v\">{{cloze:Text}}</div>{{#Text2}}<div class=\"v\">{{cloze:Text2}}</div>{{/Text2}}{{#Text3}}<div class=\"v\">{{cloze:Text3}}</div>{{/Text3}}<div class=\"p\">Dilo en voz alta antes de voltear</div><span id=\"km-id\" hidden>{{HighlightId}}{{Meaning}}</span><script>(function(){var v=document.querySelectorAll(\".v\");if(v.length<2)return;var d=new Date(),day=Math.floor((d.getTime()-d.getTimezoneOffset()*6e4-144e5)/864e5),t=(document.getElementById(\"km-id\")||{}).textContent||\"\",h=day;for(var i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);var n=((h^(h>>>15))>>>0)%v.length;for(var j=0;j<v.length;j++)v[j].style.display=j===n?\"block\":\"none\";var o=document.querySelector(\".n\");if(o)o.style.display=n?\"block\":\"none\"})()</script>",
      "Back": "<div class=\"v\">{{cloze:Text}}</div>{{#Text2}}<div class=\"v\">{{cloze:Text2}}<div class=\"o\">Ejemplo de Claude</div></div>{{/Text2}}{{#Text3}}<div class=\"v\">{{cloze:Text3}}<div class=\"o\">Ejemplo de Claude</div></div>{{/Text3}}<hr id=answer><div class=\"m\">{{Meaning}}</div><div class=\"n\">{{cloze:Text}}</div><div class=\"e\">{{Explanation}}</div>{{#Sentence}}{{tts en_US:Sentence}}{{/Sentence}}<div class=\"o\">{{Source}}</div><span id=\"km-id\" hidden>{{HighlightId}}{{Meaning}}</span><script>(function(){var v=document.querySelectorAll(\".v\");if(v.length<2)return;var d=new Date(),day=Math.floor((d.getTime()-d.getTimezoneOffset()*6e4-144e5)/864e5),t=(document.getElementById(\"km-id\")||{}).textContent||\"\",h=day;for(var i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);var n=((h^(h>>>15))>>>0)%v.length;for(var j=0;j<v.length;j++)v[j].style.display=j===n?\"block\":\"none\";var o=document.querySelector(\".n\");if(o)o.style.display=n?\"block\":\"none\"})()</script>"
    }
  ],
  "css": ".card{font-family:system-ui,sans-serif;font-size:20px;line-height:1.5;text-align:left;max-width:34em;margin:auto;padding:1em}.cloze{font-weight:700}.m{font-weight:600}.e{margin:.5em 0}.o{margin-top:1em;font-size:14px;opacity:.65}.v~.v,.n{display:none}.p{margin-top:1em;font-size:14px;opacity:.65}.n{margin:.5em 0;padding-left:.7em;border-left:3px solid #8886}.e i{font-size:16px;opacity:.8}"
}
```

| Campo | Contenido |
| --- | --- |
| `Text` | Oración de la novela con el hueco: `{{c1::respuesta::pista}}` |
| `Text2`, `Text3` | Dos ejemplos tuyos con la misma palabra o estructura. Usa también `c1`: otro número crearía otra tarjeta |
| `Meaning` | Forma base y significado en este contexto |
| `Explanation` | Una línea y, debajo, la traducción de `Text` en `<i>` |
| `Sentence` | La oración de `Text`, sin hueco, para que Anki la lea; vacío si la tarjeta lleva audio generado |
| `Source` | Título del libro; si el ejemplo es tuyo, dilo |
| `HighlightId` | `id` completo del subrayado; evita duplicados |

Etiquetas: `kindle` y `vocabulary` o `grammar`, según lo que pregunte la tarjeta.

Cada día se muestra una de las tres oraciones, la misma por ambos lados. El reverso siempre incluye la de la novela, que es la única con audio. Las tarjetas del tipo anterior, `KindleMine`, siguen funcionando: no las conviertas ni las borres.

## Audio

Antes de crear las notas, genera el audio con Kokoro. `<clave>` son los primeros 16 caracteres del `id` del subrayado.

1. Con la herramienta de escritura, guarda la oración sin hueco en `~/.local/share/kindle-mine-tts/text/<clave>.txt`.
2. Ejecuta `kindle-mine-say <clave>`. Imprime `[sound:kindlemine-<clave>.mp3]` y deja el archivo en los medios de Anki.
3. Añade `<br>` y esa marca al final de `Explanation`, y deja `Sentence` vacío. Dos tarjetas de la misma oración comparten el audio.

Si el comando no existe o falla, llena `Sentence` y se usa la voz del dispositivo. AnkiDroid la trae; Anki en Linux puede necesitar un complemento, y sin él la tarjeta funciona igual, sin audio.
