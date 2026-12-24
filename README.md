# SolviPath

Aplicación web para registrar deudas, comparar estrategias de pago y administrar presupuestos y recordatorios.

El código de la aplicación está en `dist/` (sitio estático, sin paso de compilación). Por defecto, los datos financieros se guardan localmente en el navegador o dispositivo. Los respaldos pueden contener datos financieros sin cifrar.

## Cuentas opcionales con sincronización (Supabase)

Desde esta versión, quien quiera puede crear una cuenta e iniciar sesión para ver sus deudas, pagos, presupuesto y recordatorios en varios dispositivos. **Sin cuenta, la app funciona exactamente igual que antes**: no se muestra ninguna pantalla obligatoria, no se carga ninguna biblioteca externa y no se hace ninguna solicitud de red.

Mientras `dist/config.js` tenga los valores de marcador de posición, las cuentas quedan desactivadas y la sección *Más → Cuenta* solo lo informa.

### Archivos nuevos

| Archivo | Para qué sirve |
|---|---|
| `dist/config.js` | URL del proyecto y clave **pública** de Supabase (marcadores para reemplazar). |
| `dist/cloud-core.js` | Lógica pura: normalización, detección de cambios y plan de fusión. |
| `dist/cloud-sync.js` | Cliente de Supabase (cargado solo si hay sesión), autenticación, cola sin conexión y sincronización. |
| `dist/account-ui.js`, `dist/account.css` | Sección "Cuenta" en el menú Más, estado en el encabezado, avisos y diálogos. |
| `dist/privacidad.html`, `dist/terminos.html`, `dist/legal.css`, `dist/legal.js` | Borradores de Política de privacidad y Términos de uso (español e inglés). |
| `supabase/schema.sql` | Tablas, restricciones, Row Level Security y funciones RPC. |
| `supabase/functions/delete-account/index.ts` | Función de servidor para borrar la cuenta (desplegada desde la 2.0). |
| `tests/` | Pruebas automatizadas con DOM simulado (jsdom) y comprobación de recursos. |

### Cómo funciona la sincronización (local primero)

- `localStorage` sigue siendo la copia de trabajo. Todo cambio se guarda primero en el dispositivo con el mismo mecanismo de siempre (validación y copia anterior automática).
- Con sesión iniciada, la app detecta los cambios (cada 3 segundos y al guardar) y los envía a Supabase. Al abrir la app, al volver a la pestaña y cada 5 minutos descarga lo que haya cambiado en otros dispositivos.
- Cada deuda (con su historial de pagos) es un registro con su propio `updated_at`; los ajustes (presupuesto, recordatorios, orden, idioma y moneda) se comparan clave por clave.
- **Conflictos:** si el mismo registro cambió en dos lados, gana el más reciente y la app muestra un aviso con el nombre de la deuda. Antes de aplicar cualquier cambio de la nube, la app guarda una copia anterior en el dispositivo (las mismas copias `nando-deudas-recovery-v1:` que ya usaba).
- **Borrados:** una deuda borrada deja una "lápida" en la nube (sin datos financieros) para que los demás dispositivos la eliminen; la app avisa cuando eso pasa.
- **Sin internet:** la app sigue funcionando; los cambios quedan pendientes y se envían al volver la conexión.
- **Primer inicio de sesión con datos locales:** se pregunta si subirlos. Si la cuenta ya tiene datos, se muestran los conteos y se puede elegir *Combinar*, *Usar la nube* o *Usar lo de este dispositivo*. Antes de reemplazar algo se guarda una copia de respaldo descargable desde *Cuenta*. En *Combinar*, si la misma deuda existe en ambos lados con diferencias, se conserva la de la nube (la hora del cambio local no se conoce) y la local queda en esa copia.
- **Cerrar sesión:** pregunta si conservar o borrar la copia local (recomendado borrar en equipos compartidos). Borrar elimina deudas, ajustes, copias anteriores y la sesión; solo se conserva el idioma.
- **Candado de recuperación:** si hay una restauración interrumpida (`nando-restore-journal-v1`) o datos que requieren revisión, la sincronización queda en pausa y no se envía ni se descarga nada.
- **Respaldos manuales:** descargar y restaurar siguen igual. Con sesión, una restauración se envía a la nube como cualquier otro cambio.
- Mientras un formulario de deuda está abierto, los cambios de la nube esperan para no perder lo que se está escribiendo.
- Las deudas que no cumplen las reglas de la nube (por ejemplo, un nombre de más de 80 caracteres, que un respaldo antiguo sí permite) no se suben; se listan en *Cuenta* para corregirlas y nunca se borran del dispositivo.

