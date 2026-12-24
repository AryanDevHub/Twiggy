import { PreferenceKind } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth";
import {
  buildTasteDna,
  clearInferredHistory,
  deletePreference,
  upsertPreference,
} from "@/lib/personalization";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const dna = await buildTasteDna(auth.user);
  return NextResponse.json(dna);
}

const addPrefSchema = z.object({
  kind: z.nativeEnum(PreferenceKind),
  value: z.string().trim().min(2).max(80),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const parsed = addPrefSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Provide a valid preference kind and value." },
      { status: 400 },
    );
  }

  await upsertPreference({
    userId: auth.user.id,
    kind: parsed.data.kind,
    value: parsed.data.value,
    source: "explicit",
    isExplicit: true,
  });

  const dna = await buildTasteDna(auth.user);
  return NextResponse.json(dna, { status: 201 });
}

const toggleSchema = z.object({
  personalizationEnabled: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const parsed = toggleSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "personalizationEnabled boolean required." },
      { status: 400 },
    );
  }

  const updated = await prisma.user.update({
    where: { id: auth.user.id },
    data: { personalizationEnabled: parsed.data.personalizationEnabled },
  });

  const dna = await buildTasteDna(updated);
  return NextResponse.json(dna);
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const prefId = req.nextUrl.searchParams.get("preferenceId");
  const clearAll = req.nextUrl.searchParams.get("clearInferred") === "true";

  if (clearAll) {
    const result = await clearInferredHistory(auth.user.id);
    const dna = await buildTasteDna(auth.user);
    return NextResponse.json({ ...dna, cleared: result });
  }

  if (prefId) {
    await deletePreference(auth.user.id, prefId);
    const dna = await buildTasteDna(auth.user);
    return NextResponse.json(dna);
  }

  return NextResponse.json(
    { error: "VALIDATION_ERROR", message: "Provide preferenceId or clearInferred=true." },
    { status: 400 },
  );
}
