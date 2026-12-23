import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthenticatedUser,
  serializeUserProfile,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  return NextResponse.json({
    user: serializeUserProfile(auth.user),
  });
}
