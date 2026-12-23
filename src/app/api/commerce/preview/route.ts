import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import { CommerceError, previewOrder } from "@/lib/commerce";

const previewSchema = z.object({
  deliveryAddress: z.string().trim().min(3).max(300),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = previewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "deliveryAddress is required.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const preview = await previewOrder(auth.user, parsed.data);
    return NextResponse.json(preview);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    console.error("POST /api/commerce/preview failed:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to preview order." },
      { status: 500 },
    );
  }
}
