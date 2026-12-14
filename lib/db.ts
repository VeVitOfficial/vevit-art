import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { ProfileData, StoredFile } from "@/lib/apply-schema";

export type ProfileStatus = "pending" | "accepted" | "rejected";

export type ArtistProfile = {
  vevit_user_id: string;
  status: ProfileStatus;
  public_nick: string | null;
  email: string;
  data: ProfileData;
  files: StoredFile[];
  application_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ArtistOffer = {
  id: string;
  artist_nick: string;
  source: "partner" | "portfolio";
  company: string | null;
  contact_name: string;
  contact_email: string;
  phone: string | null;
  collab_type: string | null;
  message: string;
  created_at: string;
};

/** Zapíše nonce ticketu; druhé použití téhož ticketu vrátí "used". */
export async function claimTicketNonce(nonce: string, expiresAt: Date): Promise<"ok" | "used" | "error"> {
  try {
    // Úklid prošlých záznamů (tabulka je malá, stačí průběžně).
    await supabaseAdmin().from("sso_used_tickets").delete().lt("expires_at", new Date().toISOString());
    const { error } = await supabaseAdmin()
      .from("sso_used_tickets")
      .insert({ nonce, expires_at: expiresAt.toISOString() });
    if (!error) return "ok";
    if (error.code === "23505") return "used"; // unique_violation
    console.error("claimTicketNonce", error);
    return "error";
  } catch (err) {
    console.error("claimTicketNonce", err);
    return "error";
  }
}

export async function getProfile(uid: string): Promise<ArtistProfile | null> {
  const { data, error } = await supabaseAdmin()
    .from("artist_profiles")
    .select("*")
    .eq("vevit_user_id", uid)
    .maybeSingle();
  if (error) throw error;
  return (data as ArtistProfile | null) ?? null;
}

export async function createProfile(p: {
  uid: string;
  email: string;
  data: ProfileData;
  files: StoredFile[];
  applicationId: string | null;
}): Promise<"ok" | "exists"> {
  const { error } = await supabaseAdmin().from("artist_profiles").insert({
    vevit_user_id: p.uid,
    email: p.email,
    data: p.data,
    files: p.files,
    application_id: p.applicationId,
  });
  if (!error) return "ok";
  if (error.code === "23505") return "exists";
  throw error;
}

export async function saveOffer(o: Omit<ArtistOffer, "id" | "created_at">) {
  const { error } = await supabaseAdmin().from("artist_offers").insert(o);
  if (error) throw error;
}
