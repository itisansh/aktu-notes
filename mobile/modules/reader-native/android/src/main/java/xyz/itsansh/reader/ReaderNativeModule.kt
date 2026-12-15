package xyz.itsansh.reader

import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ReaderNativeModule : Module() {
  private var originalStatusVisible: Boolean? = null
  private var originalNavigationVisible = true
  private var originalBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT

  private fun chatGptIntent() = Intent(Intent.ACTION_SEND).apply {
    type = "application/pdf"
    setPackage("com.openai.chatgpt")
  }

  override fun definition() = ModuleDefinition {
    Name("ReaderNative")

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
