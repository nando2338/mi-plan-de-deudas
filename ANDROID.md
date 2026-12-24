# SolviPath para Android (versión 3.2)

La app de Android es la **misma web** de la carpeta `dist/` empaquetada con [Capacitor](https://capacitorjs.com). Netlify sigue publicando solo `dist/` (no cambió `netlify.toml`). Los archivos de Android están en `android/`.

- appId: `com.solvipath.app` (no se puede cambiar después de publicar)
- Capacitor 8.6, `minSdk 24`, `compileSdk 36`, **`targetSdk 36`** (el nivel que Google Play exige a apps nuevas desde el 31 de agosto de 2026).
- Plugins: `@capacitor/app` (botón atrás y enlaces), `@capacitor/browser` (enlaces externos), `@capacitor/local-notifications` (avisos de pago), `@capacitor-community/admob` (anuncios, desde la 3.1), `@capgo/native-purchases` (Premium mensual con Google Play Billing, desde la 3.2).
- Todo el código propio de la app nativa está en `dist/native.js` y `dist/native.css`; en la web no hacen nada.

## Cómo se compila

GitHub Actions (`.github/workflows/android.yml`):

1. En GitHub: **Actions → Android → Run workflow** (también corre solo al cambiar `android/`, `assets/` o `capacitor.config.json`).
2. Al terminar, abajo en **Artifacts** descarga:
   - `solvipath-debug-apk` → `app-debug.apk` (para probar en tu celular).
   - `solvipath-release-aab` → `app-release.aab` (para Google Play). Solo aparece si ya cargaste los 4 Secrets de abajo.

En tu computadora (opcional, necesita Android Studio): `npm ci`, `npx cap sync android`, `npx cap open android`.

Después de cambiar algo de la web (`dist/`) hay que volver a compilar la app: el workflow siempre hace `npx cap sync android` antes de compilar.

## Paso a paso: crear la llave de subida (upload key) y cargarla en GitHub

Usaremos **Play App Signing**: Google guarda la llave de firma final; tú solo firmas lo que subes con una *llave de subida*. **Esta llave la creas tú, en tu computadora. Nunca la subas al repositorio ni la compartas.**

1. Instala Java (JDK 17 o 21) si no lo tienes; `keytool` viene incluido. Abre una terminal en una carpeta segura (no dentro del repositorio).
2. Crea la llave (te pedirá una contraseña y tus datos; recuerda la contraseña):

   ```
   keytool -genkeypair -v -storetype PKCS12 -keystore solvipath-upload.jks -alias solvipath-upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   Con PKCS12 la contraseña de la llave es la misma que la del archivo.
3. **Respalda** `solvipath-upload.jks` y la contraseña en un lugar seguro (gestor de contraseñas + copia fuera de línea). Si la pierdes, se puede reiniciar desde Play Console, pero toma días.
4. Convierte el archivo a texto base64:
   - Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("solvipath-upload.jks")) | Set-Clipboard`
   - macOS: `base64 -i solvipath-upload.jks | pbcopy`
   - Linux: `base64 -w0 solvipath-upload.jks`
5. En GitHub, repositorio `nando2338/mi-plan-de-deudas` → **Settings → Secrets and variables → Actions → New repository secret**. Crea estos 4:

   | Secret | Valor |
   |---|---|
   | `KEYSTORE_BASE64` | el texto base64 del paso 4 |
   | `KEYSTORE_PASSWORD` | la contraseña que elegiste |
   | `KEY_ALIAS` | `solvipath-upload` |
   | `KEY_PASSWORD` | la misma contraseña (con PKCS12 es igual) |

6. Ejecuta de nuevo el workflow: ahora generará también el `.aab` firmado.
7. En **Play Console** crea la app y sube el `.aab` (primera vez: acepta **Play App Signing**).

## Pasos manuales que quedan a tu cargo

### Supabase → Authentication → URL Configuration → Redirect URLs
**Agrega** (sin quitar las que ya tienes; no cambies el Site URL):

```
com.solvipath.app://auth/callback
com.solvipath.app://auth/callback/recovery
```

Sin estas dos, los correos de confirmar cuenta y de recuperar contraseña **no volverán a la app** (la web sigue funcionando igual).

### Android App Links (opcional, https)
La app también acepta `https://www.solvipath.com/auth/callback`. Para que Android lo verifique:

1. Play Console → tu app → **Integridad de la app → Firma de la app** → copia la huella **SHA-256** del *certificado de la clave de firma de la app* (la de Google, no la de subida).
2. Pégala en `dist/.well-known/assetlinks.json` en lugar de `REEMPLAZA_CON_LA_HUELLA_SHA256_DE_LA_LLAVE_DE_FIRMA_DE_GOOGLE_PLAY`, sube el cambio a `main` y comprueba que abre `https://www.solvipath.com/.well-known/assetlinks.json`.

La app **no depende de esto**: por defecto los correos usan el enlace propio `com.solvipath.app://auth/callback`.

### Play Console
Ficha de la tienda, clasificación de contenido, seguridad de los datos, política de privacidad (`https://www.solvipath.com/privacidad.html`) y pruebas internas. La eliminación de cuenta está en la app (Más → Mi cuenta) y en `https://www.solvipath.com/eliminar-cuenta.html`.

## Instalar el `.apk` en tu celular Android para probar

1. En GitHub → **Actions → Android →** la última ejecución en verde → **Artifacts → `solvipath-debug-apk`** (se descarga un `.zip`; descomprímelo para sacar `app-debug.apk`).
2. Pasa el `.apk` al celular (descargándolo directo desde el celular con GitHub, o por cable/Drive).
3. Ábrelo desde **Archivos**. Android pedirá **permitir instalar apps de esta fuente** (Ajustes → «Instalar apps desconocidas» para el navegador o Archivos): acéptalo solo para esta instalación.
4. Abre **SolviPath**. Para probar los avisos: **Más → Avisos de pago → Recibir avisos de pago** (ahí aparece el permiso de notificaciones).
5. Para quitar la app de prueba: mantén pulsado el ícono → Desinstalar. El APK de depuración no sirve para Google Play.

## Decisiones técnicas

- **Sin alarmas exactas**: se quitó `SCHEDULE_EXACT_ALARM` (Google Play lo restringe). Los avisos usan alarmas normales: pueden llegar con algunos minutos de diferencia.
- **Avisos con la app cerrada**: se programan en el teléfono hasta 60 avisos de los próximos 45 días y se reprograman al abrir la app, al cambiar deudas/pagos/gastos o los ajustes. Si no abres la app en más de ~45 días, se acaban.
- **Sin service worker** dentro de la app (Capacitor ya sirve los archivos locales). Las actualizaciones llegan al publicar una versión nueva de la app.
- `android:allowBackup="false"`: los datos y la sesión no se copian a copias de seguridad de Google.
- `versionCode` = número de ejecución del workflow; `versionName` = 3.2.4.
- En la web `ADS_ENABLED` sigue en `false`: no hay anuncios en www.solvipath.com. Premium se compra solo dentro de la app de Android, con Google Play Billing (desde la 3.2).

## Anuncios (AdMob, desde la 3.1)

Solo en la app de Android (`dist/admob.js`):

1. Al abrir la app se pide el estado de consentimiento (Google UMP). Si la ley lo exige (UE, Reino Unido, algunos estados de EE. UU.), aparece el formulario de Google; su texto se configura en **AdMob → Privacidad y mensajes**.
2. Solo si se pueden pedir anuncios: se inicia el SDK y se muestra un banner de 320×50 justo encima de la navegación inferior. El espacio queda reservado para que no tape contenido.
3. El banner se oculta con un diálogo abierto y cerca de los botones de agregar, pagar y eliminar. No hay anuncios entre las tarjetas de deudas.
4. Si Google pide opciones de privacidad, aparece el botón **Opciones de privacidad de anuncios** en Más.

### IDs y pasos de publicación

- Cuenta de AdMob: `pub-5613295828939818`. ID de la app: `ca-app-pub-5613295828939818~8018903770` (en `strings.xml`). Banner «Banner inferior»: `ca-app-pub-5613295828939818/9004682382` (en `dist/admob.js`).
- `dist/app-ads.txt` se publica en `https://www.solvipath.com/app-ads.txt` al llevar la 3.1 a `main`.
- Para probar en tu celular sin clics inválidos: AdMob → Configuración → **Dispositivos de prueba**. Nunca toques tus propios anuncios.
- Cuando la app esté en Google Play: AdMob → Aplicaciones → SolviPath → **Configuración de la app → Agregar tienda** y vincula `com.solvipath.app`.
- Play Console: **Anuncios → Sí** y, en **Seguridad de los datos**, declara *ID de dispositivo o de publicidad* (recopilado y compartido, para publicidad) y *Diagnóstico* (recopilado, compartido).


## Número en el ícono (desde la 3.1)

Los avisos de pago llegan con la app cerrada y cada uno suma 1 al número del ícono (en los teléfonos cuyo lanzador muestra números; otros muestran un punto). Al abrir la app, al volver a ella y al registrar un pago, `dist/native.js` quita los avisos de pagos ya registrados, de fechas de corte y los repetidos del mismo pago. Así el número del ícono es la cantidad de pagos pendientes avisados, y baja cuando el pago se registra. No se programan avisos de cuotas ya pagadas.


## Premium mensual (Google Play Billing, desde la 3.2)

Premium incluye dos cosas: **sin anuncios** y, desde la 3.2.4, **los métodos avalancha y bola de nieve** (sus resultados en Métodos y armar «Tu plan de pagos» con ellos). Gratis quedan las deudas, los gastos fijos, los avisos, el calendario, el gráfico y, en el asistente del plan, cuánto queda libre al mes y los pagos mínimos. Quien ya tenía un plan guardado lo conserva con su método. Es una suscripción mensual de Google Play ligada a la **cuenta de SolviPath** (hay que iniciar sesión para comprar), así se conserva al cambiar de celular.

Cómo funciona:

1. En **Más → Membresía** la app muestra «Quitar anuncios · (precio) al mes». El precio lo pone Google Play según lo que configures en Play Console; no está en el código.
2. Al comprar, la app envía a Google un identificador de la cuenta (SHA-256 del id del usuario, nunca el correo) y **no** reconoce la compra en el teléfono.
3. La app manda el token de compra a la Edge Function `verificar-compra`. La función pregunta a Google el estado real, revisa que sea `solvipath_premium` y de esa misma cuenta, guarda el token en `compras_google`, escribe `membresias` (plan `premium_google`, `vence_en` = fin del mes pagado) y reconoce la compra. Si algo falla y nadie la reconoce en 3 días, **Google la reembolsa sola**.
4. Al abrir la app con sesión (si a Premium le quedan 2 días o menos) y con **Restaurar compra**, se vuelven a enviar las suscripciones activas: así cada renovación mensual extiende la fecha.
5. Con Premium aparece **Administrar suscripción**, que abre Google Play (cancelar o cambiar el medio de pago). Si alguien cancela, sigue con Premium hasta el final del mes pagado.
6. En la web no se vende nada: la sección dice que Premium se compra en la app. Si la persona ya es Premium e inicia sesión en la web, la web lo reconoce (la web no tiene anuncios de todos modos).

Límite conocido: un reembolso o una cancelación hecha por Google no quita Premium al instante; se termina en la fecha `vence_en` (máximo un mes). Para quitarlo al instante habría que agregar las notificaciones en tiempo real de Google Play (RTDN) más adelante.

### Pasos a tu cargo (en este orden)

**1. Perfil de pagos.** Play Console → **Configuración → Perfil de pagos**: crea o vincula tu perfil de comerciante (cuenta bancaria e impuestos). Sin esto no puedes vender.

**2. Sube la 3.2 a Pruebas internas.** GitHub → Actions → Android → Run workflow → descarga `solvipath-release-aab` y súbelo en Play Console → **Pruebas → Pruebas internas**. Google solo deja crear suscripciones cuando ya subiste una versión que incluye la biblioteca de facturación (la 3.2 la incluye).

**3. Crea la suscripción.** Play Console → tu app → **Monetizar → Productos → Suscripciones → Crear suscripción**:

| Campo | Valor |
|---|---|
| ID del producto | `solvipath_premium` (exacto; no se puede cambiar) |
| Nombre | SolviPath Premium |
| Plan base → ID | `mensual` (exacto) |
| Tipo | Renovación automática, período de facturación **1 mes** |
| Precio | **US$ 2,99** al mes (decidido el 20/12/2026). Usa «Convertir precios» para que Google lo ajuste en cada país |

Desde la 3.2.2 la app muestra tres planes (aprobados por nando el 23/12/2026). Agrega a la **misma** suscripción estos dos planes base, con renovación automática:

| Plan base → ID | Período de facturación | Precio |
|---|---|---|
| `semestral` (exacto) | 6 meses | US$ 14,99 |
| `anual` (exacto) | 1 año | US$ 24,99 |

La app solo muestra los planes que estén activos en Google Play. Las versiones anteriores a la 3.2.2 prefieren siempre `mensual`, así que no cambian.

Activa el plan base y la suscripción. Sugerido: **7 días gratis** como oferta del plan `mensual` (Agregar oferta → elegibilidad «Nuevos clientes» → fase «Prueba gratuita», 7 días). La app no necesita cambios: Google muestra la prueba en la pantalla de compra.

**4. Cuenta de servicio para verificar compras.**

1. [Google Cloud Console](https://console.cloud.google.com/) → elige o crea un proyecto → **APIs y servicios → Biblioteca** → habilita **Google Play Android Developer API**.
2. **IAM y administración → Cuentas de servicio → Crear cuenta de servicio** (nombre: `solvipath-compras`, sin roles de Cloud). Entra a la cuenta → **Claves → Agregar clave → JSON**. Se descarga un archivo `.json`. **Es secreto: no lo subas al repositorio ni lo compartas.**
3. Play Console → **Usuarios y permisos → Invitar a usuarios** → pega el correo de la cuenta de servicio (termina en `iam.gserviceaccount.com`) → en **Permisos de la app** agrega SolviPath con **Ver información financiera** y **Administrar pedidos y suscripciones** → Invitar. Puede tardar hasta 24 horas en funcionar.

**5. Supabase.**

1. SQL Editor → ejecuta `supabase/migrations/20261220000000_v3_2_compras_google.sql`.
2. **Edge Functions → Secrets** → agrega `GOOGLE_PLAY_SERVICE_ACCOUNT` con **todo el contenido** del archivo `.json`.
3. Despliega la función: `supabase functions deploy verificar-compra` (o desde el panel: Edge Functions → Deploy a new function → nombre `verificar-compra`, pega `index.ts` y `estado.mjs`, y **desactiva** «Verify JWT»).

**6. Prueba sin pagar.** Play Console → **Configuración → Pruebas de licencia** → agrega tu Gmail. Instala la app desde el enlace de Pruebas internas (no el APK de depuración), inicia sesión, toca **Quitar anuncios**: Google muestra «Tarjeta de prueba, siempre se aprueba». En pruebas las renovaciones ocurren cada 5 minutos. Revisa que en Supabase aparezca la fila en `compras_google` y que `membresias` diga `premium_google`.

**7. Publica.** En **Seguridad de los datos** agrega *Información financiera → Historial de compras* (recopilado, para funcionalidad de la app). Cuando todo funcione, pasa la versión de Pruebas internas a Producción.
