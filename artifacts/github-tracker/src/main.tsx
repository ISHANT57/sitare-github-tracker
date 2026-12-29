import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { applyAndroidTheme } from "./lib/androidApp";

applyAndroidTheme();

createRoot(document.getElementById("root")!).render(<App />);

// Installable app (Android "Add to Home screen" / the Android app wrapper).
// Production only, so the dev server never serves a stale cached shell.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
