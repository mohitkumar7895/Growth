import { z } from "zod";
import { isMaskedPlaceholder, isValidPan, normalizeAadhaar, normalizePan } from "./crypto";

export const cbProjectSchema = z.object({
  id: z.coerce.number().int().nonnegative().optional(),
  project_name: z.string().trim().min(2, "Project name is required").max(180),
  developer_name: z.string().trim().max(160).optional().nullable(),
  location: z.string().trim().max(255).optional().nullable(),
  sector: z.string().trim().max(120).optional().nullable(),
  full_address: z.string().trim().max(500).optional().nullable(),
  is_active: z.coerce.number().int().min(0).max(1).default(1),
});

export const cbPropertySchema = z.object({
  id: z.coerce.number().int().nonnegative().optional(),
  project_id: z.coerce.number().int().positive("Project is required"),
  unit_number: z.string().trim().min(1, "Unit number is required").max(100),
  tower_floor: z.string().trim().max(120).optional().nullable(),
  property_type: z.string().trim().min(2, "Property type is required").max(80),
  size_value: z.union([z.string(), z.number()]).optional().nullable(),
  size_unit: z.string().trim().max(40).default("Sq. Ft."),
  complete_property_details: z
    .string()
    .trim()
    .min(3, "Complete property details are required")
    .max(2000),
  is_active: z.coerce.number().int().min(0).max(1).default(1),
});

export function validateOptionalPan(pan: string | null | undefined): string | null {
  if (!pan || !pan.trim() || isMaskedPlaceholder(pan)) return null;
  const norm = normalizePan(pan);
  if (!norm) return null;
  if (!isValidPan(norm)) {
    return "PAN number must follow valid 10-character format (e.g., ABCDE1234F)";
  }
  return null;
}

export function validateOptionalAadhaar(aadhaar: string | null | undefined): string | null {
  if (!aadhaar || !aadhaar.trim() || isMaskedPlaceholder(aadhaar)) return null;
  const parsed = normalizeAadhaar(aadhaar);
  if (parsed.isMaskedOnly && parsed.last4?.length === 4) return null;
  if (parsed.rawDigits && parsed.rawDigits.length === 12) return null;
  const digits = aadhaar.replace(/\D/g, "");
  if (digits.length === 4 || digits.length === 12) return null;
  return "Aadhaar must be 12 digits or 4 last digits only";
}

export const cbCustomerParticipantSchema = z
  .object({
    existing_customer_id: z.coerce.number().int().positive().optional().nullable(),
    customer_code: z.string().trim().max(40).optional().nullable(),
    customer_name: z.string().trim().min(2, "Customer name is required").max(180),
    father_husband_name: z.string().trim().max(180).optional().nullable(),
    pan_number: z.string().trim().max(24).optional().nullable(),
    aadhaar_number: z.string().trim().max(32).optional().nullable(),
    aadhaar_consent_note: z.string().trim().max(255).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    phone_number: z
      .string()
      .trim()
      .min(8, "Valid phone number is required")
      .max(40)
      .regex(/^[+\d\s\-()]+$/, "Phone number contains invalid characters"),
    email_id: z
      .string()
      .trim()
      .email("Invalid email ID")
      .optional()
      .or(z.literal(""))
      .nullable(),
    photo_url: z.string().trim().max(500).optional().nullable(),
    customer_type: z.enum(["Buyer", "Seller"]).default("Buyer"),
  })
  .superRefine((val, ctx) => {
    const panErr = validateOptionalPan(val.pan_number);
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateOptionalAadhaar(val.aadhaar_number);
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
  });

export const cbCreateOrAttachDealSchema = z
  .object({
    existing_deal_id: z.coerce.number().int().positive().optional().nullable(),
    project_id: z.coerce.number().int().positive("Project is required").optional().nullable(),
    property_id: z.coerce.number().int().positive("Unit / Property is required").optional().nullable(),
    project_name: z.string().trim().max(180).optional().nullable(),
    unit_number: z.string().trim().max(100).optional().nullable(),
    complete_property_details: z.string().trim().max(2000).optional().nullable(),
    property_type: z.string().trim().max(80).optional().nullable(),
    property_size: z.union([z.string(), z.number()]).optional().nullable(),
    property_size_unit: z.string().trim().max(40).default("Sq. Ft."),
    deal_type: z.string().trim().min(2).max(60).default("Fresh"),
    deal_date: z.string().trim().max(20).optional().nullable(),
    deal_status: z.string().trim().min(2).max(60).default("In Progress"),
    remarks: z.string().trim().max(2000).optional().nullable(),
    photo_urls: z.array(z.string().trim().max(500)).max(20).optional().nullable(),
    customers: z.array(cbCustomerParticipantSchema).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.existing_deal_id && (!val.customers || val.customers.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Add at least one Buyer or Seller when attaching to an existing deal",
        path: ["customers"],
      });
    }
  });

