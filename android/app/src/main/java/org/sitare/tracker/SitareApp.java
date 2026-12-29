package org.sitare.tracker;

import android.app.Application;

import com.google.android.material.color.DynamicColors;

/** Applies Material You dynamic color (wallpaper-based, Android 12+) to every screen. */
public class SitareApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        DynamicColors.applyToActivitiesIfAvailable(this);
    }
}
