import { publishCustomerSession, subscribeToCustomerSession } from "./customer-session";

const CUSTOMER_SESSION_RETRY_DELAYS = [250, 750, 1500];

async function request(path, { method = "GET", body } = {}) {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "The request could not be completed.");
    error.status = response.status;
    error.existingAccount = result.existingAccount === true;
    error.retryable = response.status === 503 && result.retryable === true;
    throw error;
  }
  return result;
}

async function requestCustomerSession(attempt = 0) {
  try {
    return await request("/api/auth/session");
  } catch (error) {
    const shouldRetry = error instanceof TypeError || error.retryable === true;
    if (!shouldRetry || attempt >= CUSTOMER_SESSION_RETRY_DELAYS.length) throw error;
    await new Promise((resolve) => setTimeout(resolve, CUSTOMER_SESSION_RETRY_DELAYS[attempt]));
    return requestCustomerSession(attempt + 1);
  }
}

export async function getCustomerSession() {
  const { session } = await requestCustomerSession();
  return session;
}

export async function startCustomerVerification(identifier) {
  return request("/api/auth/verification", {
    method: "POST",
    body: { identifier },
  });
}

export async function verifyCustomerContact(identifier, code) {
  return request("/api/auth/verification", {
    method: "PATCH",
    body: { identifier, code },
  });
}

export async function signUpCustomer({ username, phone, password }) {
  return request("/api/auth/signup", {
    method: "POST",
    body: { username, phone, password },
  });
}

export async function requestCustomerPasswordReset(email) {
  return request("/api/auth/password-reset", {
    method: "POST",
    body: { email },
  });
}

export async function resetCustomerPassword({ email, code, password }) {
  return request("/api/auth/password-reset", {
    method: "PATCH",
    body: { email, code, password },
  });
}

export async function signInCustomer({ identifier, password, code }) {
  const result = await request("/api/auth/signin", {
    method: "POST",
    body: code === undefined ? { identifier, password } : { identifier, code },
  });
  if (result.session) publishCustomerSession(result.session);
  return result;
}

export async function signOutCustomer() {
  await request("/api/auth/signout", { method: "POST" });
  publishCustomerSession(null);
}

export function listenForCustomerSessionChanges(listener) {
  return subscribeToCustomerSession(listener);
}