export const cbUpdateSharedDealSchema = z.object({
  id: z.coerce.number().int().positive(),
  project_id: z.coerce.number().int().positive().optional(),
  property_id: z.coerce.number().int().positive().optional(),
  project_name: z.string().trim().min(2).max(180).optional(),
  unit_number: z.string().trim().min(1).max(100).optional(),
  complete_property_details: z.string().trim().min(3).max(2000),
  property_type: z.string().trim().min(2).max(80),
  property_size: z.union([z.string(), z.number()]).optional().nullable(),
  property_size_unit: z.string().trim().max(40).default("Sq. Ft."),
  deal_type: z.string().trim().min(2).max(60),
  deal_date: z.string().trim().max(20).optional().nullable(),
  deal_status: z.string().trim().min(2).max(60),
  remarks: z.string().trim().max(2000).optional().nullable(),
  photo_urls: z.array(z.string().trim().max(500)).max(20).optional().nullable(),
  is_archived: z.coerce.number().int().min(0).max(1).optional(),
});

export const cbUpdateCustomerSchema = z
  .object({
    customer_name: z.string().trim().min(2, "Customer name is required").max(180),
    father_husband_name: z.string().trim().max(180).optional().nullable(),
    pan_number: z.string().trim().max(24).optional().nullable(),
    aadhaar_number: z.string().trim().max(32).optional().nullable(),
    aadhaar_consent_note: z.string().trim().max(255).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    phone_number: z
      .string()
      .trim()
      .min(8, "Valid phone number is required")
      .max(40)
      .regex(/^[+\d\s\-()]+$/, "Phone number contains invalid characters"),
    email_id: z
      .string()
      .trim()
      .email("Invalid email ID")
      .optional()
      .or(z.literal(""))
      .nullable(),
    photo_url: z.string().trim().max(500).optional().nullable(),
    deal_customer_updates: z
      .array(
        z.object({
          deal_customer_id: z.coerce.number().int().positive(),
          customer_type: z.enum(["Buyer", "Seller"]),
        })
      )
      .optional(),
  })
  .superRefine((val, ctx) => {
    const panErr = validateOptionalPan(val.pan_number);
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateOptionalAadhaar(val.aadhaar_number);
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
  });

export const cbFormLinkCreateSchema = z.object({
  deal_id: z.coerce.number().int().positive("Deal selection is required"),
  customer_type: z.enum(["Buyer", "Seller"]).default("Buyer"),
  expiry_hours: z.coerce.number().int().min(1).max(720).default(72),
  require_otp: z.boolean().default(false),
  collect_pan: z.boolean().default(true),
  collect_aadhaar: z.boolean().default(false),
  notes: z.string().trim().max(255).optional().nullable(),
});

export const cbClientFormSubmitSchema = z
  .object({
    customer_name: z.string().trim().min(2, "Please enter your full name").max(180),
    father_husband_name: z
      .string()
      .trim()
      .min(2, "Please enter Father / Husband name")
      .max(180),
    phone_number: z
      .string()
      .trim()
      .min(8, "Please enter a valid mobile number")
      .max(40)
      .regex(/^[+\d\s\-()]+$/, "Phone number contains invalid characters"),
    email_id: z.string().trim().email("Please enter a valid email ID").optional().or(z.literal("")),
    complete_address: z.string().trim().min(5, "Please enter your complete address").max(1500),
    pan_number: z.string().trim().max(24).optional().nullable(),
    aadhaar_number: z.string().trim().max(32).optional().nullable(),
    consent_given: z.boolean().refine((v) => v === true, "Consent is required to submit"),
    otp_verification_token: z.string().trim().max(160).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const panErr = validateOptionalPan(val.pan_number);
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateOptionalAadhaar(val.aadhaar_number);
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
  });

export const cbDropdownOptionSchema = z.object({
  id: z.coerce.number().int().nonnegative().optional(),
  category: z.enum(["customer_type", "deal_type", "property_type", "deal_status", "size_unit"]),
  option_label: z.string().trim().min(1).max(120),
  option_value: z.string().trim().min(1).max(120),
  sort_order: z.coerce.number().int().default(0),
  is_active: z.coerce.number().int().min(0).max(1).default(1),
});
