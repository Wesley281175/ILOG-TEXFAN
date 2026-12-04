import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const eventSchema = z.object({
  clientEventId: z.string().uuid(), deviceId: z.string().min(8).max(120), eventType: z.enum(["start_route", "arrived", "checkin", "checkout", "collected", "delivered", "exception", "inspected"]),
  routeId: z.string().uuid(), stopId: z.string().uuid().optional(), payload: z.record(z.unknown()).default({}), occurredAt: z.string().datetime(), baseVersion: z.number().int().optional(), uiElapsedMs: z.number().int().min(0).max(3_600_000).optional(),
}).superRefine((value, ctx) => { if (value.eventType === "start_route" && value.stopId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["stopId"], message: "start_route não aceita stopId" }); if (value.eventType !== "start_route" && !value.stopId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["stopId"], message: "stopId obrigatório" }); });

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ code: "invalid_json" }, { status: 422 }); }
  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ code: "invalid_payload", issues: parsed.error.issues }, { status: 422 });
  try {
    const supabase = await createSupabaseServerClient();
    const event = parsed.data;
    const { data, error } = await supabase.rpc("record_field_event", {
      p_client_event_id: event.clientEventId, p_device_id: event.deviceId, p_event_type: event.eventType,
      p_entity_type: event.eventType === "start_route" ? "route" : "stop", p_entity_id: event.eventType === "start_route" ? event.routeId : event.stopId,
      p_payload: event.payload, p_occurred_at: event.occurredAt, p_base_version: event.baseVersion ?? null, p_ui_elapsed_ms: event.uiElapsedMs ?? null,
    });
    if (error) {
      if (error.code === "42501") return NextResponse.json({ code: "forbidden" }, { status: 403 });
      if (error.code?.startsWith("22")) return NextResponse.json({ code: "invalid_event" }, { status: 422 });
      return NextResponse.json({ code: "rpc_unavailable" }, { status: 503 });
    }
    const result = (data ?? {}) as { http?: number; code?: string };
    return NextResponse.json(result, { status: result.http ?? 200 });
  } catch { return NextResponse.json({ code: "rpc_unavailable" }, { status: 503 }); }
}