### Seguridad

- En el navegador solo están la URL y la clave pública. La app se niega a usar una clave `service_role` o `sb_secret_…` si alguien la pone por error.
- Row Level Security en todas las tablas: cada usuario solo ve y modifica sus filas. El rol anónimo no tiene permisos. Probado con usuarios ficticios (ver `PRUEBAS.md`).
- supabase-js se carga desde jsDelivr con versión fija (`2.118.0`) y verificación de integridad (SRI). El service worker no guarda en caché ninguna petición a Supabase ni a la autenticación.
- Inicio de sesión con PKCE. Los mensajes de error no revelan si un correo está registrado. No se registran en consola datos financieros ni tokens.
- Todo dato del usuario se inserta en la página con `textContent`.

### Eliminar cuenta: por qué hay una función de servidor

Borrar un usuario de `auth.users` exige la clave `service_role`, que nunca puede ir en el navegador. Por eso:

1. La app primero llama a `mpdd_delete_my_data()` (función de la base de datos con los permisos del propio usuario) y borra todas sus filas en la nube. Esto funciona aunque la función de servidor no esté desplegada.
2. Después llama a la función de servidor `delete-account`, que verifica el token del usuario y borra su cuenta. Si fallara, la app lo dice y la persona debe escribir a privacy@solvipath.com para completar el borrado.

La función está en `supabase/functions/delete-account/index.ts` y está desplegada desde la 2.0 (`verify_jwt = false`, porque ella misma valida el token con `auth.getUser`).

## Pasos manuales en Supabase (para principiantes)

1. **Proyecto.** Entra a <https://supabase.com/dashboard>. Para pruebas ya existe el proyecto `mi-plan-de-deudas-dev`, donde el esquema ya está creado. Para producción, crea un proyecto nuevo (*New project*), elige una región cercana y guarda la contraseña de la base de datos en un lugar seguro.
2. **Esquema** (solo en un proyecto nuevo). Menú *SQL Editor* → *New query* → pega todo `supabase/schema.sql` → *Run*. Debe decir *Success*. Luego *Advisors → Security Advisor* no debe mostrar alertas sobre `debts`, `payments` ni `user_settings`.
3. **URL y clave pública.** *Project Settings → API Keys* (o *Data API*). Copia la *Project URL* y la clave **publishable** (`sb_publishable_…`) o la *anon public*. Abre `dist/config.js` y reemplaza:
   - `https://TU-PROYECTO.supabase.co` por tu Project URL.
   - `TU_CLAVE_PUBLICA` por la clave pública.
   No copies nunca la clave `service_role` ni una `secret`.
4. **URL de redirección.** *Authentication → URL Configuration*:
   - *Site URL*: la dirección pública de la app, por ejemplo `https://tu-dominio.com`.
   - *Redirect URLs*: agrega `https://tu-dominio.com/**` (y `http://localhost:8080/**` si pruebas en tu computador). Sin esto, los enlaces de confirmación, enlace mágico y cambio de contraseña no funcionan.
