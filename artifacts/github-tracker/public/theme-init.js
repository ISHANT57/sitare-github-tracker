// Apply a saved dark theme before first paint (app pages only; ThemeSync in App.tsx keeps it in step).
try {
  var t = localStorage.getItem("sitare-theme");
  var dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  var p = location.pathname;
  if (dark && p !== "/" && p.indexOf("/p/") !== 0 && !/SitareTrackerAndroid/.test(navigator.userAgent)) {
    document.documentElement.classList.add("dark");
  }
} catch (e) {}
