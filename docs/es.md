# Ruckus Unleashed

Siga su Wi-Fi Ruckus Unleashed en Gladys: quién está en casa (los teléfonos en el Wi-Fi), el estado
de cada punto de acceso, los clientes por punto de acceso y por WLAN, y el Wi-Fi de invitados, que
una escena o un botón del panel puede activar o desactivar. Todo se queda en su red local: la
integración habla con el maestro Unleashed como lo hace su interfaz web.

> **Desarrollada sin el hardware: sus comentarios son bienvenidos.** La integración sigue la API
> que usa la integración de Home Assistant (biblioteca aioruckus) y se prueba contra una
> simulación fiel de un controlador Unleashed, no contra uno real. Si algo parece incorrecto, abra
> una issue en GitHub con los registros (`LOG_LEVEL=debug`).

Sin relación con Ruckus ni CommScope.

## Lo que obtiene

- **Puntos de acceso**: un dispositivo por AP, con **En línea** y **Clientes Wi-Fi**.
- **WLAN**: un dispositivo por WLAN (red Wi-Fi), con sus **Clientes Wi-Fi** y si está
  **Activada**.
- **Presencia**: cada teléfono que añada se convierte en un sensor de presencia, con un retardo de
  salida.
- **Disparadores de escena**: un cliente Wi-Fi llegado o ido, un punto de acceso fuera de línea.
- **Acción de escena** y **widget** para activar o desactivar el Wi-Fi de invitados (desactivado
  por defecto).

## Requisitos

- **Ruckus Unleashed** (cualquier firmware 200.x reciente) o un **ZoneDirector**. **SmartZone** y
  **RUCKUS One** usan otra API y no son compatibles.
- Una cuenta de administrador del controlador. Cree una dedicada si puede: la integración la usa
  para volver a conectarse cada vez que caduca la sesión.
- Gladys 5.1 o posterior.

## Configuración

Instale la integración (Integraciones → Instalar desde GitHub, dirección
`https://github.com/guim31/gladys-ruckus`) y rellene su pestaña **Configuración**:

| Ajuste                                 | Qué introducir                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| Dirección del controlador              | Dirección IP o nombre del maestro Unleashed (un AP miembro también sirve)       |
| Usuario, Contraseña                    | La cuenta de administrador                                                      |
| Ofrecer los clientes Wi-Fi             | Activado: los clientes en línea aparecen en la pestaña Descubrir                |
| Retardo de salida                      | Minutos de ausencia antes de que un teléfono se considere fuera (5 por defecto) |
| Intervalo de actualización             | De 30 segundos a 5 minutos (1 minuto por defecto)                               |
| Permitir activar y desactivar las WLAN | Desactivado por defecto: necesario para la acción, la escena y el botón         |
| Idioma de los nombres de las funciones | Se fija al añadir un dispositivo                                                |

Pulse después **Probar la conexión**: la respuesta indica el nombre y la versión del controlador y
lo que ha encontrado. Añada los dispositivos que desee desde la pestaña **Descubrir**.

El certificado del controlador no se comprueba: cada Unleashed viene con un certificado
autofirmado, y el controlador está en su red local.

## Dispositivos

| Dispositivo     | Funciones                | Notas                                                                |
| --------------- | ------------------------ | -------------------------------------------------------------------- |
| Punto de acceso | En línea, Clientes Wi-Fi | Sin número de clientes mientras el AP está fuera de línea            |
| WLAN            | Clientes Wi-Fi, Activada | Lleva el nombre de su SSID; una WLAN de invitados lo indica (modelo) |
| Cliente Wi-Fi   | Presencia                | Presente hasta una ausencia más larga que el retardo                 |

Un teléfono en reposo profundo deja el Wi-Fi unos minutos: aumente el retardo de salida si un
teléfono «se va» cuando sigue en casa. Cuando el controlador no responde, nadie se considera fuera. Los teléfonos usan por defecto una dirección Wi-Fi privada (MAC aleatoria): desactívela para su red en los teléfonos que desee seguir («Dirección Wi-Fi privada» en iOS, «Usar MAC del dispositivo» en Android); si no, su dirección cambia y el sensor de presencia deja de funcionar.

## Acciones

- **Probar la conexión**: vuelve a conectarse y lee la red.
- **Activar o desactivar una WLAN**: indique el nombre de la WLAN o su SSID, o déjelo vacío para
  todas las WLAN de invitados. Necesita **Permitir activar y desactivar las WLAN**; desactivar una
  WLAN desconecta todos sus dispositivos, incluido su propio teléfono si la usa.

## Escenas

| Disparador                     | Filtros         | Variables                              |
| ------------------------------ | --------------- | -------------------------------------- |
| Cliente Wi-Fi llegado          | Cliente, SSID   | Nombre, MAC, SSID, punto de acceso, IP |
| Cliente Wi-Fi ido              | Cliente         | Nombre, MAC                            |
| Punto de acceso fuera de línea | Punto de acceso | Punto de acceso, modelo, MAC           |

Los disparadores de llegada y salida solo vigilan los clientes añadidos a Gladys y respetan el
retardo de salida. Ejemplo: «A medianoche, si no queda ningún cliente en el Wi-Fi de invitados,
desactivarlo» con la acción de escena **Activar o desactivar una WLAN**.

## Panel

El widget **Wi-Fi Ruckus** muestra los clientes Wi-Fi, los puntos de acceso en línea, los
invitados, el estado de cada WLAN y los puntos de acceso fuera de línea. Con **Permitir activar y
desactivar las WLAN**, un botón activa o desactiva el Wi-Fi de invitados (con confirmación). Sus ajustes ocultan los invitados, la lista de WLAN, los puntos de acceso fuera de línea o el botón.

## Límites

- Los clientes por cable no se muestran: Unleashed solo informa de los del Wi-Fi.
- Un solo controlador por integración.
- La integración hace tres lecturas por actualización (puntos de acceso, clientes, WLAN) y mantiene
  una sesión de administrador abierta.

## Solución de problemas

- **Usuario o contraseña rechazados**: compruébelos en la interfaz web de Unleashed.
- **No responde como un Ruckus Unleashed o ZoneDirector**: compruebe la dirección; SmartZone no es
  compatible.
- **Controlador de reserva**: un par de ZoneDirector; use la dirección indicada en el mensaje.
- **Reconstruyendo su red**: Unleashed está eligiendo un nuevo maestro o está en su asistente de
  instalación; la integración lo vuelve a intentar sola.
