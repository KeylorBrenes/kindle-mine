# Seguridad

Si encuentras una vulnerabilidad, usa **Security → Report a vulnerability** en GitHub. No abras un issue público con detalles, cookies ni datos personales.

Lo más importante aquí:

- Cualquier forma de que el código lea, registre o envíe la contraseña, los códigos o las cookies de Amazon.
- Cualquier fuga de la carpeta `browser-profile`.
- Que el contenido de un subrayado logre ejecutar comandos o dar instrucciones al LLM.

Los procesos externos se lanzan solo desde `src/amazon/cdp/CdpBrowser.ts` (navegador) y `src/remote/rclone.ts` (rclone), sin shell. `processExecutionSurface.spec.ts` lo comprueba.
