"use client";

import { useState } from "react";

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn--ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
        // Ateliér si pro kreslení offline ukládá stránku s přihlášeným účtem (public/atelier-sw.js).
        await window.caches?.delete("studio-pages-v1").catch(() => null);
        window.location.href = "/";
      }}
    >
      Odhlásit se
    </button>
  );
}