5. **Correo de confirmación.** *Authentication → Sign In / Providers → Email*: deja activo *Confirm email*. En *Authentication → Emails* puedes traducir las plantillas al español (deja `{{ .ConfirmationURL }}` intacto). Para producción configura un SMTP propio (*Authentication → Emails → SMTP Settings*): el correo incluido de Supabase tiene un límite muy bajo de envíos por hora.
6. **Contraseñas.** *Authentication → Sign In / Providers → Email*: longitud mínima 8. Activa *Leaked password protection* si tu plan lo permite (es la única alerta de seguridad que queda en el proyecto de desarrollo).
7. **Google (opcional, después).** *Authentication → Sign In / Providers → Google*, con las credenciales de Google Cloud. Luego cambia `googleEnabled: false` a `true` en `dist/config.js`.
8. **Función para eliminar cuenta (ya desplegada en la 2.0).** Con la [CLI de Supabase](https://supabase.com/docs/guides/cli): `supabase login`, `supabase link --project-ref TU_REF` y `supabase functions deploy delete-account`. O en el panel: *Edge Functions → Deploy a new function → Via Editor*, nombre `delete-account`, pega el contenido de `index.ts` y desactiva *Verify JWT* (la función valida el token ella misma). Opcional: secreto `ALLOWED_ORIGINS` con tu dominio.
9. **Publicar.** Sube `dist/` como siempre. Si cambias `config.js` después, no hace falta cambiar la versión del service worker: ese archivo se pide primero a la red.
10. **Legal.** Completa los marcadores resaltados de `privacidad.html` y `terminos.html` (responsable, identificación, correo, región, retención) y haz que un abogado revise ambos textos antes de abrir las cuentas al público.

## Versión 2.1

- **Espacio publicitario (`dist/ads.js`, `dist/ads.css`):** componente `MPDDAds.createSlot("bar" | "card")`, apagado por defecto con `ADS_ENABLED = false` (no dibuja nada ni ocupa espacio). Con `?ads=1` en la URL dibuja una caja punteada «Espacio publicitario» de 56 px: una barra fija encima de la navegación inferior y una tarjeta entre las deudas. No se muestra con Premium, con un cuadro de diálogo abierto (inicio de sesión, registro…), ni a menos de 16 px de «Agregar deuda», «Registrar pago»/«Pagar» y «Eliminar». Las páginas legales no lo cargan. No hay SDK ni scripts de terceros.
- **Membresía (`dist/membresia.js`, migración `20261122000000_v2_1_membresias.sql`):** tabla `public.membresias` (RLS: el usuario solo lee su fila; nadie escribe desde el navegador; se borra en cascada con la cuenta). `MPDDMembership.esPremium(fila)` es verdadero si `activa = true` y `vence_en` es nulo o futuro. En Más → Membresía se muestra «Plan gratuito» o «Premium hasta DD/MM/AAAA» y el botón «Quitar anuncios» deshabilitado con «Próximamente».
- **Políticas:** nueva sección «Publicidad y membresía» (privacidad §13, términos §8), sin la frase «sin anuncios», fecha 22 de noviembre de 2026.
- Para dar Premium a alguien de prueba (en el SQL Editor de Supabase): `insert into public.membresias (user_id, plan, activa, vence_en) values ('UUID', 'premium', true, now() + interval '30 days') on conflict (user_id) do update set plan = excluded.plan, activa = excluded.activa, vence_en = excluded.vence_en;`

## Versión 2.0

- **Encabezado:** logo 44 px (52 px en escritorio), nombre 22/26 px, lema 13/14 px en verde claro (pasa a dos líneas en pantallas angostas) y estado de sincronización a 12 px con más contraste.
- **Páginas públicas** (`/privacidad.html`, `/terminos.html`, `/eliminar-cuenta.html`): textos finales en inglés y español, selector con inglés primero y el idioma de la app por defecto. Las tres están en el service worker.
- **Registro:** casilla obligatoria «Acepto los Términos de uso y la Política de privacidad y confirmo que tengo 18 años o más». Enlaces legales en Más, en el inicio de sesión y pie «© FixRight Home Renovations LLC · SolviPath».
- **Eliminar cuenta y datos:** dos pasos (escribir ELIMINAR), borra datos y usuario de Auth con la función `delete-account`, cierra sesión y borra la copia local. La migración `20261120000000_v2_0_eliminacion.sql` hace que las sugerencias y las tablas heredadas `debt_private.*` se borren en cascada.
- **Solicitudes sin la app:** el formulario de `/eliminar-cuenta.html` inserta en `solicitudes_eliminacion` (RLS: solo insertar). Para verlas, en el SQL Editor de Supabase: `select creado, correo, idioma, estado from public.solicitudes_eliminacion where estado = 'pendiente' order by creado;` y, al procesarlas, `update public.solicitudes_eliminacion set estado = 'procesada', procesado = now() where id = '...';`.

## Versión 1.9 (incluye la corrección 1.8.1)

- **Nombre SolviPath** en toda la app (pestaña, encabezado, inicio de sesión, manifest, metas, notificaciones, textos legales, correos y archivo de calendario) y lema «Tu camino a la tranquilidad financiera» / «Your path to financial peace of mind» bajo el logo.
- **Dominio:** los enlaces de los correos (confirmación y recuperación) llevan a https://www.solvipath.com; en localhost y en el propio dominio se usa el origen actual para que el inicio de sesión seguro se complete en el mismo sitio. Se agregaron `canonical` y `og:url`.
- **Registro:** «Sin conexión» solo aparece sin red real. Cada error de Supabase muestra su motivo (correo ya registrado, correo no válido, contraseña muy corta o débil, demasiados intentos, error al enviar el correo, otro error con detalle en la consola sin datos personales). Al crear la cuenta: aviso con la carpeta de spam y botón «Reenviar correo». Si falta confirmar el correo al entrar, mensaje claro y reenvío. Contraseña mínima: 6 caracteres.
- **Recuperar contraseña:** pantalla «Crea tu nueva contraseña» (dos campos con ojo, mínimo 6, «Guardar contraseña»); el estado se guarda y sobrevive a recargas y a la actualización del service worker; enlace vencido o inválido → aviso y botón «Pedir otro correo».
- **Notificaciones:** cerrar sesión ya no destruye la suscripción ni el permiso del navegador; al volver a entrar (o abrir la app con sesión) se vuelve a asociar a la cuenta activa sin pedir permiso. Si el permiso está bloqueado se explica cómo activarlo.
- La función `enviar-recordatorios` usa el título «SolviPath» (hay que volver a desplegarla).
- Volver a la 1.8: Netlify → *Deploys* → despliegue anterior → *Publish deploy*. No hay cambios en la base de datos.
- Pendiente en Supabase (Authentication): host SMTP `smtp.resend.com`, Site URL y Redirect URLs con https://www.solvipath.com.

## Versión 1.8 (incluye lo planeado para la 1.7)

- **Enviar sugerencia** (Más y enlace en Inicio): tipo, mensaje obligatorio de 5 a 1000 caracteres, correo opcional. Se guarda en la tabla `sugerencias`, donde la app solo puede insertar. Límite por dispositivo y por hora, más un campo trampa contra robots.
- **Resaltado de pagos** en las tarjetas: rojo (vence hoy o vencido), amarillo (mañana), azul (2 a 7 días), con texto y resumen arriba de "Mis deudas".
- **Euro (EUR)** en toda la app: formato "1.234,56 € EUR"; tasa del BCE (función `tasa-euro`) junto con la TRM.
- **Gastos fijos** en Inicio (tabla `gastos_fijos`): frecuencias mensual, trimestral, semestral y anual; categorías propias; pagado por periodo; total mensual por moneda. Aparecen en el calendario, los avisos, las notificaciones y los respaldos.
- **Asistente del Plan:** la pregunta de gastos ya no se repite. Usa los gastos fijos guardados o los pide una sola vez.
- Volver a la 1.6: Netlify → *Deploys* → despliegue anterior → *Publish deploy*. Los cambios en Supabase solo agregan cosas; la 1.6 sigue funcionando con ellos.
- Etiqueta: crear `v1.8` a mano en GitHub → *Releases*.

## Versión 1.6

- **Ojo para ver la contraseña** en Iniciar sesión, Crear cuenta, "Repite la contraseña", recuperar y cambiar contraseña: oculta por defecto, botón accesible de 44 px ("Mostrar/Ocultar contraseña", también en inglés) que no tapa lo escrito.
- **Tasas con hasta 3 decimales** (por ejemplo 4.875%): se escriben con coma o con punto, se guardan sin redondear y se muestran completas en la tarjeta, el gráfico, el plan y los cálculos. Las tasas ya guardadas no cambian.
- Volver a la 1.5: Netlify → *Deploys* → despliegue anterior → *Publish deploy*. No hay cambios en Supabase.

## Versión 1.5

- Nuevo logo (`dist/logo-simbolo.png`: barras descendentes, flecha dorada y monedas) en el cuadrito del encabezado, en lugar de la letra "J". Mismo tamaño y alineación (34 px en computador, 30 px en celulares angostos).
- El mismo logo es el ícono de la app: favicon (`logo-32.png`), iPhone (`logo-180.png`) y manifest (`logo-192.png`, `logo-512.png` y `logo-maskable-512.png` con margen para el recorte de Android). Se borraron los íconos anteriores (`icon-*.png`, el león).
- Volver a la 1.4: Netlify → *Deploys* → despliegue anterior → *Publish deploy*. No hay cambios en Supabase.

## Versión 1.4

Novedades (sin anuncios, mismo diseño para celular y computador):

- **Métodos:** comparador automático de bola de nieve y avalancha con las deudas y el pago del Plan, barra "¿Y si pagas un poco más?", línea de tiempo y botón "Usar [método] en mi plan".
- **Calendario:** todos los días con pagos marcados (pendiente, pagado, vencido; hoy con borde), número de pagos por día, leyenda y lista "Próximos pagos" (reemplaza la pestaña Avisos).
- **Gráfico:** "Lo que debo" (este mes y deuda total) con dona por deuda, etiquetas "Más cara" y "Más pequeña" y consejo; "Lo que pagué" sigue disponible.
- **Notificaciones push reales** (Android con Chrome, iPhone con la app instalada, computador con Chrome), configuradas en *Más → Ajustes*, y archivo `.ics` para el calendario del teléfono.
- **Cuenta más visible:** ícono arriba a la derecha, tarjeta en Inicio para quien no tiene cuenta y avisos para crearla en momentos importantes.

### Cómo funcionan las notificaciones

- Tablas `push_subscriptions` (una fila por usuario y dispositivo) y `push_settings` (activar, días antes, hora y zona horaria), ambas con RLS: cada usuario solo ve lo suyo.
- Función `enviar-recordatorios` (`supabase/functions/enviar-recordatorios/`):
  - `GET` devuelve la clave pública VAPID.
  - `POST {"accion":"prueba"}` con la sesión del usuario envía la notificación de prueba.
  - `POST {"accion":"programado"}` la llama `pg_cron` cada 15 minutos con un secreto guardado en Vault.
- Las claves VAPID las genera la propia función la primera vez y quedan **solo en Supabase Vault** (`mpdd_vapid_private`, `mpdd_vapid_public`). No están en el código ni en el repositorio.
- El cifrado de los mensajes (RFC 8291) y la firma VAPID (RFC 8292) usan solo WebCrypto, sin librerías externas. Las suscripciones que ya no existen (respuesta 404/410) se borran solas.
- Los avisos se envían desde la hora elegida (en la zona horaria del usuario) y una sola vez por cuota (`debt_private.push_sent`). No se envían correos.
- Las notificaciones usan las deudas sincronizadas con la cuenta: hace falta iniciar sesión.

Pruebas de la función: `cd tests/push && deno run --allow-env --allow-read push.deno.ts` (descifra los mensajes con la librería de referencia `http_ece`).

### Volver a la 1.3

- **Lo más rápido:** Netlify → *Deploys* → despliegue anterior → *Publish deploy*.
- **Desde GitHub:** Netlify → *Production branch* = `respaldo-v1.3` → *Save* → *Trigger deploy*.
- **Supabase:** la 1.3 no usa nada de la 1.4, así que no hace falta deshacer nada. Para detener los avisos: `select cron.unschedule('mpdd-enviar-recordatorios');` en el SQL Editor. Los demás comandos están al final de la migración 1.4.

## Versión 1.3

- **Nueva pestaña Plan** (reemplaza "Capacidad mensual", que se eliminó junto con "Comparar escenario"; el comparador "Comparar estrategias" de Métodos se mantiene). Sin plan muestra "Arma tu plan en 2 minutos" con "Empezar"; con plan muestra el plan del mes y "Ajustar mi plan", que abre el asistente con los datos llenos.
- **Asistente de 5 pasos** a pantalla completa (oculta la barra de pestañas), con "Paso X de 5" y "Atrás": 1) ingresos y su moneda, y la moneda del plan solo si hay dos monedas; 2) gastos básicos con total automático; 3) pagos mínimos tomados de las deudas (pide en la fila la tasa o el mínimo que falten y los guarda en la deuda); 4) dinero libre con barra para el extra, fecha libre de deudas con y sin extra, intereses ahorrados y lo que queda para imprevistos (mensaje amable si es negativo); 5) "Tu plan para [mes]": avalancha por defecto ("PAGA PRIMERO" / "PAGA SOLO EL MÍNIMO"), cada pago en su moneda con su equivalente aproximado, totales por moneda, "Empezar mi plan" y "Probar método bola de nieve".
- **Cálculo** (`dist/plan-core.js`): mes a mes, interés mensual = tasa anual / 12, mínimo de cada deuda y el resto a la prioritaria; cuando una deuda se paga, su pago pasa a la siguiente. Con dos monedas se convierte a la moneda del plan con la tasa usada, constante durante la simulación, y se devuelve a la moneda original con la misma tasa.
- **TRM** solo dentro del Plan, siempre a través de la función de servidor `trm` (`supabase/functions/trm`), que lee la tabla `exchange_rates`, consulta datos.gov.co si falta la de hoy, la guarda y, si la API falla, devuelve la última con la marca "desactualizada". Tarjeta "TRM de hoy…", "Última TRM disponible…" o "Tasa personalizada", botón "Usar otra tasa" y aviso de que los valores son aproximados. Si la TRM oficial cambió más de 3 % frente a la usada, la pestaña Plan ofrece "Actualizar". Los totales de Inicio nunca se convierten.
- **Guardado** en Supabase, tabla `debt_plans` (un plan por usuario, RLS). Sin cuenta se puede armar y ver el plan; al tocar "Empezar mi plan" se pide crear cuenta o iniciar sesión. Al guardar, los pagos del mes aparecen en el calendario con el monto del plan y se crean recordatorios de pago para las deudas con día de vencimiento.
- **Supabase:** respaldo `supabase/respaldo-v1.2.sql`; migración `supabase/migrations/20261116000000_v1_3_plan_trm.sql` (solo agrega `exchange_rates` y `debt_plans`). La función `trm` está desplegada con `verify_jwt = false` porque la TRM es pública; no lee ni devuelve datos de usuarios.

