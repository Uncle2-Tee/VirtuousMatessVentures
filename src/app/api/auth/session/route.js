import { NextResponse } from "next/server";
import { CUSTOMER_SESSION_COOKIE, customerSessionCookieOptions, restoreCustomerSession, sessionResponse } from "../../../../lib/customer-auth";

export const runtime = "nodejs";

function getDatabaseErrorCode(error) {
  return error && typeof error === "object" && "code" in error ? error.code : undefined;
}

function getSessionErrorMessage(error) {
  const code = getDatabaseErrorCode(error);
  const isTransientConnectionError = ["P1001", "P1002", "P1008", "P1017", "P2024", "P2028"].includes(code)
    || (error?.name === "PrismaClientInitializationError" && /Can't reach database server/i.test(error.message || ""));
  if (code === "P2021" || code === "P2022") {
    return "Customer session storage is unavailable because the database schema is out of date. Apply the latest Prisma schema and redeploy.";
  }
  if (isTransientConnectionError) {
    return "Customer session storage is temporarily unavailable. Please try again in a moment.";
  }
  if (["P1000", "P1010", "P1013"].includes(code) || error?.name === "PrismaClientInitializationError") {
    return "Customer session storage is unavailable because the database connection is misconfigured.";
  }
  return "Could not check your sign-in session. Please try again.";
}

export async function GET(request) {
  try {
    const restoredSession = await restoreCustomerSession(request);
    const response = NextResponse.json({
      session: restoredSession ? sessionResponse(restoredSession.user) : null,
    });
    if (restoredSession) {
      response.cookies.set(CUSTOMER_SESSION_COOKIE, restoredSession.token, customerSessionCookieOptions);
    }
    return response;
  } catch (error) {
    console.error("Could not load customer session:", error);
    return NextResponse.json({ error: getSessionErrorMessage(error) }, { status: 503 });
  }
}
