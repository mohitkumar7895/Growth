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

export function validateRequiredPan(pan: string | null | undefined, allowMaskedLegacy = false): string | null {
  if (!pan || !pan.trim()) {
    return "PAN Number is required (10 characters, e.g., ABCDE1234F)";
  }
  if (allowMaskedLegacy && isMaskedPlaceholder(pan)) return null;
  const norm = normalizePan(pan);
  if (!norm || !isValidPan(norm)) {
    return "PAN number must follow valid 10-character format (e.g., ABCDE1234F)";
  }
  return null;
}

export function validateRequiredAadhaar(aadhaar: string | null | undefined, allowMaskedLegacy = false): string | null {
  if (!aadhaar || !aadhaar.trim()) {
    return "12-digit Aadhaar Number is required";
  }
  if (allowMaskedLegacy && isMaskedPlaceholder(aadhaar)) return null;
  const digits = aadhaar.replace(/\D/g, "");
  if (digits.length !== 12) {
    return "Aadhaar Number must be exact 12 digits";
  }
  return null;
}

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

export const structuredAddressFields = {
  address_line1: z.string().trim().max(255).optional().nullable(),
  address_line2: z.string().trim().max(255).optional().nullable(),
  address_line3: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  district: z.string().trim().max(120).optional().nullable(),
  state: z.string().trim().max(120).optional().nullable(),
  pincode: z.string().trim().max(20).optional().nullable(),
};

export const cbProfileSchema = z
  .object({
    id: z.coerce.number().int().nonnegative().optional(),
    name: z.string().trim().min(2, "Full Name is required").max(180),
    father_husband_name: z.string().trim().min(2, "Father / Husband Name is required").max(180),
    phone_number: z
      .string()
      .trim()
      .min(10, "Valid 10-digit phone number is required")
      .max(40)
      .regex(/^[+\d\s\-()]+$/, "Phone number contains invalid characters"),
    email_id: z.string().trim().email("Valid Email ID is required").max(180),
    gender: z.enum(["Male", "Female", "Other"]),
    date_of_birth: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid Date of Birth is required"),
    pan_number: z.string().trim().min(10, "Valid PAN Number is required").max(24),
    aadhaar_number: z.string().trim().min(12, "Valid 12-digit Aadhaar Number is required").max(32),
    photo_url: z.string().trim().max(500).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    ...structuredAddressFields,
    is_active: z.coerce.number().int().min(0).max(1).default(1),
  })
  .superRefine((val, ctx) => {
    const panErr = validateRequiredPan(val.pan_number, Boolean(val.id));
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateRequiredAadhaar(val.aadhaar_number, Boolean(val.id));
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
    const localDigits = val.phone_number.replace(/\D/g, "");
    if (localDigits.length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Phone number must include 10 digits",
        path: ["phone_number"],
      });
    }
    const hasStructLine = Boolean(
      val.address_line1?.trim() &&
        val.city?.trim() &&
        val.district?.trim() &&
        val.state?.trim() &&
        val.pincode?.trim()
    );
    const hasLegacyComplete = Boolean(val.complete_address?.trim() && val.complete_address.trim().length >= 5);
    if (!hasStructLine && !hasLegacyComplete) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Complete Address (Line 1, City, District, State, Pincode) is required",
        path: ["district"],
      });
    }
  });

export const cbCustomerParticipantSchema = z
  .object({
    existing_customer_id: z.coerce.number().int().positive().optional().nullable(),
    customer_code: z.string().trim().max(40).optional().nullable(),
    customer_name: z.string().trim().min(2, "Customer name is required").max(180),
    father_husband_name: z.string().trim().max(180).optional().nullable(),
    gender: z.string().trim().max(30).optional().nullable(),
    date_of_birth: z.string().trim().max(20).optional().nullable(),
    pan_number: z.string().trim().max(24).optional().nullable(),
    aadhaar_number: z.string().trim().max(32).optional().nullable(),
    aadhaar_consent_note: z.string().trim().max(255).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    ...structuredAddressFields,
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
    const isExisting = Boolean(val.existing_customer_id);
    if (isExisting) {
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
      return;
    }

    if (!val.father_husband_name || val.father_husband_name.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Father / Husband Name is required",
        path: ["father_husband_name"],
      });
    }
    const phoneDigits = val.phone_number.replace(/\D/g, "");
    if (phoneDigits.length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Valid 10-digit Phone Number is required",
        path: ["phone_number"],
      });
    }
    if (!val.email_id || !val.email_id.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Email ID is required",
        path: ["email_id"],
      });
    }
    const panErr = validateRequiredPan(val.pan_number, false);
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateRequiredAadhaar(val.aadhaar_number, false);
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
    const hasStructAddr = Boolean(
      val.address_line1?.trim() &&
        val.city?.trim() &&
        val.state?.trim() &&
        val.pincode?.trim()
    );
    const hasFullAddr = Boolean(val.complete_address && val.complete_address.trim().length >= 5);
    if (!hasStructAddr && !hasFullAddr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Complete Address is required",
        path: ["complete_address"],
      });
    }
  });

