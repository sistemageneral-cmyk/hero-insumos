# Insumos HERO

App de pedidos de insumos de las tiendas HERO: la tienda pide, el almacén revisa y prepara, Compras resuelve lo que falta y la tienda confirma lo que recibió.

## Qué hay en cada carpeta
| Carpeta / archivo | Para qué sirve |
|---|---|
| `www/` | La app (pantallas). `config.js` lo llena GitHub solo con las variables del repositorio. |
| `apps-script/` | El mensajero: correos, notificaciones push, alertas por tiempo y fotos en Drive. Se pega en script.google.com. |
| `firestore.rules` | Quién puede ver y cambiar qué (cada tienda solo lo suyo). |
| `capacitor.config.json` | Datos de la APK (nombre, paquete `com.hero.insumos`). |
| `assets/` | Ícono y pantalla de inicio de la APK. |
| `.github/workflows/` | Botones de GitHub: 1 publicar la app, 2 crear la llave (una vez), 3 generar la APK. |

## Variables y secretos de GitHub (Settings → Secrets and variables → Actions)
- Variables: `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_CONFIG`, `SCRIPT_URL`
- Secretos: `FIREBASE_SA`, `GOOGLE_SERVICES_JSON`, `KS_PASS`, `KEYSTORE_B64`

## Cambios comunes
- **Agregar un insumo o cambiar un mínimo:** desde la app, en Dirección o Almacén → Catálogo de insumos. No hace falta tocar código.
- **Insumo que no está en la lista:** la tienda usa "Pedir insumo nuevo"; el almacén lo despacha y puede agregarlo al catálogo con un toque.
- **Agregar una tienda:** editar la lista `TIENDAS` al inicio de `www/app.js` y en `apps-script/Code.gs`. Al guardar, GitHub vuelve a publicar la app sola; la APK no hay que reinstalarla.
- **Probar sin Firebase:** abrir `www/index.html` en el navegador. Mientras `config.js` diga PEGAR, abre en modo demo.

La guía paso a paso de instalación está en la página "Ruta APK Insumos HERO".
