import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

const CLAVE = 'silpancheria.urlQR'

function urlInicial(): string {
  try {
    const guardada = localStorage.getItem(CLAVE)
    if (guardada) return guardada
  } catch {
    /* sin almacenamiento */
  }
  const { protocol, hostname, port } = window.location
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  // En localhost el QR no sirve a las tablets: se sugiere la IP de la red (ver la salida de `npm run dev`).
  return local ? `${protocol}//192.168.0.10${port ? `:${port}` : ''}` : window.location.origin
}

/** QR con la URL de la app para que las tablets de Mesero, Cocina y Barra entren rápido. */
export function QRConexion() {
  const [url, setUrl] = useState(urlInicial)
  const esLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname)

  function cambiar(v: string) {
    setUrl(v)
    try {
      localStorage.setItem(CLAVE, v)
    } catch {
      /* sin almacenamiento */
    }
  }

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
      <div className="rounded-xl bg-white p-3 ring-1 ring-linea">
        <QRCodeSVG value={url} size={168} fgColor="#2a1215" />
      </div>
      <div className="w-full min-w-0 flex-1 text-sm">
        <div className="mb-1 font-semibold">Escanea para conectar otro dispositivo</div>
        <p className="mb-2 text-xs text-gris">Todos los dispositivos deben estar en la misma red (hotspot).</p>
        <input
          value={url}
          onChange={(e) => cambiar(e.target.value)}
          className="w-full rounded-lg border border-linea px-2 py-1.5 font-mono text-xs"
          aria-label="URL de la app"
        />
        {esLocal && (
          <p className="mt-1 text-xs text-amber-800">
            Abriste la app en localhost: escribe la dirección «Network» que muestra <code>npm run dev</code>.
          </p>
        )}
      </div>
    </div>
  )
}
