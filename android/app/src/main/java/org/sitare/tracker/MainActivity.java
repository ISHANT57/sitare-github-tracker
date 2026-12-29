package org.sitare.tracker;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.Menu;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.ColorUtils;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.google.android.material.color.DynamicColors;
import com.google.android.material.color.MaterialColors;
import com.google.android.material.floatingactionbutton.FloatingActionButton;
import com.google.android.material.navigation.NavigationView;
import com.google.android.material.navigationrail.NavigationRailView;
import com.google.android.material.progressindicator.LinearProgressIndicator;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * The tracker web app in a Material 3 shell: native navigation (a bottom bar
 * on phones, a navigation rail on wider screens), a FAB to find a student,
 * and Material You colors and Roboto handed to the page. Tracker pages and
 * GitHub sign-in stay in the app, every other link opens in the browser.
 */
public class MainActivity extends AppCompatActivity {

    private static final String HOME = BuildConfig.TRACKER_URL + "/dashboard";
    private static final String TRACKER_HOST = Uri.parse(BuildConfig.TRACKER_URL).getHost();
    /** After this long without a first page, explain the free-tier cold start. */
    private static final long WAKE_HINT_MS = 4000;
    /** Material 3: a navigation rail replaces the bottom bar from the medium width class up. */
    private static final int RAIL_MIN_WIDTH_DP = 600;

    /** Pages in the navigation bar/rail, by item id; every other page highlights "More". */
    private static final int[] NAV_IDS = {R.id.nav_dashboard, R.id.nav_leaderboard, R.id.nav_open_source, R.id.nav_students};
    private static final String[] NAV_PATHS = {"/dashboard", "/leaderboard", "/open-source", "/students"};
    private static final int[] MORE_IDS = {R.id.more_analytics, R.id.more_challenges, R.id.more_batches, R.id.more_compare, R.id.more_repo_buddy, R.id.more_alerts};
    private static final String[] MORE_PATHS = {"/analytics", "/challenges", "/batches", "/compare", "/repo-buddy", "/alerts"};

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private LinearProgressIndicator progress;
    private View overlay;
    private TextView overlayTitle;
    private TextView overlayBody;
    private View spinner;
    private View retry;
    private BottomNavigationView bottomNav;
    private NavigationRailView rail;
    private FloatingActionButton fab;
    private boolean useRail = false;
    private boolean keyboardOpen = false;
    private boolean firstPageShown = false;
    private boolean mainFrameFailed = false;
    /** Focus the student search once the next full page load finishes. */
    private boolean focusSearchOnLoad = false;
    /** CSS the page applies at startup: Roboto, plus Material You colors when available. */
    private String themeCss = "";

    private final Runnable wakeHint = () -> {
        if (!firstPageShown && !mainFrameFailed) overlayBody.setText(R.string.waking);
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Light bars on the light surface, drawn edge to edge.
        EdgeToEdge.enable(this,
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT));
        setContentView(R.layout.activity_main);
        themeCss = buildThemeCss();

        web = findViewById(R.id.web);
        progress = findViewById(R.id.progress);
        overlay = findViewById(R.id.overlay);
        overlayTitle = findViewById(R.id.overlayTitle);
        overlayBody = findViewById(R.id.overlayBody);
        spinner = findViewById(R.id.spinner);
        retry = findViewById(R.id.retry);
        retry.setOnClickListener(v -> reload());

