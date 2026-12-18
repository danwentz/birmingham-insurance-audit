// Cloudflare Turnstile, rendered explicitly after React has mounted.
//
// The implicit `<div class="cf-turnstile">` pattern races hydration: if the
// Turnstile script injects its iframe + hidden `cf-turnstile-response` input
// before React hydrates, React sees unexpected children, re-renders the
// subtree, and silently deletes the input, so the form posts with no token.
// Rendering from an effect into a div React never puts children in avoids
// that entirely.

"use client";

import { useEffect, useRef, useState } from "react";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("no turnstile")));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("turnstile script blocked"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function TurnstileWidget({ siteKey, action }: { siteKey: string; action: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!siteKey) return;
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !ref.current) return;
        widgetId = turnstile.render(ref.current, {
          sitekey: siteKey,
          action,
          theme: "light",
          size: "flexible",
          "error-callback": () => setFailed(true),
          callback: () => setFailed(false),
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey, action]);

  return (
    <div>
      <div ref={ref} />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-gray-800">
          The security check didn&apos;t load. If you use an ad or content blocker, allow
          challenges.cloudflare.com and reload, or call us instead.
        </p>
      )}
    </div>
  );
}
