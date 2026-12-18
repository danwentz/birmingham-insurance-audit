// Lead relay for the audit-help form (ported from the cdl-schools site).
// Verifies Cloudflare Turnstile server-side, validates the fields, then posts
// the lead to a Mautic standalone form, which creates/updates the contact and
// runs the form's actions (notification email, tags, segments).

import { NextRequest, NextResponse } from "next/server";
import { PHONE_DISPLAY } from "@/lib/site";
import { validateLead, isHoneypotTripped, parseMauticMessengerResponse } from "@/lib/lead";

export const runtime = "nodejs";

// Cloudflare's always-pass test secret, used as a dev/preview fallback so the
// form works without any setup.
const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";
// Must match the action on the widget in LeadForm.
const TURNSTILE_ACTION = "lead";

function textResponse(message: string, status: number) {
  return new NextResponse(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function failResponse(reason: string, status = 400) {
  console.warn("lead rejected:", reason);
  return textResponse(`Verification failed. Please go back and try again, or call ${PHONE_DISPLAY}.`, status);
}

function serverErrorResponse(reason: string) {
  console.error("lead misconfigured:", reason);
  return textResponse(`We're unable to process requests right now. Please call ${PHONE_DISPLAY} instead.`, 500);
}

function relayErrorResponse() {
  return textResponse(`Something went wrong submitting your request. Please call ${PHONE_DISPLAY} instead.`, 502);
}

export async function POST(req: NextRequest) {
  const formData = await req.formData();

  // Honeypot: silently accept and drop bot submissions without tipping them off.
  if (isHoneypotTripped(formData.get("_honey"))) {
    return NextResponse.redirect(new URL("/thank-you", req.url), 303);
  }

  const validation = validateLead(Object.fromEntries(formData.entries()));
  if (!validation.ok) {
    // The error strings are static (never the raw submitted values), so they
    // are safe to show the visitor.
    console.warn("lead rejected: invalid input:", validation.errors.join("; "));
    return textResponse(
      `Please go back and fix the following: ${validation.errors.join("; ")}. Or call ${PHONE_DISPLAY}.`,
      400
    );
  }
  const lead = validation.lead;

  const token = formData.get("cf-turnstile-response");
  if (typeof token !== "string" || token === "" || token.length > 2048) {
    console.warn("lead rejected: bad token", typeof token === "string" ? `length ${token.length}` : "missing");
    return textResponse(
      `The security check didn't finish before the form was sent. Please go back, wait for the check to show a green checkmark, and submit again. Or call ${PHONE_DISPLAY}.`,
      400
    );
  }

  const isProduction = process.env.VERCEL_ENV === "production";

  // Real secret: enforce action + hostname. No secret: test keys, except in
  // production, where a missing secret fails closed.
  const realSecret = process.env.TURNSTILE_SECRET_KEY?.trim() || undefined;
  if (!realSecret && isProduction) {
    return serverErrorResponse("TURNSTILE_SECRET_KEY not set in production");
  }
  const secret = realSecret ?? TURNSTILE_TEST_SECRET;

  // Comma-separated hostname allowlist. Required in production (fail closed);
  // defaults to localhost elsewhere.
  const configuredHostnames = (process.env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map((hostname) => hostname.trim())
    .filter(Boolean);
  if (isProduction && configuredHostnames.length === 0) {
    return serverErrorResponse("TURNSTILE_HOSTNAMES not set in production");
  }
  const expectedHostnames = new Set(
    configuredHostnames.length > 0 ? configuredHostnames : isProduction ? [] : ["localhost"]
  );

  const verifyBody = new URLSearchParams();
  verifyBody.set("secret", secret);
  verifyBody.set("response", token);
  const remoteIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (remoteIp) verifyBody.set("remoteip", remoteIp);

  let verifyResult: { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] };
  try {
    const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: verifyBody,
    });
    // Siteverify answers 400 with a JSON body on rejection, so parse regardless of status.
    verifyResult = await verifyRes.json();
  } catch (err) {
    return failResponse(`siteverify error: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (
    !verifyResult.success ||
    (realSecret &&
      (verifyResult.action !== TURNSTILE_ACTION || !expectedHostnames.has(verifyResult.hostname ?? "")))
  ) {
    return failResponse(
      `siteverify rejected: ${JSON.stringify({
        errorCodes: verifyResult["error-codes"],
        action: verifyResult.action,
        hostname: verifyResult.hostname,
        expectedHostnames: [...expectedHostnames],
      })}`
    );
  }

  // Mautic standalone form for this site. No default form ID: the CDL site's
  // form is ID 1, and posting audit leads there would mis-file them.
  const mauticUrl = (process.env.MAUTIC_URL?.trim() || "https://mautic.acreinsure.com").replace(/\/$/, "");
  const formId = process.env.MAUTIC_FORM_ID?.trim();
  const formName = process.env.MAUTIC_FORM_NAME?.trim() || "insuranceauditform";
  if (!formId) {
    if (process.env.NODE_ENV === "development") {
      // Local dev without Mautic configured: log the lead and carry on so the
      // flow can be tested end to end.
      console.info("lead (MAUTIC_FORM_ID unset, not relayed):", JSON.stringify(lead));
      const devRedirect = new URL("/thank-you", req.url);
      devRedirect.searchParams.set("source", lead.source);
      return NextResponse.redirect(devRedirect, 303);
    }
    return serverErrorResponse("MAUTIC_FORM_ID not set");
  }

  // Keys are the field aliases on Mautic form 17 "Insurance Audit Form". There
  // is no business_line field: that contact field is a CDL/CRE-only select, so
  // the form tags these contacts line:audit instead.
  const [firstName, ...rest] = lead.name.split(/\s+/);
  const fields: Record<string, string> = {
    first_name: firstName,
    last_name: rest.join(" "),
    email: lead.email,
    phone: lead.phone,
    company: lead.business,
    audit_type: lead.auditType,
    audit_amount: lead.auditAmount,
    current_insurance_carrier: lead.currentCarrier,
    f_message: lead.message,
    lead_source: lead.source,
  };

  const body = new URLSearchParams();
  for (const [alias, value] of Object.entries(fields)) body.set(`mauticform[${alias}]`, value);
  body.set("mauticform[formId]", formId);
  body.set("mauticform[formName]", formName);
  body.set("mauticform[return]", "");
  // Messenger mode is the only one that reports the outcome instead of redirecting.
  body.set("mauticform[messenger]", "1");

  try {
    const submitRes = await fetch(`${mauticUrl}/form/submit?formId=${encodeURIComponent(formId)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Requested-With": "XMLHttpRequest",
        Accept: "application/json",
        "User-Agent": "BirminghamInsuranceAudit-lead-relay/1.0",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      body,
    });
    const result = parseMauticMessengerResponse(await submitRes.text());
    if (!submitRes.ok || !result.success) {
      console.error(
        "lead mautic failed:",
        submitRes.status,
        JSON.stringify(result.validationErrors ?? result.errorMessage ?? "(unparseable response)")
      );
      return relayErrorResponse();
    }
  } catch (err) {
    console.error("lead mautic error:", err instanceof Error ? err.message : String(err));
    return relayErrorResponse();
  }

  const redirectUrl = new URL("/thank-you", req.url);
  redirectUrl.searchParams.set("source", lead.source);
  return NextResponse.redirect(redirectUrl, 303);
}
