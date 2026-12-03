export type CustomerBankType = "Buyer" | "Seller";
export type DealTypeOption = "Fresh" | "Resale";
export type DealStatusOption = "In Progress" | "Under Transfer" | "Completed";
export type GenderOption = "Male" | "Female" | "Other";
export type FormLinkTargetType = "client" | "sales_person" | "deal_client";
export type SubmissionLinkStatus =
  | "Link Generated"
  | "Opened"
  | "Submitted"
  | "Under Review"
  | "Approved"
  | "Rejected"
  | "Expired"
  | "Revoked";

export interface DealDocumentItem {
  name: string;
  url: string;
  fileType?: string;
  uploadedAt?: string;
}

export interface CustomerBankSalesPerson {
  id: number;
  sales_person_code: string;
  name: string;
  father_husband_name: string | null;
  phone_number: string;
  email_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  pan_masked: string | null;
  aadhaar_last4: string | null;
  aadhaar_masked: string | null;
  address_line1: string | null;
  address_line2: string | null;
  address_line3: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  complete_address: string | null;
  photo_url?: string | null;
  is_active: number;
  is_archived: number;
  deals_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface CustomerBankProject {
  id: number;
  project_name: string;
  normalized_name: string;
  developer_name: string | null;
  location: string | null;
  sector: string | null;
  full_address: string | null;
  is_active: number;
  units_count?: number;
  deals_count?: number;
  created_at?: string;
}

export interface CustomerBankProperty {
  id: number;
  project_id: number;
  project_name?: string;
  unit_number: string;
  tower_floor: string | null;
  property_type: string;
  size_value: string | null;
  size_numeric: number | null;
  size_unit: string;
  complete_property_details: string;
  is_active: number;
  deals_count?: number;
  created_at?: string;
}

export interface CustomerBankDeal {
  id: number;
  deal_code: string;
  property_id: number;
  project_id: number;
  project_name_snapshot: string;
  unit_number_snapshot: string;
  complete_property_details: string;
  property_type: string;
  property_size_display: string | null;
  property_size_numeric: number | null;
  property_size_unit: string;
  deal_type: string;
  deal_date: string | null;
  deal_status: string;
  remarks: string | null;
  photo_urls?: string[] | string | null;
  document_urls?: DealDocumentItem[] | string | null;
  sales_person_ids?: number[];
  sales_persons?: Array<{ id: number; sales_person_code: string; name: string; phone_number?: string }>;
  sales_person_names?: string | null;
  is_active?: number;
  is_archived: number;
  buyers_count?: number;
  sellers_count?: number;
  customer_names?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CustomerBankCustomer {
  id: number;
  customer_code: string;
  customer_name: string;
  father_husband_name: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  pan_masked: string | null;
  aadhaar_last4: string | null;
  aadhaar_masked: string | null;
  aadhaar_consent_note: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  address_line3?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  complete_address: string | null;
  phone_number: string;
  email_id: string | null;
  photo_url?: string | null;
  deals_count?: number;
  last_deal_date?: string | null;
  days_since_last_deal?: number | null;
  is_active?: number;
  is_archived: number;
  created_at?: string;
  updated_at?: string;
}

/** Joined Master Data 23-Column row representing a Deal-Customer assignment */
export interface CustomerBankMasterRow {
  deal_customer_id: number;
  deal_id: number;
  deal_code: string;
  customer_id: number;
  customer_code: string;
  customer_name: string;
  father_husband_name: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  pan_masked: string | null;
  aadhaar_masked: string | null;
  aadhaar_last4: string | null;
  complete_address: string | null;
  phone_number: string;
  email_id: string | null;
  photo_url?: string | null;
  customer_type: CustomerBankType;
  deal_type: string;
  complete_property_details: string;
  unit_number: string;
  project_name: string;
  project_id: number;
  property_id: number;
  property_type: string;
  property_size: string | null;
  property_size_numeric: number | null;
  property_size_unit: string;
  deal_date: string | null;
  deal_status: string;
  sales_person_names?: string | null;
  is_archived: number;
  created_at?: string;
  deal_created_at?: string;
}

export interface CustomerBankDropdownOption {
  id: number;
  category: "customer_type" | "deal_type" | "property_type" | "deal_status" | "size_unit";
  option_label: string;
  option_value: string;
  sort_order: number;
  is_active: number;
  is_system: number;
}

export interface CustomerBankFormLinkRow {
  id: number;
  token_prefix: string;
  target_type: FormLinkTargetType;
  deal_id: number | null;
  customer_id: number | null;
  sales_person_id: number | null;
  deal_code?: string | null;
  customer_code?: string | null;
  customer_name?: string | null;
  sales_person_code?: string | null;
  sales_person_name?: string | null;
  project_name?: string | null;
  unit_number?: string | null;
  complete_property_details?: string | null;
  customer_type: CustomerBankType;
  require_otp: number;
  collect_pan: number;
  collect_aadhaar: number;
  status: SubmissionLinkStatus;
  expires_at: string;
  opened_at: string | null;
  submitted_at: string | null;
  revoked_at: string | null;
  notes: string | null;
  created_by_name?: string | null;
  submission_id?: number | null;
  reference_code?: string | null;
  created_at: string;
}

export interface CustomerBankSubmissionRow {
  id: number;
  reference_code: string;
  form_link_id: number;
  target_type: FormLinkTargetType;
  deal_id: number | null;
  customer_id: number | null;
  sales_person_id: number | null;
  deal_code?: string | null;
  customer_code?: string | null;
  sales_person_code?: string | null;
  project_name?: string | null;
  unit_number?: string | null;
  complete_property_details?: string | null;
  deal_type?: string | null;
  deal_date?: string | null;
  deal_status?: string | null;
  customer_type: CustomerBankType;
  customer_name: string;
  father_husband_name: string | null;
  phone_number: string;
  email_id: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  photo_url?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  address_line3?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  complete_address: string;
  pan_masked: string | null;
  aadhaar_masked: string | null;
  aadhaar_last4: string | null;
  otp_verified: number;
  consent_given: number;
  review_status: "Submitted" | "Under Review" | "Approved" | "Rejected";
  review_notes: string | null;
  approved_customer_id: number | null;
  approved_sales_person_id?: number | null;
  created_at: string;
}

export interface CustomerBankAuditLogRow {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}