### Volver a la 1.2

- **Lo más rápido:** Netlify → *Deploys* → despliegue anterior → *Publish deploy*.
- **Desde GitHub:** Netlify → *Production branch* = `respaldo-v1.2` → *Save* → *Trigger deploy*.
- **Supabase:** la 1.2 no usa las tablas nuevas ni la función `trm`; no hace falta deshacer nada. Si se quiere, los comandos están al final de la migración 1.3, y la función se puede borrar en *Edge Functions → trm → Delete*.

## Versión 1.2

Novedades (sin anuncios, con el mismo diseño para celular y computador):

- **Moneda por deuda.** Cada deuda guarda su moneda (USD o COP) y se elige al crearla o editarla. El selector de moneda de *Más → Moneda* solo define la moneda por defecto de las deudas nuevas. Se pueden tener deudas en ambas monedas a la vez y **nunca se suman ni se convierten** montos de monedas distintas.
- **Un solo formato de montos:** `formatMoney(monto, moneda)` en `dist/money.js` (Intl.NumberFormat `en-US` para USD y `es-CO` para COP): `US$1,250.00 USD` y `$1.250.000 COP`.
- **Inicio:** "Total que debes" con una línea por moneda (solo las que existan). La lista muestra todas las deudas, agrupadas por moneda; el orden elegido se aplica dentro de cada moneda.
- **Calendario** (pestaña nueva): cuadrícula del mes con flechas; verde = pagado a tiempo, rojo = vencido sin pagar o pagado tarde, naranja = hoy, blanco = sin pagos (borde punteado = cuota pendiente). Al tocar un día se ven sus pagos y se pueden marcar como pagados. Arriba, "Por pagar este mes" y "Pagado este mes" por moneda.
- **Estado de cada pago:** cada pago guarda la fecha de vencimiento (opcional) y la fecha real de pago, con la etiqueta "Pagado a tiempo", "Pagado tarde" o "Pendiente". Los pagos antiguos sin fecha de vencimiento aparecen como "Pagado".
- **Gráfico** (pestaña nueva): dona de lo pagado entre dos fechas (por defecto el mes actual), por deuda o por categoría, una moneda a la vez (botón USD / COP) con el total en el centro, y debajo la lista de pagos con estado, monto y moneda.
- **Recordatorios en Más:** activar o desactivar, hora del aviso y días de anticipación (1, 3 o 7). Contador rojo en la pestaña Inicio con las cuotas vencidas sin pagar (últimos dos meses) y las que vencen dentro de esos días. Los avisos del dispositivo siguen funcionando solo con la app abierta (no hay notificaciones en segundo plano).
- **Exportar a CSV** en Más: pagos entre dos fechas, con el monto como número limpio y una columna "Moneda".
- **Campos nuevos opcionales en cada deuda:** cuota mensual (para calcular "Por pagar este mes") y categoría (para la dona). Se guarda también la fecha de creación de las deudas nuevas, para no marcar como vencidas cuotas anteriores.
- **Actualización automática:** el service worker usa el caché `mpd-cache-v1.2`, revisa si hay versión nueva cada vez que se abre la app y, si la hay, muestra "Nueva versión disponible – Actualizar". Al tocarlo la app se recarga con la versión nueva. Los cachés viejos se borran. `netlify.toml` evita que el navegador guarde en caché `index.html`, `sw.js` y `config.js`.
- **Supabase:** migración `supabase/migrations/20261115000000_v1_2_fecha_vencimiento_pagos.sql` (solo agrega: columna `payments.due_on`, un trigger que la llena y un índice; `debts.currency` y `payments.paid_on` ya existían). Respaldo de la estructura anterior en `supabase/respaldo-v1.1.sql`. Los campos nuevos de la app viajan en las columnas `extra` que ya existían, así que la sincronización no cambió.
- Se quitó el selector pequeño de moneda junto al total (`currency-ghost.js`), porque el inicio ya muestra todas las monedas. Los archivos siguen en el repositorio, pero la app ya no los carga.

