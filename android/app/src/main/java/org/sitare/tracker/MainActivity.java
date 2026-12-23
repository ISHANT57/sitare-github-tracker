package org.sitare.tracker;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * The tracker web app in a full-screen WebView: tracker pages and GitHub
 * sign-in stay in the app, every other link opens in the browser.
 */
public class MainActivity extends Activity {

    private static final String HOME = BuildConfig.TRACKER_URL + "/dashboard";
    private static final String TRACKER_HOST = Uri.parse(BuildConfig.TRACKER_URL).getHost();
    /** After this long without a first page, explain the free-tier cold start. */
    private static final long WAKE_HINT_MS = 4000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private ProgressBar progress;
    private View overlay;
    private TextView overlayTitle;
    private TextView overlayBody;
    private View spinner;
    private Button retry;
    private boolean firstPageShown = false;
    private boolean mainFrameFailed = false;

    private final Runnable wakeHint = () -> {
        if (!firstPageShown && !mainFrameFailed) overlayBody.setText(R.string.waking);
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        web = findViewById(R.id.web);
        progress = findViewById(R.id.progress);
        overlay = findViewById(R.id.overlay);
        overlayTitle = findViewById(R.id.overlayTitle);
        overlayBody = findViewById(R.id.overlayBody);
        spinner = findViewById(R.id.spinner);
        retry = findViewById(R.id.retry);
        retry.setOnClickListener(v -> reload());

        setUpSystemBars(findViewById(R.id.root));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " SitareTrackerAndroid/" + BuildConfig.VERSION_NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new Bridge(), "SitareAndroid");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p >= 100 ? View.GONE : View.VISIBLE);
            }
        });
        web.setWebViewClient(new Client());

        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) {
            showPage();
        } else {
            load(startUrl(getIntent()));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri data = intent.getData();
        if (data != null && isTracker(data)) load(data.toString());
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // keep the sign-in across restarts
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    // ---- loading and the overlay ------------------------------------------------

    private String startUrl(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        return data != null && isTracker(data) ? data.toString() : HOME;
    }

    private void load(String url) {
        mainFrameFailed = false;
        if (!firstPageShown) {
            showLoading();
            main.removeCallbacks(wakeHint);
            main.postDelayed(wakeHint, WAKE_HINT_MS);
        }
        web.loadUrl(url);
    }

    private void reload() {
        String current = web.getUrl();
        firstPageShown = false;
        load(current != null && !current.startsWith("about:") ? current : HOME);
    }

    private void showLoading() {
        overlay.setVisibility(View.VISIBLE);
        overlayTitle.setText(R.string.app_name);
        overlayBody.setText(R.string.loading);
        spinner.setVisibility(View.VISIBLE);
        retry.setVisibility(View.GONE);
    }

    private void showPage() {
        firstPageShown = true;
        main.removeCallbacks(wakeHint);
        overlay.setVisibility(View.GONE);
    }

    private void showOffline() {
        main.removeCallbacks(wakeHint);
        overlay.setVisibility(View.VISIBLE);
        overlayTitle.setText(R.string.offline_title);
        overlayBody.setText(R.string.offline_body);
        spinner.setVisibility(View.GONE);
        retry.setVisibility(View.VISIBLE);
    }

    // ---- navigation rules -------------------------------------------------------

    private static boolean isTracker(Uri uri) {
        return "https".equals(uri.getScheme()) && TRACKER_HOST != null && TRACKER_HOST.equalsIgnoreCase(uri.getHost());
    }

    /** GitHub's sign-in and OAuth consent pages, which must stay in the app to keep the session cookie. */
    private static boolean isGitHubSignIn(Uri uri) {
        String path = uri.getPath() == null ? "" : uri.getPath();
        return "https".equals(uri.getScheme()) && "github.com".equalsIgnoreCase(uri.getHost())
                && (path.startsWith("/login") || path.startsWith("/session") || path.startsWith("/sessions"));
    }

    private void openExternally(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isTracker(uri) || isGitHubSignIn(uri)) return false;
            openExternally(uri);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            progress.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!mainFrameFailed) showPage();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                mainFrameFailed = true;
                showOffline();
            }
        }
    }

    // ---- system bars ------------------------------------------------------------

    /** Draw edge to edge on Android 11+ and pad the content clear of the bars and keyboard. */
    private void setUpSystemBars(View root) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(light, light);
            }
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    // ---- file export ------------------------------------------------------------

    /** Called by the web app's CSV export, since a WebView can't download blob: URLs. */
    class Bridge {
        @JavascriptInterface
        public void saveFile(String name, String mime, String text) {
            main.post(() -> {
                // Only the tracker's own pages may save files.
                String url = web.getUrl();
                if (url == null || !isTracker(Uri.parse(url))) return;
                save(sanitize(name), mime == null ? "text/plain" : mime.split(";")[0], text == null ? "" : text);
            });
        }
    }

    private static String sanitize(String name) {
        String n = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        return n.isEmpty() ? "export.csv" : n;
    }

    private void save(String name, String mime, String text) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            Uri item = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (item != null) {
                try (OutputStream out = getContentResolver().openOutputStream(item)) {
                    if (out != null) {
                        out.write(text.getBytes(StandardCharsets.UTF_8));
                        Toast.makeText(this, getString(R.string.saved, name), Toast.LENGTH_LONG).show();
                        return;
                    }
                } catch (Exception ignored) {
                    getContentResolver().delete(item, null, null);
                }
            }
            Toast.makeText(this, R.string.save_failed, Toast.LENGTH_SHORT).show();
        } else {
            // Android 8–9: share the text instead of asking for storage permission.
            Intent send = new Intent(Intent.ACTION_SEND)
                    .setType(mime)
                    .putExtra(Intent.EXTRA_SUBJECT, name)
                    .putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(send, name));
        }
    }
}
