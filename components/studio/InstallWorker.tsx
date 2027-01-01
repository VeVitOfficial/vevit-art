"use client";

import { useEffect } from "react";

/** Zaregistruje service worker, díky kterému jde kreslit i bez internetu. Ve vývoji vypnutý, držel by starý kód. */
export default function InstallWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/atelier-sw.js", { scope: "/atelier" }).catch((e) => console.error("[studio] service worker", e));
  }, []);
  return null;
}