**Importante para cada versión futura:** cambia a la vez el número en `dist/app-version.js` y el nombre `CACHE` en `dist/sw.js` (`mpd-cache-v<versión>`). Si no cambias `sw.js`, las personas con la app instalada no reciben la página nueva. Una prueba automática verifica que coincidan.

### Publicación en Netlify

Netlify publica la carpeta `dist` (también indicado en `netlify.toml`). Para que la 1.2 salga desde `main`: Netlify → el sitio → *Site configuration* → *Build & deploy* → *Continuous deployment* → *Branches and deploy contexts* → *Configure* → *Production branch* = `main` → *Save*. Luego *Deploys* → *Trigger deploy* → *Deploy site*.

### Volver a una versión anterior

- **Respaldo 1.1:** rama `respaldo-v1.1` (y etiqueta `v1.1`, si se creó). Es el código de `main` antes de esta versión, **sin** cuentas.
- **Versión con cuentas que estaba publicada antes de la 1.2:** rama `cuentas-usuario`.
- **La más rápida:** Netlify → *Deploys* → elegir el despliegue anterior → *Publish deploy*. No toca GitHub.
- **Desde GitHub:** en Netlify cambiar *Production branch* a `respaldo-v1.1` (o a `cuentas-usuario`) y desplegar.
- **Base de datos:** la 1.1 no usa la columna nueva; no hace falta deshacer la migración. Si se quiere, los comandos están al final del archivo de la migración.

