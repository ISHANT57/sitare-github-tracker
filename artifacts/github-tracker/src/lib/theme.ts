import { useEffect, useState } from "react";

/** Light, dark or follow the device. Stored per browser. */
export type ThemePref = "light" | "dark" | "system";

const KEY = "sitare-theme";
const EVENT = "sitare-theme-change";

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* private mode: still applies for this page */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: pref }));
}

const systemDark = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;

export function resolveTheme(pref: ThemePref): "light" | "dark" {
  return pref === "system" ? (systemDark() ? "dark" : "light") : pref;
}

/** The current preference and its resolved value, updating on changes from any component or the OS. */
export function useTheme(): { pref: ThemePref; resolved: "light" | "dark"; setPref: (p: ThemePref) => void } {
  const [pref, setPrefState] = useState<ThemePref>(getThemePref);
  const [, bump] = useState(0);
  useEffect(() => {
    const onPref = () => setPrefState(getThemePref());
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onSystem = () => bump((n) => n + 1);
    window.addEventListener(EVENT, onPref);
    window.addEventListener("storage", onPref);
    mq?.addEventListener?.("change", onSystem);
    return () => {
      window.removeEventListener(EVENT, onPref);
      window.removeEventListener("storage", onPref);
      mq?.removeEventListener?.("change", onSystem);
    };
  }, []);
  return { pref, resolved: resolveTheme(pref), setPref: setThemePref };
}

export const NEXT_THEME: Record<ThemePref, ThemePref> = { light: "dark", dark: "system", system: "light" };
export const THEME_LABEL: Record<ThemePref, string> = { light: "Light", dark: "Dark", system: "Device" };
