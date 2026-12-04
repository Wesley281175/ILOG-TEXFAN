import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date");
  if (!date || !datePattern.test(date)) return NextResponse.json({ code: "invalid_date" }, { status: 422 });
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("rpc_driver_bundle", { p_date: date, p_all: request.nextUrl.searchParams.get("all") === "1" });
    if (error) return NextResponse.json({ code: "bundle_unavailable" }, { status: 503 });
    return NextResponse.json({ date, routes: data ?? [] }, { headers: { "cache-control": "no-store" } });
  } catch { return NextResponse.json({ code: "bundle_unavailable" }, { status: 503 }); }
}
