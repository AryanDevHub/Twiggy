import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth";
import { GroupOrderError, placeGroupOrder, previewGroupOrder } from "@/lib/group-orders";

const CheckoutSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview") }),
  z.object({
    action: z.literal("place"),
    confirmationId: z.string().trim().min(1),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { code } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = CheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.action === "preview") {
      const preview = await previewGroupOrder(user, code.trim().toUpperCase());
      return NextResponse.json({ preview });
    }
    const result = await placeGroupOrder(
      user,
      code.trim().toUpperCase(),
      parsed.data.confirmationId,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof GroupOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
