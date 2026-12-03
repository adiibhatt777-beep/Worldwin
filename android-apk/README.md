# WORLDWIN Hardened Android APK Wrapper

This directory contains the hardened Android release wrapper for **WORLDWIN**, configured to prevent source extraction, cloning, repacking, MITM traffic interception, and debugging.

## Security Safeguards Included
- **R8 / ProGuard Obfuscation**: Aggressive class/package flattening, `SourceFile` renaming, and `Log.*` removal (`proguard-rules.pro`).
- **Anti-Tamper & Anti-Debug**: Blocks `FLAG_DEBUGGABLE`, active debuggers, and APK re-signing (`verifyReleaseIntegrity()` + optional `EXPECTED_CERT_SHA256` pinning).
- **Screen Capture Block**: Enforces `WindowManager.LayoutParams.FLAG_SECURE` to block screenshots and screen recording.
- **No Cleartext / No Proxy Certs**: `network_security_config.xml` restricts connections to HTTPS with system CAs only (rejects user-installed MITM certs) and `onReceivedSslError` cancels immediately.
- **No Backup / No ADB WebView Inspection**: `allowBackup="false"`, strict `data_extraction_rules.xml`, and `WebView.setWebContentsDebuggingEnabled(false)`.

## Build Signed Release APK
1. Open `/android-apk` in **Android Studio** (or set up Android SDK + Gradle CLI).
2. Generate your release keystore:
   ```bash
   keytool -genkey -v -keystore worldwin-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias worldwin
   ```
3. Copy your SHA-256 fingerprint into `public/.well-known/assetlinks.json` and `BuildConfig.EXPECTED_CERT_SHA256` in `app/build.gradle.kts`.
4. Build the signed release APK:
   ```bash
   ./gradlew assembleRelease
   ```
   Output APK: `app/build/outputs/apk/release/app-release.apk`.
