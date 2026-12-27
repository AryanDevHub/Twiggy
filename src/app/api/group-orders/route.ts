import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth";
import { createGroupOrder, GroupOrderError } from "@/lib/group-orders";

const CreateGroupSchema = z
  .object({
    restaurantId: z.string().trim().min(1).optional(),
  })
  .optional()
  .default({});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Sign in to start a group order." },
      { status: 401 },
    );
  }

  let body: unknown = {};
  try {
    const raw = await req.text();
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = CreateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const groupOrder = await createGroupOrder(user, parsed.data.restaurantId);
    return NextResponse.json({ groupOrder }, { status: 201 });
  } catch (err) {
    if (err instanceof GroupOrderError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Failed to create group order." },
      { status: 500 },
    );
  }
}
