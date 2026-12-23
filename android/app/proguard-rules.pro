# Methods called from JavaScript must keep their names.
-keepclassmembers class org.sitare.tracker.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
