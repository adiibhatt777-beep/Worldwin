package com.worldwin.app

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Debug
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import java.security.MessageDigest

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private val allowedHosts = setOf(
        "worldwin-447.ai.studio",
        "worldwin447.com",
        "www.worldwin447.com",
        "worldwin447.pk",
        "www.worldwin447.pk",
        "worldwin447.vercel.app",
        "accounts.google.com",
        "apis.google.com"
    )

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Block screenshots, screen recording, and task-switcher previews
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )

        if (!verifyReleaseIntegrity()) {
            finishAffinity()
            return
        }

        // Never expose WebView DOM/JS inspector over USB/ADB
        WebView.setWebContentsDebuggingEnabled(false)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.setSupportMultipleWindows(false)

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return true
                    val scheme = uri.scheme?.lowercase() ?: return true
                    val host = uri.host?.lowercase() ?: return true
                    if (scheme != "https") return true
                    if (isAllowedHost(host)) return false

                    // Open external payment/help links safely outside locked container
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }

                override fun onReceivedSslError(
                    view: WebView?,
                    handler: SslErrorHandler?,
                    error: SslError?
                ) {
                    // Fail closed on invalid certificates (anti-MITM)
                    handler?.cancel()
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    val originHost = request?.origin?.host?.lowercase() ?: ""
                    if (isAllowedHost(originHost)) {
                        request?.grant(request.resources)
                    } else {
                        request?.deny()
                    }
                }
            }
        }

        setContentView(webView)
        webView.loadUrl(BuildConfig.PRIMARY_URL)
    }

    private fun isAllowedHost(host: String): Boolean {
        if (allowedHosts.contains(host)) return true
        return host.endsWith(".ai.studio") ||
            host.endsWith(".firebaseapp.com") ||
            host.endsWith(".google.com")
    }

    private fun verifyReleaseIntegrity(): Boolean {
        val isRelease = !BuildConfig.DEBUG
        if (isRelease) {
            if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) return false
            if (Debug.isDebuggerConnected() || Debug.waitingForDebugger()) return false

            val expectedHash = BuildConfig.EXPECTED_CERT_SHA256.trim()
            if (expectedHash.isNotEmpty() && !matchesSigningCert(expectedHash)) {
                return false
            }
        }
        return true
    }

    @Suppress("DEPRECATION")
    private fun matchesSigningCert(expectedHex: String): Boolean {
        return try {
            val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = packageManager.getPackageInfo(
                    packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES
                )
                info.signingInfo?.apkContentsSigners ?: emptyArray()
            } else {
                packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
                    ?: emptyArray()
            }
            val digest = MessageDigest.getInstance("SHA-256")
            signatures.any { sig ->
                val hash = digest.digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
                hash.equals(expectedHex.replace(":", ""), ignoreCase = true)
            }
        } catch (_: Exception) {
            false
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
