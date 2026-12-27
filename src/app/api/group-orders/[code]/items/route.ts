import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  addGroupOrderItem,
  GroupOrderError,
  updateGroupOrderItemQuantity,
} from "@/lib/group-orders";

const AddItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
  specialInstructions: z.string().trim().max(200).optional(),
});

const PatchItemSchema = z.object({
  itemId: z.string().trim().min(1),
  quantity: z.number().int().min(0).max(20),
});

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

  const parsed = AddItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const groupOrder = await addGroupOrderItem(
      user,
      code.trim().toUpperCase(),
      parsed.data,
    );
    return NextResponse.json({ groupOrder }, { status: 201 });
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

export async function PATCH(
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

  const parsed = PatchItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const groupOrder = await updateGroupOrderItemQuantity(
      user,
      code.trim().toUpperCase(),
      parsed.data.itemId,
      parsed.data.quantity,
    );
    return NextResponse.json({ groupOrder });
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
