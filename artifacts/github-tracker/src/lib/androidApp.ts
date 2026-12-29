/**
 * The native Android app (android/) exposes `window.SitareAndroid`. From the
 * Material 3 version on it also offers `themeCss()` and draws its own
 * navigation bar or rail, so the page hides its sidebar and top bar there.
 * Older APKs only have `saveFile` and keep the web navigation.
 */
interface AndroidBridge {
  saveFile(name: string, mime: string, text: string): void;
  themeCss?: () => string;
}

const bridge = (window as unknown as { SitareAndroid?: AndroidBridge }).SitareAndroid;

export const isAndroidApp = typeof bridge?.themeCss === "function";

/** Applies the app's Roboto font and Material You colors before the first render. */
export function applyAndroidTheme(): void {
  if (!isAndroidApp || !bridge?.themeCss) return;
  document.documentElement.classList.add("android-app");
  const style = document.createElement("style");
  style.id = "android-m3";
  try {
    style.textContent = bridge.themeCss();
  } catch {
    return;
  }
  document.head.appendChild(style);
}
