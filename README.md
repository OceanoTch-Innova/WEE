# OceanoTech Innova

Sitio estático para [oceanotech.site](https://oceanotech.site/). Está construido
con HTML, CSS y JavaScript nativos: no requiere dependencias, compilación ni un
servidor especial para desplegarse en Cloudflare Pages.

## Contenido

~~~text
index.html                 Sitio comercial B2B (hero por escenas, BlueTwins, contacto) y SEO
assets/css/site.css        Estilos del sitio (identidad: verde azulado, IBM Plex / Inter / JetBrains Mono)
assets/js/site.js          Escenas, demo batimétrica, formulario y eventos de analítica
assets/imagenes/hero/      Imágenes de las 4 escenas (WebP, 1248 y 720 px)
functions/api/contacto.js  Cloudflare Pages Function: recepción real de solicitudes
tests/contacto.test.mjs    Pruebas de la función (npm test)
privacidad/index.html      Política de privacidad
style.css, script.js       Código previo (enrutamiento hash) que index.html ya no enlaza
~~~

## Formulario de contacto

El formulario envía a `/api/contacto` (Pages Function) y se entrega por correo
con Resend. Configura en Cloudflare Pages → Settings → Variables and Secrets:

| Variable | Tipo | Uso |
| --- | --- | --- |
| RESEND_API_KEY | Secreto, obligatoria | API de Resend |
| CONTACT_TO_EMAIL | Obligatoria | Destino(s) de los leads, separados por coma |
| CONTACT_FROM_EMAIL | Obligatoria | Remitente de un dominio verificado en Resend |
| TURNSTILE_SECRET_KEY | Secreto, recomendada | Verificación de Turnstile (y pegar la site key en la meta `turnstile-sitekey` de index.html) |
| ALLOWED_ORIGINS | Opcional | Orígenes adicionales (p. ej. previews) |
| CRM_WEBHOOK_URL | Opcional | Reenvía cada lead como JSON a un CRM |
| RATE_LIMIT, LEADS | KV opcionales | Límite de frecuencia persistente y respaldo de leads |

Sin las tres obligatorias la función responde 503 y el sitio muestra error: no
simula envíos. Pruebas: `npm test`.

## Analítica

Los eventos se publican en `window.dataLayer` y como `CustomEvent("ot:event")`:
bluetwins_view, demo_open, cta_meeting_click, audience_select, form_start,
form_success, form_error, collab_click. No se carga ningún rastreador.

## Investigación

La biblioteca incluye la revisión de Martin Føre y colaboradores, publicada en
2024 en *Computers and Electronics in Agriculture*. La ficha ofrece enlaces a
la publicación en ScienceDirect, a la referencia de SINTEF y al DOI. Para sumar
una nueva referencia, actualiza el bloque research-record de index.html y
mantén siempre el título, autores, año, fuente y enlace original.

## SEO técnico

index.html incluye título, descripción, canonical, variantes de idioma, Open
Graph, Twitter Cards y datos estructurados JSON-LD para la organización, el sitio
y el software. Además, robots.txt apunta al sitemap.

Antes de producción, usa la inspección de URL de Google Search Console y
registra la propiedad https://oceanotech.site/. Es la forma de comprobar el
rastreo real del dominio.

## Despliegue en Cloudflare Pages

1. Sube el contenido de esta carpeta a un repositorio Git.
2. Crea un proyecto en Cloudflare Pages conectado al repositorio.
3. Selecciona el preset **None**. Deja vacío el comando de compilación y usa
   / como directorio de salida.
4. En **Custom domains**, conecta oceanotech.site.
5. Comprueba https://oceanotech.site/robots.txt y
   https://oceanotech.site/sitemap.xml tras el primer despliegue.

No uses un redireccionamiento global a index.html: las rutas del sitio usan hash
y ya resuelven en el navegador.
