# App Brian Byrne – Electricidad y aire acondicionado

App web instalable (PWA), sin build: archivos estáticos. Funciona sin señal (IndexedDB) y sincroniza con Supabase cuando hay conexión.

- Probar local: `python3 -m http.server 8123` y abrir http://localhost:8123
- Publicar: subir esta carpeta a cualquier hosting estático con HTTPS (GitHub Pages, Netlify, Cloudflare Pages, Vercel). Se instala desde el navegador del celular ("Agregar a pantalla de inicio").
- Sincronización: tablas `brian_accounts` y `brian_records` + función `brian_sync` en Supabase; cada dispositivo usa una clave secreta (Ajustes → Sincronización).
- Al cambiar archivos, subir el número de `brian-vN` en `sw.js` para que los celulares se actualicen.
