package com.chakkun1121.himotoku

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

class MainActivity : TauriActivity() {
    private var browser: WebView? = null
    private val reader = Executors.newSingleThreadExecutor()
    private var pending = emptyList<Uri>()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        receive(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        receive(intent)
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        browser = webView
        deliver()
    }

    @Suppress("DEPRECATION")
    private fun receive(intent: Intent) {
        val items = when (intent.action) {
            Intent.ACTION_VIEW -> listOfNotNull(intent.data)
            Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
            else -> return
        }
        pending = items.filter { it.scheme == "content" && it.authority != "$packageName.fileprovider" }
        deliver()
    }

    // The WebView may still be loading when the file manager launches us.
    private fun deliver() {
        val view = browser ?: return
        if (pending.isEmpty()) return
        view.evaluateJavascript("window.himotokuReady === true") { ready ->
            if (browser !== view || pending.isEmpty()) return@evaluateJavascript
            val origin = Uri.parse(view.url ?: "")
            if (ready != "true" || origin.host != "tauri.localhost" || origin.scheme !in listOf("http","https")) {
                view.postDelayed({ deliver() }, 150)
                return@evaluateJavascript
            }
            val files = pending
            pending = emptyList()
            val ports = view.createWebMessageChannel()
            val ack = Semaphore(0)
            ports[0].setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                override fun onMessage(port: WebMessagePort, message: WebMessage) { ack.release() }
            })
            view.postWebMessage(WebMessage("himotoku-files", arrayOf(ports[1])),
                Uri.parse("${origin.scheme}://tauri.localhost"))
            reader.execute {
                // Bound the amount queued in the WebView when reading large scans.
                fun send(data: String) {
                    view.post { ports[0].postMessage(WebMessage(data)) }
                    check(ack.tryAcquire(60, TimeUnit.SECONDS))
                }
                try {
                    val buffer = ByteArray(256 * 1024)
                    for (uri in files) {
                        val type = contentResolver.getType(uri) ?: "image/*"
                        require(type.startsWith("image/"))
                        val name = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME),
                            null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
                        requireNotNull(contentResolver.openInputStream(uri)).use { input ->
                            send(JSONObject().put("name", name ?: "画像").put("type", type).toString())
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                send(Base64.encodeToString(buffer, 0, count, Base64.NO_WRAP))
                            }
                            send("file-end")
                        }
                    }
                    send("done")
                } catch (_: Exception) {
                    view.post { ports[0].postMessage(WebMessage("error")) }
                } finally {
                    view.post { ports[0].close() }
                }
            }
        }
    }

    override fun onDestroy() {
        browser = null
        reader.shutdownNow()
        super.onDestroy()
    }
}