## Pruebas

Requisitos: Node.js 20 o superior.

```bash
cd tests
npm install        # instala jsdom (solo para pruebas)
npm test           # 202 pruebas automatizadas con DOM simulado
npm run check      # node --check en todos los JS + recursos de HTML, service worker y manifiesto
```

Ver `PRUEBAS.md` para el detalle de lo probado y lo que falta por probar.

Esta copia parte de la versión publicada 12 del sitio, con el selector de moneda y las ayudas educativas. No incluye deudas personales ni credenciales.

## Versión 2.1.1 — menú del perfil en móvil
- En celular (≤560 px) el avatar queda en la fila superior, a la derecha, junto al selector de idioma; el logo y el nombre ocupan el espacio restante.
- El panel del menú se ancla a la derecha del avatar, mide como máximo `min(280px, 100vw − 24px)`, queda por encima del contenido y nunca se sale de la pantalla (ajuste en `account-ui.js`).
- Se cierra al tocar fuera, al elegir una opción y con Escape.
- Comprobado en Chrome (Playwright) a 360×800, 390×844 y 430×932, en español e inglés. No probado en un iPhone/Safari real.

## Versión 3.0 — app de Android (Capacitor)
- Se agregó `capacitor.config.json`, la carpeta `android/` y `dist/native.js` + `dist/native.css` (solo actúan dentro de la app). La web publicada en Netlify no cambia.
- Íconos adaptativos y pantalla de inicio generados con `@capacitor/assets` desde `assets/` (fondo `#0b1f1d`).
- Áreas seguras, botón «atrás», enlaces externos al navegador, enlaces de correo (`com.solvipath.app://auth/callback`) y avisos de pago con notificaciones locales (canal «Recordatorios de pago»).
- Workflow `.github/workflows/android.yml`: APK de depuración y AAB firmado desde GitHub Secrets.
- Guía completa, llave de firma y pasos manuales: **[ANDROID.md](ANDROID.md)**.