        setUpNavigation();
        setUpInsets();
        applyWidthClass();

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
                progress.setProgressCompat(p, true);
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
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyWidthClass(); // rotation, folding and split screen don't recreate the activity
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
            if (focusSearchOnLoad && !mainFrameFailed) {
                focusSearchOnLoad = false;
                focusSearch();
            }
        }

        /** Fires for in-app (history.pushState) navigation too, so the bar follows the page. */
        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            highlight(currentPath());
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                mainFrameFailed = true;
                showOffline();
            }
        }
    }

    // ---- navigation (Material 3) ------------------------------------------------

    private void setUpNavigation() {
        bottomNav = findViewById(R.id.bottomNav);
        rail = findViewById(R.id.rail);
        fab = findViewById(R.id.fab);
        FloatingActionButton fabRail = rail.getHeaderView() != null ? rail.getHeaderView().findViewById(R.id.fabRail) : null;

        bottomNav.setOnItemSelectedListener(item -> onNavItem(item.getItemId()));
        rail.setOnItemSelectedListener(item -> onNavItem(item.getItemId()));
        // Tapping the current page again returns to its top.
        bottomNav.setOnItemReselectedListener(item -> onNavReselected(item.getItemId()));
        rail.setOnItemReselectedListener(item -> onNavReselected(item.getItemId()));

        fab.setOnClickListener(v -> findStudent());
        if (fabRail != null) fabRail.setOnClickListener(v -> findStudent());
    }

    /** Returns whether the item should show as selected. */
    private boolean onNavItem(int id) {
        if (id == R.id.nav_more) {
            showMoreSheet();
            return false; // "More" opens a sheet; the highlight follows the page instead
        }
        for (int i = 0; i < NAV_IDS.length; i++) {
            if (NAV_IDS[i] == id) {
                go(NAV_PATHS[i]);
                return true;
            }
        }
        return false;
    }

    private void onNavReselected(int id) {
        if (id == R.id.nav_more) {
            showMoreSheet();
            return;
        }
        web.evaluateJavascript("(function(){var m=document.querySelector('main');if(m)m.scrollTo({top:0,behavior:'smooth'});window.scrollTo({top:0,behavior:'smooth'});})()", null);
    }

    private void showMoreSheet() {
        BottomSheetDialog sheet = new BottomSheetDialog(this);
        View content = getLayoutInflater().inflate(R.layout.sheet_more, null);
        NavigationView list = content.findViewById(R.id.moreNav);
        String path = currentPath();
        for (int i = 0; i < MORE_IDS.length; i++) {
            if (path.startsWith(MORE_PATHS[i])) list.setCheckedItem(MORE_IDS[i]);
        }
        list.setNavigationItemSelectedListener(item -> {
            sheet.dismiss();
            int id = item.getItemId();
            if (id == R.id.more_account) {
                // The web app's own menu holds sign-in, sign-out and the admin pages.
                web.evaluateJavascript("window.sitareOpenMenu && window.sitareOpenMenu()", null);
            } else if (id == R.id.more_reload) {
                reload();
            } else {
                for (int i = 0; i < MORE_IDS.length; i++) if (MORE_IDS[i] == id) go(MORE_PATHS[i]);
            }
            return true;
        });
        sheet.setContentView(content);
        sheet.show();
    }

    /** Opens the Students page and puts the cursor in its search box. */
    private void findStudent() {
        if (canNavigateInPage()) {
            go("/students");
            focusSearch();
        } else {
            focusSearchOnLoad = true;
            go("/students");
        }
    }

    private void focusSearch() {
        web.evaluateJavascript("(function f(n){var i=document.querySelector('main input[type=search],main input[placeholder^=\\'Search\\']');"
                + "if(i){i.focus();i.scrollIntoView({block:'center'});}else if(n>0)setTimeout(function(){f(n-1)},150);})(20)", null);
        main.postDelayed(() -> {
            web.requestFocus();
            InputMethodManager imm = getSystemService(InputMethodManager.class);
            if (imm != null) imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
        }, 450);
    }

    /** Navigates within the loaded web app (no reload) when possible, otherwise loads the page. */
    private void go(String path) {
        String url = BuildConfig.TRACKER_URL + path;
        if (canNavigateInPage()) {
            // wouter listens to history.pushState, so the page switches instantly.
            web.evaluateJavascript("(function(u){if(location.href!==u){history.pushState(null,'',u);dispatchEvent(new PopStateEvent('popstate'));}})("
                    + JSONObject.quote(url) + ")", null);
            highlight(path);
        } else {
            load(url);
        }
    }

    private boolean canNavigateInPage() {
        String current = web.getUrl();
        if (!firstPageShown || mainFrameFailed || current == null) return false;
        Uri uri = Uri.parse(current);
        String path = uri.getPath() == null ? "" : uri.getPath();
        return isTracker(uri) && !path.contains("/api/");
    }

    private String currentPath() {
        String current = web.getUrl();
        if (current == null) return "";
        String path = Uri.parse(current).getPath();
        String base = Uri.parse(BuildConfig.TRACKER_URL).getPath();
        if (path == null) return "";
        if (base != null && !base.isEmpty() && path.startsWith(base)) path = path.substring(base.length());
        return path;
    }

    /** Highlights the bar/rail item for a page without triggering navigation. */
    private void highlight(String path) {
        int id = R.id.nav_more;
        if (path.isEmpty() || path.equals("/")) id = R.id.nav_dashboard;
        for (int i = 0; i < NAV_IDS.length; i++) if (path.startsWith(NAV_PATHS[i])) id = NAV_IDS[i];
        check(bottomNav.getMenu(), id);
        check(rail.getMenu(), id);
    }

    private static void check(Menu menu, int id) {
        android.view.MenuItem item = menu.findItem(id);
        if (item != null) item.setChecked(true);
    }

    // ---- window size class and insets ------------------------------------------

    /** Bottom bar and FAB on compact widths; navigation rail with its FAB from 600dp. */
    private void applyWidthClass() {
        useRail = getResources().getConfiguration().screenWidthDp >= RAIL_MIN_WIDTH_DP;
        rail.setVisibility(useRail ? View.VISIBLE : View.GONE);
        bottomNav.setVisibility(useRail || keyboardOpen ? View.GONE : View.VISIBLE);
        fab.setVisibility(useRail || keyboardOpen ? View.GONE : View.VISIBLE);
        ViewCompat.requestApplyInsets(findViewById(R.id.root));
    }

    /**
     * Edge to edge: the bottom bar and the rail pad themselves clear of the
     * system bars; the page area takes the status bar, side insets and the
     * keyboard. The bottom bar and FAB step aside while typing.
     */
    private void setUpInsets() {
        View root = findViewById(R.id.root);
        View content = findViewById(R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
            if (imeVisible != keyboardOpen) {
                keyboardOpen = imeVisible;
                bottomNav.setVisibility(useRail || keyboardOpen ? View.GONE : View.VISIBLE);
                fab.setVisibility(useRail || keyboardOpen ? View.GONE : View.VISIBLE);
            }
            int bottom = imeVisible ? ime.bottom : (useRail ? bars.bottom : 0);
            int left = useRail ? 0 : bars.left;
            content.setPadding(left, bars.top, bars.right, bottom);
            return insets; // the bar and the rail read their own insets
        });
    }

    // ---- Material You for the page ---------------------------------------------

    /**
     * Roboto for the page, and with dynamic color (Android 12+) the
     * wallpaper palette mapped onto the web app's color variables, so the page
     * and the native bars share one Material You scheme. Without dynamic color
     * the page keeps its own palette.
     */
    private String buildThemeCss() {
        StringBuilder css = new StringBuilder(":root{--app-font-sans:Roboto,'Noto Sans',system-ui,sans-serif;");
        if (DynamicColors.isDynamicColorAvailable()) {
            int primary = color(androidx.appcompat.R.attr.colorPrimary);
            int onPrimary = color(com.google.android.material.R.attr.colorOnPrimary);
            int surface = color(com.google.android.material.R.attr.colorSurface);
            int onSurface = color(com.google.android.material.R.attr.colorOnSurface);
            int onSurfaceVariant = color(com.google.android.material.R.attr.colorOnSurfaceVariant);
            int outlineVariant = color(com.google.android.material.R.attr.colorOutlineVariant);
            int containerLowest = color(com.google.android.material.R.attr.colorSurfaceContainerLowest);
            int containerLow = color(com.google.android.material.R.attr.colorSurfaceContainerLow);
            int containerHigh = color(com.google.android.material.R.attr.colorSurfaceContainerHigh);
            int secondaryContainer = color(com.google.android.material.R.attr.colorSecondaryContainer);
            int onSecondaryContainer = color(com.google.android.material.R.attr.colorOnSecondaryContainer);

            cssVar(css, "background", surface);
            cssVar(css, "foreground", onSurface);
            cssVar(css, "card", containerLow);
            cssVar(css, "card-foreground", onSurface);
            cssVar(css, "card-border", outlineVariant);
            cssVar(css, "popover", containerLowest);
            cssVar(css, "popover-foreground", onSurface);
            cssVar(css, "popover-border", outlineVariant);
            cssVar(css, "border", outlineVariant);
            cssVar(css, "input", outlineVariant);
            cssVar(css, "primary", primary);
            cssVar(css, "primary-foreground", onPrimary);
            cssVar(css, "ring", primary);
            cssVar(css, "chart-1", primary);
            cssVar(css, "secondary", containerHigh);
            cssVar(css, "secondary-foreground", onSurface);
            cssVar(css, "muted", containerHigh);
            cssVar(css, "muted-foreground", onSurfaceVariant);
            cssVar(css, "accent", secondaryContainer);
            cssVar(css, "accent-foreground", onSecondaryContainer);
            cssVar(css, "sidebar", containerLow);
            cssVar(css, "sidebar-foreground", onSurface);
            cssVar(css, "sidebar-border", outlineVariant);
            cssVar(css, "sidebar-primary", primary);
            cssVar(css, "sidebar-primary-foreground", onPrimary);
            cssVar(css, "sidebar-accent", secondaryContainer);
            cssVar(css, "sidebar-accent-foreground", onSecondaryContainer);
            cssVar(css, "sidebar-ring", primary);
        }
        return css.append("}").toString();
    }

    private int color(int attr) {
        return MaterialColors.getColor(this, attr, Color.BLACK);
    }

    /** The web app's variables hold bare HSL triplets ("16 64% 58%"). */
    private static void cssVar(StringBuilder css, String name, int color) {
        float[] hsl = new float[3];
        ColorUtils.colorToHSL(color, hsl);
        css.append(String.format(Locale.US, "--%s:%.1f %.1f%% %.1f%%;", name, hsl[0], hsl[1] * 100, hsl[2] * 100));
    }

    // ---- file export ------------------------------------------------------------

    /** Called by the web app's CSV export, since a WebView can't download blob: URLs. */
    class Bridge {
        /**
         * Read by the web app at startup. Its presence also tells the page that
         * this app draws the navigation, so the page hides its own sidebar.
         */
        @JavascriptInterface
        public String themeCss() {
            return themeCss;
        }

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
