import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  createServerPaymentIntent,
  isLivePaymentConfigured,
  PaymentArchitectureError,
} from "@/lib/payments";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    liveModeEnabled: isLivePaymentConfigured(),
    supportedProviders: isLivePaymentConfigured()
      ? ["simulated", "razorpay"]
      : ["simulated"],
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  try {
    const intent = await createServerPaymentIntent(user.id, body);
    return NextResponse.json({ intent }, { status: 201 });
  } catch (err) {
    if (err instanceof PaymentArchitectureError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "PAYMENT_INTENT_ERROR", message: "Failed to create payment intent." },
      { status: 500 },
    );
  }
}
