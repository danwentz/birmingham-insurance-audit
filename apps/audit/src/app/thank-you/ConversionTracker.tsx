"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

function Tracker() {
  const source = useSearchParams().get("source") ?? "unknown";

  useEffect(() => {
    // Fires once when /api/lead redirects here after a successful submit.
    // This can run before the afterInteractive GA script defines window.gtag,
    // so queue onto dataLayer the way the gtag stub does instead of dropping it.
    window.dataLayer = window.dataLayer || [];
    const gtag =
      window.gtag ??
      function gtagStub() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments);
      };
    gtag("event", "generate_lead", {
      event_category: "lead",
      event_label: "audit_help_form",
      source,
      value: 1,
      currency: "USD",
    });
  }, [source]);

  return null;
}

// useSearchParams() requires a Suspense boundary in the App Router.
export default function ConversionTracker() {
  return (
    <Suspense fallback={null}>
      <Tracker />
    </Suspense>
  );
}