const dealDocSchema = z.object({
  name: z.string().trim().min(1).max(200),
  url: z.string().trim().min(1).max(500),
  fileType: z.string().trim().max(40).optional(),
  uploadedAt: z.string().trim().max(40).optional(),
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
    document_urls: z.array(dealDocSchema).max(30).optional().nullable(),
    sales_person_ids: z.array(z.coerce.number().int().positive()).max(20).optional().nullable(),
    customers: z.array(cbCustomerParticipantSchema).default([]),
  })
  .superRefine((val, ctx) => {
    if (!val.customers || val.customers.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Add at least one Buyer or Seller before saving the Deal",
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
  document_urls: z.array(dealDocSchema).max(30).optional().nullable(),
  sales_person_ids: z.array(z.coerce.number().int().positive()).max(20).optional().nullable(),
  is_archived: z.coerce.number().int().min(0).max(1).optional(),
  is_active: z.coerce.number().int().min(0).max(1).optional(),
});

export const cbUpdateCustomerSchema = z
  .object({
    customer_name: z.string().trim().min(2, "Customer name is required").max(180),
    father_husband_name: z.string().trim().max(180).optional().nullable(),
    gender: z.string().trim().max(30).optional().nullable(),
    date_of_birth: z.string().trim().max(20).optional().nullable(),
    pan_number: z.string().trim().max(24).optional().nullable(),
    aadhaar_number: z.string().trim().max(32).optional().nullable(),
    aadhaar_consent_note: z.string().trim().max(255).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    ...structuredAddressFields,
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
    is_active: z.coerce.number().int().min(0).max(1).optional(),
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

export const cbFormLinkCreateSchema = z
  .object({
    target_type: z.enum(["client", "sales_person", "deal_client"]).default("client"),
    deal_id: z.coerce.number().int().positive().optional().nullable(),
    customer_id: z.coerce.number().int().positive().optional().nullable(),
    sales_person_id: z.coerce.number().int().positive().optional().nullable(),
    customer_type: z.enum(["Buyer", "Seller"]).default("Buyer"),
    expiry_hours: z.coerce.number().int().min(1).max(720).default(72),
    require_otp: z.boolean().default(false),
    collect_pan: z.boolean().default(true),
    collect_aadhaar: z.boolean().default(true),
    notes: z.string().trim().max(255).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.target_type === "deal_client" && !val.deal_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Deal selection is required for deal-linked form",
        path: ["deal_id"],
      });
    }
  });

export const cbClientFormSubmitSchema = z
  .object({
    customer_name: z.string().trim().min(2, "Please enter full name").max(180),
    father_husband_name: z.string().trim().min(2, "Please enter Father / Husband Name").max(180),
    phone_number: z
      .string()
      .trim()
      .min(10, "Please enter a valid 10-digit mobile number")
      .max(40)
      .regex(/^[+\d\s\-()]+$/, "Phone number contains invalid characters"),
    email_id: z.string().trim().email("Please enter a valid email ID"),
    gender: z.enum(["Male", "Female", "Other"]).optional().nullable(),
    date_of_birth: z.string().trim().max(20).optional().nullable(),
    photo_url: z.string().trim().max(500).optional().nullable(),
    complete_address: z.string().trim().max(1500).optional().nullable(),
    ...structuredAddressFields,
    pan_number: z.string().trim().min(10, "PAN Number is required (10 characters)").max(24),
    aadhaar_number: z.string().trim().min(12, "12-digit Aadhaar Number is required").max(32),
    consent_given: z.boolean().refine((v) => v === true, "Consent is required to submit"),
    marketing_consent: z.boolean().optional().default(false),
    otp_verification_token: z.string().trim().max(160).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const panErr = validateRequiredPan(val.pan_number, false);
    if (panErr) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: panErr, path: ["pan_number"] });
    }
    const aadhaarErr = validateRequiredAadhaar(val.aadhaar_number, false);
    if (aadhaarErr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: aadhaarErr,
        path: ["aadhaar_number"],
      });
    }
    const localDigits = val.phone_number.replace(/\D/g, "");
    if (localDigits.length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Mobile number must include 10 digits",
        path: ["phone_number"],
      });
    }
    const hasStruct = Boolean(
      val.address_line1?.trim() &&
        val.city?.trim() &&
        val.district?.trim() &&
        val.state?.trim() &&
        val.pincode?.trim()
    );
    const hasLegacy = Boolean(val.complete_address?.trim() && val.complete_address.trim().length >= 5);
    if (!hasStruct && !hasLegacy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter Complete Address (Line 1, City, District, State, Pincode)",
        path: ["district"],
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
