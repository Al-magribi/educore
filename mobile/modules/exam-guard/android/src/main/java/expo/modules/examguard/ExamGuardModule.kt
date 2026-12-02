package expo.modules.examguard

import android.app.Activity
import android.os.Build
import android.view.ViewTreeObserver
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANGE_EVENT = "onChange"

/**
 * Penjaga layar ujian CBT (mobile/docs/RANCANGAN.md §4.7).
 *
 * AppState React Native tidak melihat jendela lain yang menutupi aplikasi
 * (chat bubble, jendela mengambang, panel notifikasi) dan tetap "active" saat
 * split screen. Modul ini melaporkan fokus jendela Activity dan mode
 * multi-window lewat event "onChange" { focused, multiWindow }.
 */
class ExamGuardModule : Module() {
  private var observedActivity: Activity? = null
  private var focusListener: ViewTreeObserver.OnWindowFocusChangeListener? = null
  private var layoutListener: ViewTreeObserver.OnGlobalLayoutListener? = null
  private var observing = false
  private var lastFocused: Boolean? = null
  private var lastMultiWindow: Boolean? = null

  private fun isMultiWindow(activity: Activity?): Boolean =
    activity != null &&
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
      activity.isInMultiWindowMode

  private fun stateOf(activity: Activity?): Map<String, Boolean> = mapOf(
    "focused" to (activity?.hasWindowFocus() ?: false),
    "multiWindow" to isMultiWindow(activity),
  )

  private fun emitIfChanged(activity: Activity) {
    val focused = activity.hasWindowFocus()
    val multiWindow = isMultiWindow(activity)
    if (focused == lastFocused && multiWindow == lastMultiWindow) return
    lastFocused = focused
    lastMultiWindow = multiWindow
    sendEvent(CHANGE_EVENT, mapOf("focused" to focused, "multiWindow" to multiWindow))
  }

  private fun attach() {
    val activity = appContext.currentActivity ?: return
    if (observedActivity === activity && focusListener != null) return
    detach()
    val observer = activity.window.decorView.viewTreeObserver
    if (!observer.isAlive) return
    // Fokus jendela: hilang saat panel notifikasi, dialog sistem, bubble, atau
    // jendela lain ada di depan aplikasi.
    val onFocus = ViewTreeObserver.OnWindowFocusChangeListener { emitIfChanged(activity) }
    // Ukuran jendela berubah saat masuk/keluar split screen.
    val onLayout = ViewTreeObserver.OnGlobalLayoutListener { emitIfChanged(activity) }
    observer.addOnWindowFocusChangeListener(onFocus)
    observer.addOnGlobalLayoutListener(onLayout)
    observedActivity = activity
    focusListener = onFocus
    layoutListener = onLayout
    emitIfChanged(activity)
  }

  private fun detach() {
    val observer = observedActivity?.window?.decorView?.viewTreeObserver
    if (observer != null && observer.isAlive) {
      focusListener?.let { observer.removeOnWindowFocusChangeListener(it) }
      layoutListener?.let { observer.removeOnGlobalLayoutListener(it) }
    }
    observedActivity = null
    focusListener = null
    layoutListener = null
    lastFocused = null
    lastMultiWindow = null
  }

  private fun onUiThread(block: () -> Unit) {
    val activity = appContext.currentActivity
    if (activity != null) activity.runOnUiThread(block) else block()
  }

  override fun definition() = ModuleDefinition {
    Name("ExamGuard")

    Events(CHANGE_EVENT)

    Function("getState") {
      stateOf(appContext.currentActivity)
    }

    OnStartObserving(CHANGE_EVENT) {
      observing = true
      onUiThread { attach() }
    }

    OnStopObserving(CHANGE_EVENT) {
      observing = false
      onUiThread { detach() }
    }

    // ViewTreeObserver bisa diganti saat Activity dibuat ulang; pasang lagi.
    OnActivityEntersForeground {
      if (observing) onUiThread { attach() }
    }

    OnDestroy {
      onUiThread { detach() }
    }
  }
}