## Versión 3.2 — Premium mensual (Google Play Billing)

- `dist/configuracion.js` (3.2.3): la pestaña Más es un menú y cada tema (cuenta, membresía, avisos, calendario, exportar, respaldos) abre su propia pantalla. `MPDDSettings.open("premium")` lleva directo a una.
- `dist/premium.js`: en la app de Android, Más → Membresía vende la suscripción `solvipath_premium` (plan base `mensual`) con el plugin `@capgo/native-purchases`, ofrece Restaurar compra y Administrar suscripción. En la web solo informa que Premium se compra en la app.
- `supabase/functions/verificar-compra`: valida cada compra con Google Play, la liga a una sola cuenta, escribe `membresias` y la reconoce. Tabla nueva `compras_google` (migración `20261220000000_v3_2_compras_google.sql`), sin permisos para el navegador.
- Premium = sin anuncios + usar el método bola de nieve en el plan (`plan-ui.js` y `metodos.js` lo piden; desde la 3.2.4 también se bloquean sus resultados en Métodos y en el asistente, y avalancha sigue gratis; un plan ya guardado con bola de nieve se respeta). Precio decidido: US$ 2,99 al mes, con 7 días de prueba sugeridos.
- Pasos en Play Console, Google Cloud y Supabase: ver [ANDROID.md](ANDROID.md#premium-mensual-google-play-billing-desde-la-32).
- Pruebas: `tests/v32.test.js`.
