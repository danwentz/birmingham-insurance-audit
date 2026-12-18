// Client-side step switcher for LeadForm (ported from the cdl-schools site).
// LeadForm owns every field, the hidden inputs, and the <form> tag; this only
// owns which step is visible, validating step one before advancing, and
// moving focus into step two.
//
// Progressive enhancement: on the first render (server AND the pre-hydration
// client paint) neither step is hidden, so with JS disabled the visitor sees
// one long form and can always reach the submit button.

"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BRAND_DARK } from "@/lib/site";

// True once mounted, false during SSR and the first client paint (which must
// match SSR to avoid a hydration mismatch).
function subscribeNever() {
  return () => {};
}
function useMounted() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
}

export function LeadFormSteps({
  stepOne,
  stepTwo,
}: {
  stepOne: React.ReactNode;
  stepTwo: React.ReactNode;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const mounted = useMounted();
  const stepOneRef = useRef<HTMLDivElement>(null);
  const stepTwoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mounted || step !== 2) return;
    stepTwoRef.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [mounted, step]);

  function handleNext() {
    const fields = stepOneRef.current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input, select, textarea");
    if (!fields) return;
    for (const field of fields) {
      if (!field.reportValidity()) return;
    }
    setStep(2);
  }

  return (
    <>
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">
          Step {step} of 2: {step === 1 ? "Your contact info" : "Your audit"}
        </p>
        <div className="flex gap-1" aria-hidden="true">
          <span className="h-1 flex-1 rounded-full" style={{ backgroundColor: BRAND_DARK }} />
          <span
            className={`h-1 flex-1 rounded-full ${step >= 2 ? "" : "bg-gray-200"}`}
            style={step >= 2 ? { backgroundColor: BRAND_DARK } : undefined}
          />
        </div>
      </div>

      <div ref={stepOneRef} hidden={mounted && step !== 1} className="flex flex-col gap-3">
        {stepOne}
        {mounted && step === 1 && (
          <button
            type="button"
            onClick={handleNext}
            style={{ backgroundColor: BRAND_DARK }}
            className="w-full text-white font-semibold px-4 py-3 rounded-md hover:opacity-90 transition active:scale-[0.98]"
          >
            Next: about your audit →
          </button>
        )}
      </div>

      <div ref={stepTwoRef} hidden={mounted && step !== 2} className="flex flex-col gap-3">
        {mounted && (
          <button
            type="button"
            onClick={() => setStep(1)}
            className="self-start text-sm font-semibold text-gray-500 hover:text-gray-800 hover:underline underline-offset-2"
          >
            ← Back
          </button>
        )}
        {stepTwo}
      </div>
    </>
  );
}
