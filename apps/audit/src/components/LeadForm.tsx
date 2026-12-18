// Lead capture form (modeled on the cdl-schools site's form): two steps,
// Cloudflare Turnstile (action "lead"), a honeypot, and a hidden source field.
// Posts to /api/lead, which verifies Turnstile, relays the lead to Mautic, and
// redirects to /thank-you. No client JS is needed for the happy path beyond
// the Turnstile script and the step switcher.

"use client";

import { useId } from "react";
import { BRAND_DARK } from "@/lib/site";
import { AUDIT_TYPES } from "@/lib/lead";
import { LeadFormSteps } from "@/components/LeadFormSteps";
import { TurnstileWidget } from "@/components/TurnstileWidget";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

// Cloudflare's always-pass test site key. In production an unset real key
// means the widget doesn't render (and /api/lead rejects the post) rather
// than silently using a key that always passes. This is a client module, so
// only NEXT_PUBLIC_ env vars are visible here.
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
const IS_PRODUCTION = process.env.NEXT_PUBLIC_VERCEL_ENV === "production";
const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || (IS_PRODUCTION ? "" : TURNSTILE_TEST_SITE_KEY);

export const trackCall = () =>
  window.gtag?.("event", "phone_call_click", {
    event_category: "lead",
    event_label: "tap_to_call",
  });

export const trackFormSubmit = (source: string) => () =>
  window.gtag?.("event", "lead_form_submit", {
    event_category: "lead",
    event_label: source,
  });

const fieldClass =
  "border border-gray-300 rounded-md px-4 py-3 w-full bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2A8E9E]";
const labelClass = "text-sm font-semibold text-gray-800";

function Field({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
      {help && <span className="text-xs text-gray-500">{help}</span>}
    </div>
  );
}

export function LeadForm({ source = "homepage" }: { source?: string }) {
  // The homepage renders this form twice (hero + modal), so ids must be unique.
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;

  return (
    <form action="/api/lead" method="POST" onSubmit={trackFormSubmit(source)} className="space-y-4 text-left">
      <input type="hidden" name="source" value={source} />
      {/* Honeypot: hidden from sighted users; humans leave it blank, bots fill it. */}
      <input type="text" name="_honey" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />

      <LeadFormSteps
        stepOne={
          <>
            <Field id={id("name")} label="Your name">
              <input id={id("name")} type="text" name="name" required maxLength={120} autoComplete="name" className={fieldClass} />
            </Field>
            <Field id={id("business")} label="Business name">
              <input
                id={id("business")}
                type="text"
                name="business"
                required
                maxLength={160}
                autoComplete="organization"
                className={fieldClass}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={id("email")} label="Email">
                <input id={id("email")} type="email" name="email" required maxLength={254} autoComplete="email" className={fieldClass} />
              </Field>
              <Field id={id("phone")} label="Phone">
                <input id={id("phone")} type="tel" name="phone" required maxLength={32} autoComplete="tel" className={fieldClass} />
              </Field>
            </div>
          </>
        }
        stepTwo={
          <>
            <Field id={id("audit-type")} label="What kind of audit?">
              <select id={id("audit-type")} name="auditType" required defaultValue="" className={fieldClass}>
                <option value="" disabled>
                  Select one
                </option>
                {AUDIT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={id("amount")} label="Amount billed (optional)">
                <input
                  id={id("amount")}
                  type="text"
                  name="auditAmount"
                  maxLength={40}
                  inputMode="decimal"
                  placeholder="$14,000"
                  className={fieldClass}
                />
              </Field>
              <Field id={id("carrier")} label="Insurance carrier (optional)">
                <input id={id("carrier")} type="text" name="currentCarrier" maxLength={160} className={fieldClass} />
              </Field>
            </div>
            <Field id={id("message")} label="What happened?">
              <textarea
                id={id("message")}
                name="message"
                rows={3}
                maxLength={2000}
                placeholder="e.g. 'Got an audit bill for $14,000 I wasn't expecting'"
                className={fieldClass}
              />
            </Field>

            <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} action="lead" />

            <button
              type="submit"
              style={{ backgroundColor: BRAND_DARK }}
              className="w-full text-white font-semibold px-4 py-3 rounded-md hover:opacity-90 transition active:scale-[0.98]"
            >
              Get My Free Audit Review →
            </button>
            <p className="text-xs text-gray-500 text-center">
              Free and confidential. We usually respond the same business day.
            </p>
          </>
        }
      />
    </form>
  );
}
