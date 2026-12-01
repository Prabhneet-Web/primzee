package com.primzee.primzee

import android.Manifest
import android.content.pm.PackageManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/** The try-on's camera: the app must hold the OS permission before its WebView can pass it on. Asked only when
 * the shopper opens the try-on ("primzee/camera" ask → true when granted). */
class MainActivity : FlutterActivity() {
    private var waiting: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "primzee/camera").setMethodCallHandler { call, result ->
            if (call.method != "ask") return@setMethodCallHandler result.notImplemented()
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) return@setMethodCallHandler result.success(true)
            waiting = result
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 7)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 7) return
        waiting?.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
        waiting = null
    }
}
