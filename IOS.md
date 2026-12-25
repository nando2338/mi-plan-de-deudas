# SolviPath para iPhone

La app de iPhone es la misma web de `dist/` empaquetada con Capacitor, igual que la de Android. El proyecto está en `ios/`. Solo iPhone (en iPad funciona en modo compatible), iOS 15 o superior, identificador `com.solvipath.app`.

Lo que cambia respecto a Android está en `dist/native.js`, `dist/premium.js` y `dist/admob.js`, siempre detrás de `isIOS`:

- **Descargas** (respaldo, CSV, calendario): abren la hoja de compartir de iPhone.
- **Número del ícono**: en iPhone es un total, no una suma. Lo maneja `ios/App/App/BadgePlugin.swift`.
- **Premium**: tres planes (mensual, 6 meses y anual), vendidos por la App Store y verificados con Apple.
- **Anuncios**: AdMob sin permiso de rastreo (ATT), así que no se usa el identificador de publicidad.
- Ningún texto de la app puede nombrar Android ni Google Play (norma 2.3.10 de Apple).

`capacitor.config.json` tiene una lista de plugins por plataforma (`includePlugins`). Un plugin nuevo hay que agregarlo ahí o no se incluye.

## Compilar

GitHub → **Actions → iPhone**. En cada cambio de la rama `ios-app` compila, abre la app en un iPhone simulado con datos de ejemplo y guarda las capturas en el artefacto y en la rama `capturas-iphone` (se reemplaza en cada ejecución; no unirla). `ios/ci/smoke.js` solo se agrega a esa versión de prueba.

Para subir a TestFlight: **Run workflow** con «Subir a App Store Connect» marcado. No repite la prueba del simulador: hacerlo solo con un commit que ya la pasó. Con «Subir las capturas» marcado, también deja la descripción (`ios/tienda-textos`), el texto de los planes y su captura de revisión (`ios/revision`); reemplaza las capturas de la ficha por las de `ios/tienda/`. Necesita los Secrets del paso 3.

## Pasos a cargo de la persona

**1. Cuenta.** Apple Developer Program como organización (FixRight Home Renovations LLC).

**2. App Store Connect.**
1. **Empresa (Business)**: aceptar el contrato de apps de pago y completar banco e impuestos. Sin esto no se vende la suscripción.
2. **Apps → + → Nueva app**: iOS, nombre SolviPath, idioma Español (México), ID del paquete `com.solvipath.app`, SKU `solvipath`.
3. **Suscripciones**: grupo «SolviPath Premium», tres productos del mismo nivel: `solvipath_premium` (1 mes, US$ 2.99, 7 días gratis), `solvipath_premium_6meses` (6 meses, US$ 14.99) y `solvipath_premium_anual` (1 año, US$ 24.99). La app solo muestra los que Apple devuelve. La primera suscripción se envía a revisión junto con la versión de la app.

**3. Clave para subir la app.** App Store Connect → **Usuarios y acceso → Integraciones → API de App Store Connect** → clave de equipo con acceso Admin. En GitHub → Settings → Secrets → Actions:

| Secret | Valor |
|---|---|
| `APPSTORE_KEY_P8` | contenido completo del archivo `.p8` |
| `APPSTORE_KEY_ID` | ID de la clave |
| `APPSTORE_ISSUER_ID` | ID del emisor |
| `APPLE_TEAM_ID` | ID del equipo (developer.apple.com → Membership) |

**4. AdMob.** Hecho el 22-dic-2026: app de iOS y banner creados, con sus IDs en `ios/App/App/Info.plist` (`GADApplicationIdentifier`) y en `dist/admob.js` (`IOS_BANNER_ID`). Falta vincular la tienda en AdMob cuando la app esté publicada. La prueba en simulador usa los IDs de prueba de Google.

**5. Supabase.**
1. SQL Editor: ejecutar `supabase/migrations/20261222000000_compras_apple.sql`.
2. App Store Connect → Usuarios y acceso → Integraciones → **Compra dentro de la app**: crear una clave. En Supabase → Edge Functions → Secrets: `APPLE_IAP_KEY` (contenido del `.p8`), `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`.
3. Desplegar `verificar-compra-apple` (`index.ts` y `estado.mjs`) con «Verify JWT» desactivado.
4. Si existe el secreto `ALLOWED_ORIGINS`, agregarle `capacitor://localhost`. Sin eso, «Eliminar cuenta» falla en iPhone, y Apple lo exige.

**6. Probar en TestFlight** con un iPhone: compra (en TestFlight no se cobra), restaurar compra, avisos con la app cerrada, crear cuenta desde el correo, eliminar cuenta y descargar respaldo.
