import "server-only"
import Razorpay from "razorpay"
import { getSupabaseServiceRoleClient } from "@/lib/supabase/serviceRole"

export async function workspaceGateway(businessId: string) {
  const { data, error } = await getSupabaseServiceRoleClient().from("payment_gateways")
    .select("key_id,key_secret,is_enabled").eq("business_id", businessId)
    .eq("provider", "razorpay").maybeSingle()
  if (error || (data && !data.is_enabled)) throw new Error("Gateway unavailable")
  const key_id = data ? data.key_id : process.env.RAZORPAY_KEY_ID
  const key_secret = data ? data.key_secret : process.env.RAZORPAY_KEY_SECRET
  if (!key_id || !key_secret) throw new Error("Gateway unavailable")
  return { client: new Razorpay({ key_id, key_secret }), secret: key_secret }
}
