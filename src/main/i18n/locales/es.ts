/**
 * Spanish catalog for the Electron MAIN process chrome (tray, menu, thumbar,
 * updater notifications, About dialog). Typed against `MainCatalog` — a missing
 * or extra key versus `en.ts` does not compile.
 *
 * Language decisions (flagged for review):
 * - Neutral Latin-American Spanish with "tú" register, mirroring the es ui
 *   bundle's voice; nav terms match the SSOT bundle where an equivalent exists
 *   (Ajustes = settings).
 * - Brand kept verbatim: 'Phlix' (tray.tooltip — brand-only since
 *   M-WINDOWS-02 retired the client-as-server misname) and 'Phlix for
 *   Windows' (about.message, boot.tooOldMessage — S-windows-21 elected
 *   posture: verbatim in EVERY string, no localized 'for' connector).
 *   The server product name survives only where it actually names the
 *   server (boot.tooOldDetail).
 * - Thumbar seconds use es typography '5 s' (space before unit).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { MainCatalog } from '../index';

export const es = {
  tray: {
    show: 'Mostrar Phlix',
    playPause: 'Reproducir/Pausa',
    stop: 'Detener',
    minimizeToTray: 'Minimizar a la bandeja',
    quit: 'Salir',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — reproduciendo'
  },
  menu: {
    file: 'Archivo',
    settings: 'Ajustes',
    playback: 'Reproducción',
    playPause: 'Reproducir/Pausa',
    stop: 'Detener',
    rewind: 'Retroceder 5 s',
    fastForward: 'Avanzar 5 s',
    fullscreen: 'Pantalla completa',
    view: 'Ver',
    help: 'Ayuda',
    about: 'Acerca de Phlix',
    checkForUpdates: 'Buscar actualizaciones',
    installUpdate: 'Reiniciar para instalar Phlix {version}',
    notifications: 'Notificaciones',
    keyboardShortcutsHint: 'Atajos: Espacio, ←, → (fuera del reproductor)'
  },
  thumbar: {
    previous: 'Retroceder 5 s',
    play: 'Reproducir',
    pause: 'Pausa',
    next: 'Avanzar 5 s'
  },
  updater: {
    availableTitle: 'Actualización disponible',
    availableBody: 'Phlix {version} está disponible. Haz clic para descargar.',
    availableDialogBody: 'Phlix {version} está disponible.',
    downloadButton: 'Descargar',
    laterButton: 'Más tarde',
    notAvailableTitle: 'Ya tienes la última versión',
    notAvailableBody: 'Phlix {version} ya es la última versión.',
    checkFailedTitle: 'Error al buscar actualizaciones',
    checkFailedBody: 'Phlix no pudo buscar actualizaciones en este momento. Inténtalo de nuevo más tarde.',
    storeManagedTitle: 'Las actualizaciones las gestiona Microsoft Store',
    storeManagedBody: 'Phlix se instaló desde Microsoft Store, así que la tienda envía las actualizaciones automáticamente. Abre la aplicación de la tienda para comprobar si hay actualizaciones.',
    readyTitle: 'Actualización lista',
    readyBody: 'Phlix {version} se ha descargado. Reinicia para aplicar.'
  },
  about: {
    title: 'Acerca de Phlix',
    message: 'Phlix for Windows',
    detail: 'Versión {version}\n\nUn cliente de medios gratuito para tu servidor Phlix.'
  },
  boot: {
    tooOldTitle: 'Versión del servidor demasiado antigua',
    tooOldMessage: 'El servidor Phlix al que se conectó esta aplicación es demasiado antiguo para esta versión de Phlix for Windows.',
    tooOldDetail: 'Versión del servidor: {serverVersion}\nMínimo requerido: {minimumVersion}\n\nPide al propietario del servidor que actualice Phlix Media Server. Tras la actualización, la aplicación lo detectará en la siguiente comprobación, sin reiniciar.',
    unknownVersion: 'desconocida'
  },
  deeplink: {
    failedTitle: 'No se pudo abrir el enlace',
    failedMessage: 'Phlix recibió un enlace que no pudo abrir. Comprueba su origen e inténtalo de nuevo.',
    confirmTitle: '¿Abrir este enlace?',
    confirmMessage: '¿Abrir este enlace de Phlix?',
    confirmAccept: 'Abrir enlace',
    confirmReject: 'Cancelar'
  },
  crash: {
    title: 'Algo ha ido mal',
    message: 'La ventana de Phlix ha dejado de responder. Recarga para recuperar tu sesión.',
    reload: 'Recargar ventana',
    dismiss: 'Descartar',
    stalledTitle: 'La ventana no responde',
    stalledBody: 'La ventana de Phlix ha dejado de responder. Si no se recupera, Phlix te preguntará si quieres recargarla.'
  },
  net: {
    tlsTitle: 'Conexión no confiable',
    tlsBody: 'Se ha rechazado una conexión segura con {url} porque su certificado no se pudo verificar.',
    loadTitle: 'No se pudo cargar la página',
    loadBody: 'Phlix no pudo cargar {url}.',
    hubTitle: 'Esta dirección es un Phlix Hub',
    hubBody: 'El modo hub aún no está disponible en el escritorio. Introduce en su lugar la dirección de tu servidor Phlix.',
    downloadTitle: 'Descarga bloqueada',
    downloadBody: 'Phlix canceló una descarga de {url} porque esa dirección no pertenece a ninguno de tus servidores.'
  },
  appError: {
    forbiddenTitle: 'Acceso no permitido',
    forbiddenDetail: 'Esta dirección está fuera de la aplicación Phlix.',
    unavailableTitle: 'Página no disponible',
    unavailableDetail: 'El renderizador empaquetado no pudo suministrar esta dirección.',
    unreadableTitle: 'No se puede leer el renderizador',
    unreadableDetail: 'Phlix no pudo leer los archivos de interfaz instalados. Recargar puede ayudar; si no, reinstala la aplicación.',
    reloadLink: 'Recargar Phlix'
  },
  // S-win-022 (windows-027): foreign-document chrome label; {origin} stays
  // unlocalized (network evidence, never translated).
  chrome: {
    externalPage: 'Phlix — página externa: {origin}'
  }
} satisfies MainCatalog;
