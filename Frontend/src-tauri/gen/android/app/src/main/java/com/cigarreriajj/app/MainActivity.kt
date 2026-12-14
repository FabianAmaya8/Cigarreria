package com.cigarreriajj.app

import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
    private var webViewApp: WebView? = null
    private var vigilanteRed: ConnectivityManager.NetworkCallback? = null
    private var actualizarRed: (() -> Unit)? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        // Barras del sistema transparentes con iconos claros (el tema principal de la app es oscuro).
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)

        // Fondo visible detrás de las barras: el mismo de la app (PWA_BACKGROUND_COLOR en vite.config.js).
        window.decorView.setBackgroundColor(Color.parseColor("#151214"))

        // Con edge-to-edge la WebView se dibuja bajo la barra de estado, la de navegación y el teclado.
        // Se reserva ese espacio como relleno para que el contenido no quede tapado.
        val contenido = findViewById<View>(android.R.id.content)
        ViewCompat.setOnApplyWindowInsetsListener(contenido) { vista, insets ->
            val barras = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val teclado = insets.getInsets(WindowInsetsCompat.Type.ime())
            vista.setPadding(barras.left, barras.top, barras.right, maxOf(barras.bottom, teclado.bottom))
            WindowInsetsCompat.CONSUMED
        }
    }

    // La WebView de Android no detecta por sí sola los cambios de red: navigator.onLine sigue en
    // true en modo avión y no llegan los eventos offline/online. Se le informa desde aquí para que
    // la app muestre el aviso de «sin conexión» al momento (PLAN_OFFLINE.md, fases A3 y A4).
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        webViewApp = webView
        vigilarRed()
    }

    // Hay red si alguna red física (wifi, datos, cable) está conectada. No basta con la red activa de
    // la app: con una VPN como Tailscale, la red activa es la VPN, que sigue figurando «con Internet»
    // aunque no quede ninguna red física debajo (p. ej. en modo avión). No se exige que Android haya
    // validado la salida a Internet: el servidor puede estar en la red local del negocio.
    @Suppress("DEPRECATION")
    private fun hayRed(cm: ConnectivityManager): Boolean =
        cm.allNetworks.any { red ->
            val capacidades = cm.getNetworkCapabilities(red) ?: return@any false
            !capacidades.hasTransport(NetworkCapabilities.TRANSPORT_VPN) &&
                cm.getNetworkInfo(red)?.isConnected == true
        }

    private fun vigilarRed() {
        if (vigilanteRed != null) return
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val actualizar = {
            val disponible = hayRed(cm)
            runOnUiThread { webViewApp?.setNetworkAvailable(disponible) }
        }
        actualizarRed = actualizar
        val vigilante = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = actualizar()
            override fun onLost(network: Network) {
                actualizar()
                // La red perdida puede seguir en la lista un momento: se vuelve a comprobar.
                webViewApp?.postDelayed({ actualizar() }, 1500)
            }
            override fun onCapabilitiesChanged(network: Network, capacidades: NetworkCapabilities) = actualizar()
        }
        try {
            // Redes físicas (la solicitud excluye las VPN por defecto).
            val solicitud = NetworkRequest.Builder()
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            cm.registerNetworkCallback(solicitud, vigilante)
            vigilanteRed = vigilante
        } catch (error: Exception) {
            // Sin el vigilante la app sigue funcionando: detecta la desconexión al fallar una petición.
        }
        actualizar()
        // Lo que se informa antes de que cargue la página se pierde (al abrir la app en modo avión
        // navigator.onLine quedaba en true): se repite cuando la página ya está cargada.
        webViewApp?.postDelayed({ actualizar() }, 1500)
        webViewApp?.postDelayed({ actualizar() }, 5000)
    }

    // Al volver a la app se informa el estado actual por si cambió mientras estaba en segundo plano.
    override fun onResume() {
        super.onResume()
        actualizarRed?.invoke()
    }

    override fun onDestroy() {
        vigilanteRed?.let { vigilante ->
            try {
                getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(vigilante)
            } catch (error: Exception) {
                // Ya no estaba registrado.
            }
        }
        vigilanteRed = null
        actualizarRed = null
        webViewApp = null
        super.onDestroy()
    }
}
