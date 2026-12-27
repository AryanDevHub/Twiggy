import { NextRequest, NextResponse } from "next/server";
import {
  isLivePaymentConfigured,
  PaymentArchitectureError,
  processVerifiedPaymentWebhook,
} from "@/lib/payments";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";
  if (!isLivePaymentConfigured() || !webhookSecret) {
    return NextResponse.json(
      {
        error: "LIVE_PAYMENT_NOT_CONFIGURED",
        message: "Live payment webhooks are disabled until provider secrets are configured.",
      },
      { status: 503 },
    );
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature");

  try {
    const result = await processVerifiedPaymentWebhook({
      provider: "razorpay",
      rawBody,
      signature,
      webhookSecret,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof PaymentArchitectureError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "WEBHOOK_ERROR", message: "Webhook processing failed." },
      { status: 500 },
    );
  }
}
