# ControlMause

Un solo teclado y ratón para tu Windows y tu Mac, como ShareMouse o Deskflow, pero tuyo y sin límites.

**Estado: paso 1 de 4.** La Windows (con el teclado y el ratón) controla la Mac. Pasas a la Mac moviendo el cursor por el borde izquierdo del monitor y vuelves moviéndolo por el borde derecho de la Mac.

**Linux/X11** también puede usarse como [cliente experimental](#cliente-linuxx11-experimental). Falta validarlo en un escritorio real.

Tu configuración:

```
[ Mac ]  [ Monitor (principal) ]  [ Laptop ]
  cliente          servidor: la Windows
```

## Requisitos

- Node.js 18 o más reciente en **las dos** computadoras.
- Las dos conectadas a la misma red (WiFi o cable).
- No hace falta `npm install`: no usa dependencias de npm. Linux requiere además Python y python-xlib.

## 1. Windows (servidor)

1. Copia la carpeta `controlmause` a la Windows.
2. Copia `config.example.json` a `config.json` y cambia `"password"` por una clave tuya.
3. Abre una terminal en la carpeta y ejecuta:
   ```
   npm run server
   ```
4. Si Windows pregunta por el firewall, permite el acceso en **redes privadas**.
5. No hace falta anotar la IP: la Windows la anuncia en la red y la Mac la encuentra sola, aunque cambie.

## 2. Mac (cliente)

1. Copia la carpeta `controlmause` a la Mac.
2. Crea `config.json` con la **misma clave**. Deja `"serverHost": "auto"` para que la Mac encuentre sola a la Windows.
3. Abre Terminal en la carpeta y ejecuta:
   ```
   npm run client
   ```
4. La primera vez, macOS pedirá permiso de **Accesibilidad**. Ve a *Ajustes del Sistema → Privacidad y seguridad → Accesibilidad* y activa **Terminal** (o la app de terminal que uses). Después vuelve a ejecutar `npm run client`.

## Cliente Linux/X11 experimental

El servidor sigue siendo Windows. Admite un solo cliente a la vez y una conexión nueva reemplaza a la anterior. En Windows, las referencias a «Mac» y la opción `macSide` también se aplican a Linux.

1. Comprueba que tienes Node.js 18+, `python3` (3.8 o posterior), el módulo `Xlib` de **python-xlib** (paquete `python3-xlib` en Debian/Ubuntu) y un servidor X11 con la extensión **XTEST**. Usa la cuenta de tu sesión gráfica con `DISPLAY` y autorización para esa pantalla. Evita ejecutar como root o desactivar el control de acceso de X11.
2. Crea `config.json` a partir de `config.example.json` si aún no existe. Usa la misma clave larga, aleatoria y privada en ambos equipos. Sustituye la clave de ejemplo. Conserva los mismos puertos y deja `serverHost` en `auto` o indica la dirección de Windows. El cliente sigue escuchando anuncios aunque indiques una IP.
3. Ejecuta `npm run server` en Windows y `npm run client` en una terminal de la sesión X11 de Linux. Comprueba que aparece el tamaño de pantalla y después el mensaje de conexión cifrada. Cruza el borde configurado en Windows y vuelve por el borde opuesto de Linux. Para cerrar el cliente usa Ctrl+C en su terminal.

**Wayland y XWayland quedan fuera del soporte.** El ayudante rechaza sesiones identificadas por `XDG_SESSION_TYPE=wayland` o `WAYLAND_DISPLAY`. La detección depende del entorno. Tener `DISPLAY` por sí solo no demuestra que el escritorio sea X11.

- Se usa el tamaño de la pantalla raíz predeterminada al arrancar. Reinicia el cliente si cambia la resolución. No se gestionan monitores independientes, huecos entre pantallas ni escalas distintas. No hay inicio automático ni gestión de reposo en Linux.
- El servidor envía códigos Mac. El cliente invierte la asignación predeterminada para un teclado XKB **evdev**. Así, Ctrl corresponde a Ctrl, Windows a Super y Alt derecho a la posición de AltGr. La distribución de Linux decide los caracteres. Si personalizas `modifiers` en Windows puede perderse la distinción entre teclas. Las teclas desconocidas se ignoran y la repetición depende de X11.
- Se contemplan tres botones, arrastre y rueda en ambos ejes (máximo 100 pasos por eje y mensaje). Al devolver el control, perder la conexión o cerrar normalmente se intenta soltar las teclas y botones enviados. Un cierre forzado puede impedirlo.

### Validación pendiente en Linux real

En una sesión X11 de prueba, verifica el acceso a XTEST, la geometría, los cruces de borde, clics y arrastre, la dirección de ambas ruedas, Ctrl+C, AltGr, flechas y repetición. Comprueba también descubrimiento, rechazo de clave incorrecta, reconexión y liberación al desconectar con una tecla o botón pulsado. Comprueba el rechazo de Wayland por separado.

Las siguientes pruebas usan datos en memoria y no requieren red, python-xlib ni un escritorio gráfico.

```sh
node --test test/linux.test.js test/keymap.test.js test/layout.test.js
python3 -B -m unittest discover -s test -p test_linux.py
```

## Cómo se usa

- Mueve el ratón por el borde **izquierdo** del monitor principal y el cursor aparece en la Mac. El teclado escribe en la Mac.
- Para volver, mueve el ratón por el borde **derecho** de la Mac.
- **Emergencia:** `Ctrl+Alt+F12` te devuelve a Windows siempre. Si la Mac se desconecta o el programa se cierra, Windows recupera el control solo.
- Mientras controlas la Mac, `Ctrl` funciona como `Cmd` (Ctrl+C copia, Ctrl+V pega). Esto se cambia en `"modifiers"`.
- El teclado funciona por posición física de las teclas. Pon la misma distribución (por ejemplo, Español) en la Mac.

## Inicio automático

Con esto ControlMause arranca solo al iniciar sesión, en segundo plano y sin ventanas. Si se cierra por un error, vuelve a arrancar solo.

| Comando | Qué hace |
| --- | --- |
| `npm run autostart` | Activa el inicio automático y lo arranca ya. |
| `npm run autostart:status` | Dice si está activado y corriendo, y muestra las últimas líneas del registro. |
| `npm run autostart:off` | Lo desactiva y lo detiene. |

- **Windows:** crea un acceso directo en la carpeta *Inicio* del usuario. Se ve en *Configuración → Aplicaciones → Inicio* como `ControlMause`. El registro queda en `%LOCALAPPDATA%\ControlMause\controlmause.log`.
- **Mac:** crea un agente de inicio (`~/Library/LaunchAgents/com.controlmause.client.plist`) y copia el programa a `~/Library/Application Support/ControlMause`. El registro queda en `~/Library/Logs/ControlMause/controlmause.log`.
  - En segundo plano el permiso de **Accesibilidad** es para `node`, no para Terminal. El comando muestra la ruta que hay que agregar.
  - Como usa una copia, cada vez que cambies `config.json` o hagas `git pull`, vuelve a correr `npm run autostart`.
- Con el inicio automático activo ya no hace falta `npm run server` ni `npm run client`. Si los corres igual, el servidor avisa que el puerto ya está en uso.

## Mac arriba o abajo

Pon `"macSide": "top"` en el `config.json` de la **Windows** y vuelve a correr `npm run autostart`. En la Mac no hay que cambiar nada.

- Subes el ratón por el borde de arriba de cualquier pantalla de Windows y apareces abajo en la Mac, a la misma altura horizontal. Para volver, baja por el borde de abajo de la Mac.
- En los 60 píxeles de cada esquina no se cambia de pantalla. Así puedes usar el botón de cerrar o los menús de arriba sin pasar a la Mac.
- `"bottom"` funciona igual, pero con la Mac abajo.

## Opciones de `config.json`

| Opción | Qué hace |
| --- | --- |
| `password` | Clave compartida (obligatoria, la misma en ambas). |
| `serverHost` | Solo en la Mac. `"auto"` (recomendado) busca la Windows en la red. Si pones una IP fija, se usa hasta que llegue el aviso de la Windows. |
| `discoveryPort` | Puerto UDP del aviso en la red, por defecto el siguiente al `port` (24811). |
| `port` | Puerto TCP, por defecto 24810. |
| `macSide` | Dónde está la Mac respecto a la Windows: `"left"`, `"right"`, `"top"` (arriba) o `"bottom"` (abajo). Se configura en la Windows. |
| `mouseSpeed` | Velocidad del cursor en la Mac (1 = igual). Prueba 0.6 si va muy rápido. |
| `scrollSpeed` / `invertScroll` | Velocidad y sentido de la rueda. |
| `edgeGraceMs` | Milisegundos después de entrar a la Mac en los que no se vuelve a Windows, para que el ratón no rebote al cruzar el borde (por defecto 400). Va en la Windows. |
| `keepMacAwake` | `true` (por defecto): la Mac no entra en reposo sola mientras ControlMause está abierto, aunque la Windows se apague o se reinicie, para que pueda volver a conectarse sola (la pantalla sí se apaga y se enciende al entrar con el ratón). `false` para que duerma normal. |
| `modifiers` | A qué tecla de Mac va cada modificador: `ctrl`, `win` y `alt` → `command`, `control` u `option`. |

## Cómo funciona

- `helpers/win-hook.ps1`: PowerShell con un poco de C# (lo compila Windows). Captura el teclado y el ratón con *hooks* de bajo nivel y los bloquea mientras controlas la Mac.
- `helpers/mac-inject.js`: JavaScript for Automation (viene con macOS). Crea eventos reales de ratón y teclado.
- `src/server.js` y `src/client.js`: Node.js. Se conectan por TCP y deciden cuándo cambiar de pantalla.
- `npm test`: pruebas automáticas que no necesitan Windows ni Mac.

## Red y seguridad

- **La Mac encuentra sola a la Windows.** Cada 2 segundos la Windows avisa en la red local "aquí estoy" (UDP, puerto 24811). El aviso lleva una marca sacada de tu clave, así que la Mac ignora otras Windows con ControlMause.
- El canal de control usa TLS 1.2 con clave compartida (PSK derivada con scrypt), sin certificados. Quien conoce la clave puede suplantar al servidor e inyectar entradas en la sesión. Protege el archivo de configuración.
- Los anuncios UDP viajan en claro. Su marca HMAC truncada es fija y se puede repetir. Sirve para filtrar anuncios y permite comprobar conjeturas sobre la clave. La autenticación del canal depende de TLS. Usa una red de confianza.
- Usa una clave larga: es lo único que protege la conexión.
- Si la Mac tiene el firewall activado, la primera vez preguntará si `node` puede recibir conexiones: pulsa **Permitir**.
- En redes de invitados o de hoteles, que suelen aislar a los equipos entre sí, la Mac no verá a la Windows.
- **Actualiza las dos a la vez.** Esta versión no se entiende con la anterior, porque la anterior no cifraba.

## Limitaciones conocidas

- Mientras controlas la Mac, el cursor de Windows queda quieto en el centro del monitor principal. Ocultarlo es parte del paso 2.
- Las teclas `Impr Pant` y `Pausa` no se envían.

## Próximos pasos

2. Mapa de pantallas para arrastrar, retardo o doble toque en el borde, y ocultar el cursor de Windows.
3. Portapapeles compartido (texto e imágenes), atajos para saltar de pantalla y bloquear el cursor en una pantalla.
4. App con Electron: icono en la barra, inicio automático, y reconexión.
