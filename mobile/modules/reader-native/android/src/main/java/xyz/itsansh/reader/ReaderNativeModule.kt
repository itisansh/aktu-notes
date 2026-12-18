package xyz.itsansh.reader

import android.content.ClipData
import android.content.Intent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.lang.reflect.Field
import java.lang.reflect.Modifier

class ReaderNativeModule : Module() {
  private var originalStatusVisible: Boolean? = null
  private var originalNavigationVisible = true
  private var originalBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT

  companion object {
    private const val PDF_VIEW_CLASS = "com.github.barteksc.pdfviewer.PDFView"
    private const val PDF_CONSTANTS_CLASS = "com.github.barteksc.pdfviewer.util.Constants"
    private const val PDF_CACHE_CONSTANTS_CLASS = "com.github.barteksc.pdfviewer.util.Constants\$Cache"
    private const val DEFAULT_PRELOAD_OFFSET_DP = 300
    private const val DEFAULT_CACHE_SIZE = 200
    private const val DEFAULT_THUMBNAILS_CACHE_SIZE = 36
  }

  private fun chatGptIntent() = Intent(Intent.ACTION_SEND).apply {
    type = "application/pdf"
    setPackage("com.openai.chatgpt")
  }

  private fun setNumericStaticField(className: String, fieldName: String, value: Int): Boolean {
    return runCatching {
      val clazz = Class.forName(className)
      val field = clazz.getDeclaredField(fieldName)
      if (!Modifier.isStatic(field.modifiers)) return@runCatching false
      field.isAccessible = true
      if (Modifier.isFinal(field.modifiers)) {
        runCatching {
          val modifiersField = Field::class.java.getDeclaredField("modifiers")
          modifiersField.isAccessible = true
          modifiersField.setInt(field, field.modifiers and Modifier.FINAL.inv())
        }
      }
      when (field.type) {
        Int::class.javaPrimitiveType -> field.setInt(null, value)
        Int::class.javaObjectType -> field.set(null, value)
        Float::class.javaPrimitiveType -> field.setFloat(null, value.toFloat())
        Float::class.javaObjectType -> field.set(null, value.toFloat())
        else -> return@runCatching false
      }
      true
    }.getOrDefault(false)
  }

  private fun applyPdfCacheConfig(
    preloadOffsetDp: Int = DEFAULT_PRELOAD_OFFSET_DP,
    cacheSize: Int = DEFAULT_CACHE_SIZE,
    thumbnailsCacheSize: Int = DEFAULT_THUMBNAILS_CACHE_SIZE
  ): Map<String, Boolean> {
    val preload = preloadOffsetDp.coerceIn(20, 600)
    val cache = cacheSize.coerceIn(60, 320)
    val thumbs = thumbnailsCacheSize.coerceIn(8, 64)
    return mapOf(
      "preloadOffset" to setNumericStaticField(PDF_CONSTANTS_CLASS, "PRELOAD_OFFSET", preload),
      "cacheSize" to setNumericStaticField(PDF_CACHE_CONSTANTS_CLASS, "CACHE_SIZE", cache),
      "thumbnailsCacheSize" to setNumericStaticField(PDF_CACHE_CONSTANTS_CLASS, "THUMBNAILS_CACHE_SIZE", thumbs)
    )
  }

  private fun applyNightModeRecursive(
    view: View,
    pdfViewClass: Class<*>,
    setNightModeMethod: java.lang.reflect.Method,
    enabled: Boolean
  ): Boolean {
    var applied = false
    if (pdfViewClass.isInstance(view)) {
      val ok = runCatching {
        setNightModeMethod.invoke(view, enabled)
        view.invalidate()
        true
      }.getOrDefault(false)
      if (ok) applied = true
    }
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        val child = view.getChildAt(index) ?: continue
        if (applyNightModeRecursive(child, pdfViewClass, setNightModeMethod, enabled)) {
          applied = true
        }
      }
    }
    return applied
  }

  override fun definition() = ModuleDefinition {
    Name("ReaderNative")

    OnCreate {
      applyPdfCacheConfig()
    }

    AsyncFunction("configurePdfCache") { preloadOffsetDp: Int, cacheSize: Int, thumbnailsCacheSize: Int ->
      applyPdfCacheConfig(preloadOffsetDp, cacheSize, thumbnailsCacheSize)
    }

    AsyncFunction("setPdfNightMode") { enabled: Boolean ->
      val decorView = appContext.currentActivity?.window?.decorView ?: return@AsyncFunction false
      val pdfViewClass = runCatching { Class.forName(PDF_VIEW_CLASS) }.getOrNull() ?: return@AsyncFunction false
      val setNightModeMethod = runCatching {
        pdfViewClass.getMethod("setNightMode", Boolean::class.javaPrimitiveType)
      }.getOrNull() ?: return@AsyncFunction false
      applyNightModeRecursive(decorView, pdfViewClass, setNightModeMethod, enabled)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setKeepScreenOn") { enabled: Boolean ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      if (enabled) {
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("canSharePdfWithChatGpt") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      chatGptIntent().resolveActivity(context.packageManager) != null
    }

    AsyncFunction("sharePdfWithChatGpt") { path: String ->
      val context = requireNotNull(appContext.reactContext)
      val activity = requireNotNull(appContext.currentActivity)
      val root = File(context.cacheDir, "aktu-pyq-exports").canonicalFile
      val file = File(path).canonicalFile
      require(file.path.startsWith(root.path + File.separator) && file.isFile && file.extension == "pdf") {
        "Question paper unavailable"
      }
      val intent = chatGptIntent()
      check(intent.resolveActivity(context.packageManager) != null) { "ChatGPT cannot receive PDFs on this device" }
      val uri = FileProvider.getUriForFile(context, context.packageName + ".reader-files", file)
      intent.putExtra(Intent.EXTRA_STREAM, uri)
      intent.clipData = ClipData.newUri(context.contentResolver, file.name, uri)
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      activity.startActivity(intent)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setFullscreen") { enabled: Boolean ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      if (enabled) {
        if (originalStatusVisible == null) {
          val insets = ViewCompat.getRootWindowInsets(window.decorView)
          originalStatusVisible = insets?.isVisible(WindowInsetsCompat.Type.statusBars()) ?: true
          originalNavigationVisible = insets?.isVisible(WindowInsetsCompat.Type.navigationBars()) ?: true
          originalBehavior = controller.systemBarsBehavior
        }
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
      } else if (originalStatusVisible != null) {
        if (originalStatusVisible == true) controller.show(WindowInsetsCompat.Type.statusBars())
        else controller.hide(WindowInsetsCompat.Type.statusBars())
        if (originalNavigationVisible) controller.show(WindowInsetsCompat.Type.navigationBars())
        else controller.hide(WindowInsetsCompat.Type.navigationBars())
        controller.systemBarsBehavior = originalBehavior
        originalStatusVisible = null
      }
    }.runOnQueue(Queues.MAIN)
  }
}
