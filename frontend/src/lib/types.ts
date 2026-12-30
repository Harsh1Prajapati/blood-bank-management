export const GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"] as const;
export type Group = (typeof GROUPS)[number];

export const COMPONENTS = ["Red cells", "Platelets", "Plasma", "Whole blood", "Cryoprecipitate"] as const;
export type Role = "admin" | "staff" | "hospital" | "donor";

export interface User { id: number; name: string; email: string; role: Role; hospital_id: number | null; donor_id: number | null; hospital: string | null }
export interface Stock { group: Group; available: number; minimum: number; status: "good" | "low" | "empty"; reserved?: number; expiring?: number; days_left?: number | null }
export interface Page<T> { items: T[]; total: number; page: number; pages: number }
export type BagStatus = "available" | "reserved" | "issued" | "expired" | "discarded";
export interface Bag { id: number; number: string; blood_group: Group; component: string; volume_ml: number; collected_on: string; expires_on: string; status: BagStatus; request_id: number | null; closed_on: string | null }
export interface Eligibility { ok: boolean; reasons: string[]; next_date: string | null }
export interface Donor {
  id: number; name: string; gender: "Male" | "Female" | "Other"; birth_date: string; blood_group: Group; phone: string; email: string | null; city: string;
  weight_kg: number | null; last_donation: string | null; donations: number; permanent: number; deferred_until: string | null; eligibility: Eligibility;
}
export interface Donation { id: number; donor_id: number; donor: string; blood_group: Group; collected_on: string; hemoglobin: number; status: "testing" | "passed" | "failed"; reactive: string | null; tested_on: string | null; camp: string | null }
export interface BloodRequest {
  id: number; hospital_id: number; hospital: string; city: string; phone: string; patient_ref: string; blood_group: Group; component: string; units: number; bags: number;
  urgency: "Routine" | "Urgent" | "Emergency"; needed_by: string; reason: string | null; status: "pending" | "reserved" | "issued" | "cancelled"; received_by: string | null; created_at: string; closed_at: string | null;
}
export interface Step { at: string; who?: string; what?: string; text?: string }
export interface Camp { id: number; name: string; venue: string; city: string; day: string; target: number; signups?: number; collected?: number; joined?: number }
export interface LogEntry { id: number; at: string; who: string; what: string; kind: string; ref_id: number | null }
export interface Hospital { id: number; name: string; city: string; phone: string }
