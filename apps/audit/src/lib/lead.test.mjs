import { test } from "node:test";
import assert from "node:assert/strict";
import { validateLead, isHoneypotTripped, AUDIT_TYPES, parseMauticMessengerResponse } from "./lead.js";

const validInput = {
  name: "Jane Doe",
  email: "Jane@Example.com",
  phone: "(205) 555-0100",
  business: "Doe Roofing LLC",
  auditType: "Workers' comp",
  auditAmount: "$14,000",
  currentCarrier: "AmTrust",
  message: "Audit bill came in way over what we expected.",
  source: "homepage",
};

test("accepts a fully valid submission and normalizes it", () => {
  const result = validateLead({ ...validInput, name: "  Jane Doe  " });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.lead.name, "Jane Doe");
    assert.equal(result.lead.email, "jane@example.com");
    assert.equal(result.lead.auditType, "Workers' comp");
  }
});

test("optional fields may be blank; source defaults to unknown", () => {
  const result = validateLead({ ...validInput, auditAmount: "", currentCarrier: "", message: "", source: "" });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.lead.source, "unknown");
});

test("rejects missing required fields", () => {
  const result = validateLead({});
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.errors.includes("name is required"));
    assert.ok(result.errors.includes("a valid email is required"));
    assert.ok(result.errors.includes("a valid phone number is required"));
    assert.ok(result.errors.includes("business name is required"));
    assert.ok(result.errors.includes("a valid audit type is required"));
  }
});

test("rejects an audit type outside the allow-list", () => {
  assert.equal(validateLead({ ...validInput, auditType: "<script>" }).ok, false);
  for (const type of AUDIT_TYPES) assert.equal(validateLead({ ...validInput, auditType: type }).ok, true);
});

test("rejects bad phone numbers", () => {
  assert.equal(validateLead({ ...validInput, phone: "555-0100" }).ok, false);
  assert.equal(validateLead({ ...validInput, phone: "call me maybe 2055550100" }).ok, false);
  assert.equal(validateLead({ ...validInput, phone: "+1 205.555.0100 ext. 12" }).ok, true);
});

test("truncates over-long input", () => {
  const result = validateLead({ ...validInput, message: "x".repeat(5000) });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.lead.message.length, 2000);
});

test("isHoneypotTripped", () => {
  assert.equal(isHoneypotTripped(""), false);
  assert.equal(isHoneypotTripped(null), false);
  assert.equal(isHoneypotTripped("spam"), true);
});

test("parseMauticMessengerResponse reads Mautic's postMessage payload", () => {
  const ok = '<script>parent.postMessage("\\u007B\\u0022success\\u0022\\u003A1\\u007D", "*");</script>';
  assert.equal(parseMauticMessengerResponse(ok).success, 1);
  const bad = '<script>parent.postMessage("{\\"success\\":0,\\"validationErrors\\":{\\"email\\":\\"required\\"}}");</script>';
  assert.deepEqual(parseMauticMessengerResponse(bad).validationErrors, { email: "required" });
  assert.deepEqual(parseMauticMessengerResponse("<html>nope</html>"), {});
});
