import type mysql from "mysql2/promise";
import { db, execute, query } from "./db";
import {
  blindIndexHash,
  encryptSensitiveText,
  isMaskedPlaceholder,
  maskAadhaar,
  maskPan,
  normalizeAadhaar,
  normalizePan,
} from "./crypto";

declare global {
  // eslint-disable-next-line no-var
  var cbSchemaPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var cbBootstrapCache:
    | {
        data: { dropdowns: Record<string, unknown[]>; projects: Record<string, unknown>[] };
        expiresAt: number;
      }
    | undefined;
}

async function safeAlterCb(sql: string): Promise<void> {
  try {
    await db.query(sql);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (
      code === "ER_DUP_FIELDNAME" ||
      code === "ER_DUP_KEYNAME" ||
      code === "ER_CANT_DROP_FIELD_OR_KEY"
    ) {
      return;
    }
    console.error("[CustomerBankDB] Alter warning:", sql, err);
  }
}

async function getCols(tableName: string): Promise<Set<string>> {
  const [rows] = await db.query(
    `SELECT COLUMN_NAME AS col
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  return new Set(
    (rows as Array<{ col: string }>).map((r) => String(r.col).toLowerCase())
  );
}

/**
 * Safe additive runtime migration for Customer Data Bank + RBAC extensions.
 * Never deletes or overwrites existing website records.
 */
export async function ensureCustomerBankSchema(): Promise<void> {
  if (globalThis.cbSchemaPromise) return globalThis.cbSchemaPromise;

  const promise = (async () => {
    try {
      // Fast-path check for serverless/cold starts: skip DDL queries when schema v4 is already verified
      try {
        const [flagRows] = await db.query(
          `SELECT setting_value FROM \`website_settings\` WHERE \`setting_key\` = 'cb_schema_version' LIMIT 1`
        );
        if ((flagRows as Array<{ setting_value: string }>)[0]?.setting_value === "4") {
          return;
        }
      } catch {
        // Proceed with full schema setup
      }

      // 1. Upgrade admins table safely for username, force-password-change, and session revocation
      const adminCols = await getCols("admins");
      if (!adminCols.has("username")) {
        await safeAlterCb("ALTER TABLE `admins` ADD COLUMN `username` VARCHAR(80) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `admins` ADD UNIQUE KEY `uq_admins_username` (`username`)");
      }
      if (!adminCols.has("must_change_password")) {
        await safeAlterCb(
          "ALTER TABLE `admins` ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0"
        );
      }
      if (!adminCols.has("session_version")) {
        await safeAlterCb(
          "ALTER TABLE `admins` ADD COLUMN `session_version` INT UNSIGNED NOT NULL DEFAULT 1"
        );
      }

      // 2. Per-user permission overrides & login history
      await db.query(`
        CREATE TABLE IF NOT EXISTS \`admin_user_permissions\` (
          \`admin_id\` INT UNSIGNED NOT NULL,
          \`permission_id\` INT UNSIGNED NOT NULL,
          \`effect\` ENUM('allow','deny') NOT NULL DEFAULT 'allow',
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`admin_id\`, \`permission_id\`),
          CONSTRAINT \`fk_aup_admin\` FOREIGN KEY (\`admin_id\`) REFERENCES \`admins\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_aup_perm\` FOREIGN KEY (\`permission_id\`) REFERENCES \`permissions\` (\`id\`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`admin_login_history\` (
          \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`admin_id\` INT UNSIGNED DEFAULT NULL,
          \`identifier\` VARCHAR(180) NOT NULL,
          \`status\` ENUM('SUCCESS','FAILED','PASSWORD_CHANGED','SESSION_REVOKED') NOT NULL DEFAULT 'SUCCESS',
          \`ip_address\` VARCHAR(60) DEFAULT NULL,
          \`user_agent\` VARCHAR(255) DEFAULT NULL,
          \`portal\` VARCHAR(40) NOT NULL DEFAULT 'admin',
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_login_hist_admin\` (\`admin_id\`, \`created_at\`),
          CONSTRAINT \`fk_login_hist_admin\` FOREIGN KEY (\`admin_id\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      // 3. Seed CUSTOMER_DATA_BANK_USER role & 12 granular permissions safely
      await db.query(
        `INSERT IGNORE INTO \`roles\` (\`id\`, \`name\`, \`slug\`, \`description\`) VALUES
         (5, 'CUSTOMER_DATA_BANK_USER', 'customer_data_bank_user', 'Dedicated restricted operator role for the Growth Realtech Customer Data Bank module only.')`
      );

      await db.query(`
        INSERT IGNORE INTO \`permissions\` (\`name\`, \`slug\`, \`module\`, \`description\`) VALUES
        ('Customer Data Bank: View Dashboard & Records', 'customer_bank.view', 'customer_bank', 'Access Customer Data Bank dashboard, deals, projects, and masked customer table'),
        ('Customer Data Bank: Create Deals & Customers', 'customer_bank.create', 'customer_bank', 'Create deals, buyers/sellers, projects, and units'),
        ('Customer Data Bank: Edit Deals & Customers', 'customer_bank.edit', 'customer_bank', 'Edit customers, shared deal details, projects, and units'),
        ('Customer Data Bank: Archive / Restore Records', 'customer_bank.archive', 'customer_bank', 'Archive or restore Customer Data Bank deals and customer records'),
        ('Customer Data Bank: View Sensitive PAN / Aadhaar', 'customer_bank.sensitive.view', 'customer_bank', 'Decrypt and view full PAN & Aadhaar numbers (audited)'),
        ('Customer Data Bank: Manage Client Form Links', 'customer_bank.links.manage', 'customer_bank', 'Generate, share, revoke, and regenerate client form links'),
        ('Customer Data Bank: Review Client Submissions', 'customer_bank.submissions.review', 'customer_bank', 'Review, edit, approve, and reject external client form submissions'),
        ('Customer Data Bank: Import Excel (.xlsx)', 'customer_bank.excel.import', 'customer_bank', 'Upload, validate, and import Excel Master Data sheets'),
        ('Customer Data Bank: Export Masked Excel', 'customer_bank.excel.export', 'customer_bank', 'Export masked Master Data and Filter Excel workbooks'),
        ('Customer Data Bank: Export Full Unmasked Excel', 'customer_bank.excel.export_sensitive', 'customer_bank', 'Export Excel workbooks containing unmasked PAN/Aadhaar (audited)'),
        ('Customer Data Bank: Manage Dropdowns & Settings', 'customer_bank.dropdowns.manage', 'customer_bank', 'Configure Customer Data Bank dropdown options and module policies'),
        ('Customer Data Bank: View Audit Logs', 'customer_bank.logs.view', 'customer_bank', 'Inspect Customer Data Bank & sensitive data access audit logs')
      `);

      // Assign default permissions to CUSTOMER_DATA_BANK_USER role if not already present
      const [cbRole] = await db.query(
        `SELECT id FROM \`roles\` WHERE slug = 'customer_data_bank_user' LIMIT 1`
      );
      const cbRoleId = (cbRole as Array<{ id: number }>)[0]?.id;
      if (cbRoleId) {
        const [existingRolePerms] = await db.query(
          `SELECT COUNT(*) AS cnt FROM \`role_permissions\` WHERE role_id = ?`,
          [cbRoleId]
        );
        const cnt = Number((existingRolePerms as Array<{ cnt: number }>)[0]?.cnt || 0);
        if (cnt === 0) {
          await db.query(
            `INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
             SELECT ?, id FROM \`permissions\`
             WHERE slug IN (
               'customer_bank.view',
               'customer_bank.create',
               'customer_bank.edit',
               'customer_bank.links.manage',
               'customer_bank.submissions.review',
               'customer_bank.excel.import',
               'customer_bank.excel.export',
               'customer_bank.dropdowns.manage'
             )`,
            [cbRoleId]
          );
        }
      }

      // 4. Customer Data Bank core normalized tables
      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_id_sequences\` (
          \`seq_key\` VARCHAR(40) NOT NULL,
          \`prefix\` VARCHAR(30) NOT NULL,
          \`current_val\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`seq_key\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        INSERT IGNORE INTO \`customer_bank_id_sequences\` (\`seq_key\`, \`prefix\`, \`current_val\`) VALUES
        ('DEAL', 'GR-DID-', 0),
        ('CUSTOMER', 'GR-CUSID-', 0),
        ('SUBMISSION', 'GR-SUB-', 0),
        ('SALES_PERSON', 'GR-SPID-', 0)
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_projects\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`project_name\` VARCHAR(180) NOT NULL,
          \`normalized_name\` VARCHAR(180) NOT NULL,
          \`developer_name\` VARCHAR(160) DEFAULT NULL,
          \`location\` VARCHAR(255) DEFAULT NULL,
          \`sector\` VARCHAR(120) DEFAULT NULL,
          \`full_address\` VARCHAR(500) DEFAULT NULL,
          \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_project_norm\` (\`normalized_name\`),
          KEY \`idx_cb_project_active\` (\`is_active\`, \`project_name\`),
          CONSTRAINT \`fk_cb_proj_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_properties\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`project_id\` INT UNSIGNED NOT NULL,
          \`unit_number\` VARCHAR(100) NOT NULL,
          \`tower_floor\` VARCHAR(120) DEFAULT NULL,
          \`property_type\` VARCHAR(80) NOT NULL,
          \`size_value\` VARCHAR(80) DEFAULT NULL,
          \`size_numeric\` DECIMAL(12,2) DEFAULT NULL,
          \`size_unit\` VARCHAR(40) NOT NULL DEFAULT 'Sq. Ft.',
          \`complete_property_details\` TEXT NOT NULL,
          \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_project_unit\` (\`project_id\`, \`unit_number\`),
          KEY \`idx_cb_prop_type\` (\`property_type\`, \`is_active\`),
          KEY \`idx_cb_prop_size\` (\`size_numeric\`),
          CONSTRAINT \`fk_cb_prop_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`customer_bank_projects\` (\`id\`) ON DELETE RESTRICT,
          CONSTRAINT \`fk_cb_prop_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_deals\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`deal_code\` VARCHAR(40) NOT NULL,
          \`property_id\` INT UNSIGNED NOT NULL,
          \`project_id\` INT UNSIGNED NOT NULL,
          \`project_name_snapshot\` VARCHAR(180) NOT NULL,
          \`unit_number_snapshot\` VARCHAR(100) NOT NULL,
          \`complete_property_details\` TEXT NOT NULL,
          \`property_type\` VARCHAR(80) NOT NULL,
          \`property_size_display\` VARCHAR(80) DEFAULT NULL,
          \`property_size_numeric\` DECIMAL(12,2) DEFAULT NULL,
          \`property_size_unit\` VARCHAR(40) NOT NULL DEFAULT 'Sq. Ft.',
          \`deal_type\` VARCHAR(60) NOT NULL DEFAULT 'Fresh',
          \`deal_date\` DATE DEFAULT NULL,
          \`deal_status\` VARCHAR(60) NOT NULL DEFAULT 'In Progress',
          \`remarks\` TEXT DEFAULT NULL,
          \`photo_urls\` LONGTEXT DEFAULT NULL,
          \`is_archived\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`updated_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_deal_code\` (\`deal_code\`),
          KEY \`idx_cb_deal_filters\` (\`deal_status\`, \`deal_type\`, \`deal_date\`, \`is_archived\`),
          KEY \`idx_cb_deal_project_prop\` (\`project_id\`, \`property_id\`),
          CONSTRAINT \`fk_cb_deal_property\` FOREIGN KEY (\`property_id\`) REFERENCES \`customer_bank_properties\` (\`id\`) ON DELETE RESTRICT,
          CONSTRAINT \`fk_cb_deal_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`customer_bank_projects\` (\`id\`) ON DELETE RESTRICT,
          CONSTRAINT \`fk_cb_deal_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL,
          CONSTRAINT \`fk_cb_deal_updater\` FOREIGN KEY (\`updated_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_customers\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`customer_code\` VARCHAR(40) NOT NULL,
          \`customer_name\` VARCHAR(180) NOT NULL,
          \`father_husband_name\` VARCHAR(180) DEFAULT NULL,
          \`pan_masked\` VARCHAR(24) DEFAULT NULL,
          \`pan_encrypted\` TEXT DEFAULT NULL,
          \`pan_hash\` VARCHAR(128) DEFAULT NULL,
          \`aadhaar_last4\` VARCHAR(8) DEFAULT NULL,
          \`aadhaar_masked\` VARCHAR(32) DEFAULT NULL,
          \`aadhaar_encrypted\` TEXT DEFAULT NULL,
          \`aadhaar_hash\` VARCHAR(128) DEFAULT NULL,
          \`aadhaar_consent_note\` VARCHAR(255) DEFAULT NULL,
          \`complete_address\` TEXT DEFAULT NULL,
          \`phone_number\` VARCHAR(40) NOT NULL,
          \`email_id\` VARCHAR(180) DEFAULT NULL,
          \`photo_url\` VARCHAR(500) DEFAULT NULL,
          \`is_archived\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`updated_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_customer_code\` (\`customer_code\`),
          KEY \`idx_cb_cust_name\` (\`customer_name\`),
          KEY \`idx_cb_cust_phone\` (\`phone_number\`),
          KEY \`idx_cb_cust_pan_hash\` (\`pan_hash\`),
          KEY \`idx_cb_cust_aadhaar_hash\` (\`aadhaar_hash\`),
          KEY \`idx_cb_cust_archived\` (\`is_archived\`),
          CONSTRAINT \`fk_cb_cust_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL,
          CONSTRAINT \`fk_cb_cust_updater\` FOREIGN KEY (\`updated_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_deal_customers\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`deal_id\` INT UNSIGNED NOT NULL,
          \`customer_id\` INT UNSIGNED NOT NULL,
          \`customer_type\` VARCHAR(40) NOT NULL DEFAULT 'Buyer',
          \`sort_order\` INT NOT NULL DEFAULT 0,
          \`is_archived\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_deal_customer_role\` (\`deal_id\`, \`customer_id\`, \`customer_type\`),
          KEY \`idx_cb_dc_customer\` (\`customer_id\`),
          KEY \`idx_cb_dc_type\` (\`customer_type\`, \`is_archived\`),
          CONSTRAINT \`fk_cb_dc_deal\` FOREIGN KEY (\`deal_id\`) REFERENCES \`customer_bank_deals\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_dc_customer\` FOREIGN KEY (\`customer_id\`) REFERENCES \`customer_bank_customers\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_dc_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_dropdown_options\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`category\` VARCHAR(60) NOT NULL,
          \`option_label\` VARCHAR(120) NOT NULL,
          \`option_value\` VARCHAR(120) NOT NULL,
          \`sort_order\` INT NOT NULL DEFAULT 0,
          \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
          \`is_system\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_dropdown_cat_val\` (\`category\`, \`option_value\`),
          KEY \`idx_cb_dropdown_order\` (\`category\`, \`is_active\`, \`sort_order\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        INSERT IGNORE INTO \`customer_bank_dropdown_options\` (\`category\`, \`option_label\`, \`option_value\`, \`sort_order\`, \`is_active\`, \`is_system\`) VALUES
        ('customer_type', 'Buyer', 'Buyer', 1, 1, 1),
        ('customer_type', 'Seller', 'Seller', 2, 1, 1),
        ('deal_type', 'Fresh', 'Fresh', 1, 1, 1),
        ('deal_type', 'Resale', 'Resale', 2, 1, 1),
        ('property_type', 'Flat', 'Flat', 1, 1, 1),
        ('property_type', 'Shop', 'Shop', 2, 1, 1),
        ('property_type', 'Studio', 'Studio', 3, 1, 1),
        ('property_type', 'Office', 'Office', 4, 1, 1),
        ('property_type', 'Office Suit', 'Office Suit', 5, 1, 1),
        ('property_type', 'Land', 'Land', 6, 1, 1),
        ('property_type', 'Plot', 'Plot', 7, 1, 1),
        ('deal_status', 'In Progress', 'In Progress', 1, 1, 1),
        ('deal_status', 'Under Transfer', 'Under Transfer', 2, 1, 1),
        ('deal_status', 'Completed', 'Completed', 3, 1, 1),
        ('size_unit', 'Sq. Ft.', 'Sq. Ft.', 1, 1, 1),
        ('size_unit', 'Sq. Meter', 'Sq. Meter', 2, 1, 1),
        ('size_unit', 'Sq. Yard', 'Sq. Yard', 3, 1, 1)
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_form_links\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`token_hash\` VARCHAR(128) NOT NULL,
          \`token_prefix\` VARCHAR(16) NOT NULL,
          \`deal_id\` INT UNSIGNED NOT NULL,
          \`customer_type\` VARCHAR(40) NOT NULL DEFAULT 'Buyer',
          \`require_otp\` TINYINT(1) NOT NULL DEFAULT 0,
          \`collect_pan\` TINYINT(1) NOT NULL DEFAULT 1,
          \`collect_aadhaar\` TINYINT(1) NOT NULL DEFAULT 0,
          \`status\` ENUM('Link Generated','Opened','Submitted','Under Review','Approved','Rejected','Expired','Revoked') NOT NULL DEFAULT 'Link Generated',
          \`expires_at\` DATETIME NOT NULL,
          \`opened_at\` DATETIME DEFAULT NULL,
          \`submitted_at\` DATETIME DEFAULT NULL,
          \`revoked_at\` DATETIME DEFAULT NULL,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`notes\` VARCHAR(255) DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_form_link_hash\` (\`token_hash\`),
          KEY \`idx_cb_form_link_deal\` (\`deal_id\`, \`status\`),
          KEY \`idx_cb_form_link_expires\` (\`expires_at\`),
          CONSTRAINT \`fk_cb_link_deal\` FOREIGN KEY (\`deal_id\`) REFERENCES \`customer_bank_deals\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_link_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_submissions\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`reference_code\` VARCHAR(40) NOT NULL,
          \`form_link_id\` INT UNSIGNED NOT NULL,
          \`deal_id\` INT UNSIGNED NOT NULL,
          \`customer_type\` VARCHAR(40) NOT NULL DEFAULT 'Buyer',
          \`customer_name\` VARCHAR(180) NOT NULL,
          \`father_husband_name\` VARCHAR(180) DEFAULT NULL,
          \`phone_number\` VARCHAR(40) NOT NULL,
          \`email_id\` VARCHAR(180) DEFAULT NULL,
          \`complete_address\` TEXT NOT NULL,
          \`pan_masked\` VARCHAR(24) DEFAULT NULL,
          \`pan_encrypted\` TEXT DEFAULT NULL,
          \`pan_hash\` VARCHAR(128) DEFAULT NULL,
          \`aadhaar_last4\` VARCHAR(8) DEFAULT NULL,
          \`aadhaar_masked\` VARCHAR(32) DEFAULT NULL,
          \`aadhaar_encrypted\` TEXT DEFAULT NULL,
          \`aadhaar_hash\` VARCHAR(128) DEFAULT NULL,
          \`otp_verified\` TINYINT(1) NOT NULL DEFAULT 0,
          \`consent_given\` TINYINT(1) NOT NULL DEFAULT 1,
          \`submission_ip\` VARCHAR(60) DEFAULT NULL,
          \`review_status\` ENUM('Submitted','Under Review','Approved','Rejected') NOT NULL DEFAULT 'Submitted',
          \`review_notes\` TEXT DEFAULT NULL,
          \`reviewed_by\` INT UNSIGNED DEFAULT NULL,
          \`reviewed_at\` DATETIME DEFAULT NULL,
          \`approved_customer_id\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_sub_ref\` (\`reference_code\`),
          UNIQUE KEY \`uq_cb_sub_link\` (\`form_link_id\`),
          KEY \`idx_cb_sub_status\` (\`review_status\`, \`created_at\`),
          CONSTRAINT \`fk_cb_sub_link\` FOREIGN KEY (\`form_link_id\`) REFERENCES \`customer_bank_form_links\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_sub_deal\` FOREIGN KEY (\`deal_id\`) REFERENCES \`customer_bank_deals\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_sub_reviewer\` FOREIGN KEY (\`reviewed_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL,
          CONSTRAINT \`fk_cb_sub_approved_cust\` FOREIGN KEY (\`approved_customer_id\`) REFERENCES \`customer_bank_customers\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_audit_logs\` (
          \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`actor_id\` INT UNSIGNED DEFAULT NULL,
          \`actor_name\` VARCHAR(140) DEFAULT NULL,
          \`actor_role\` VARCHAR(80) DEFAULT NULL,
          \`action\` VARCHAR(100) NOT NULL,
          \`entity_type\` VARCHAR(60) NOT NULL,
          \`entity_id\` VARCHAR(80) DEFAULT NULL,
          \`details\` TEXT DEFAULT NULL,
          \`ip_address\` VARCHAR(60) DEFAULT NULL,
          \`user_agent\` VARCHAR(255) DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_cb_audit_created\` (\`created_at\`),
          KEY \`idx_cb_audit_entity\` (\`entity_type\`, \`entity_id\`),
          CONSTRAINT \`fk_cb_audit_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        INSERT IGNORE INTO \`website_settings\` (\`setting_key\`, \`setting_group\`, \`setting_value\`, \`value_type\`) VALUES
        ('cb_default_size_unit', 'customer_bank', 'Sq. Ft.', 'string'),
        ('cb_default_link_expiry_hours', 'customer_bank', '72', 'string'),
        ('cb_default_require_otp', 'customer_bank', 'false', 'boolean'),
        ('cb_aadhaar_collection_mode', 'customer_bank', 'last4_only', 'string'),
        ('cb_data_retention_days', 'customer_bank', '1825', 'string')
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_files\` (
          \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`file_uuid\` VARCHAR(64) NOT NULL,
          \`scope\` VARCHAR(40) NOT NULL DEFAULT 'general',
          \`original_name\` VARCHAR(255) NOT NULL,
          \`mime_type\` VARCHAR(120) NOT NULL,
          \`file_type\` ENUM('image','document','video') NOT NULL DEFAULT 'image',
          \`file_size\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`file_data\` LONGBLOB NOT NULL,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_file_uuid\` (\`file_uuid\`),
          KEY \`idx_cb_file_scope\` (\`scope\`, \`created_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_sales_persons\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`sales_person_code\` VARCHAR(40) NOT NULL,
          \`name\` VARCHAR(180) NOT NULL,
          \`father_husband_name\` VARCHAR(180) DEFAULT NULL,
          \`phone_number\` VARCHAR(40) NOT NULL,
          \`email_id\` VARCHAR(180) DEFAULT NULL,
          \`gender\` VARCHAR(30) DEFAULT NULL,
          \`date_of_birth\` DATE DEFAULT NULL,
          \`pan_masked\` VARCHAR(24) DEFAULT NULL,
          \`pan_encrypted\` TEXT DEFAULT NULL,
          \`pan_hash\` VARCHAR(128) DEFAULT NULL,
          \`aadhaar_last4\` VARCHAR(8) DEFAULT NULL,
          \`aadhaar_masked\` VARCHAR(32) DEFAULT NULL,
          \`aadhaar_encrypted\` TEXT DEFAULT NULL,
          \`aadhaar_hash\` VARCHAR(128) DEFAULT NULL,
          \`address_line1\` VARCHAR(255) DEFAULT NULL,
          \`address_line2\` VARCHAR(255) DEFAULT NULL,
          \`address_line3\` VARCHAR(255) DEFAULT NULL,
          \`city\` VARCHAR(120) DEFAULT NULL,
          \`district\` VARCHAR(120) DEFAULT NULL,
          \`state\` VARCHAR(120) DEFAULT NULL,
          \`pincode\` VARCHAR(20) DEFAULT NULL,
          \`complete_address\` TEXT DEFAULT NULL,
          \`photo_url\` VARCHAR(500) DEFAULT NULL,
          \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
          \`is_archived\` TINYINT(1) NOT NULL DEFAULT 0,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`updated_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_sp_code\` (\`sales_person_code\`),
          KEY \`idx_cb_sp_name\` (\`name\`),
          KEY \`idx_cb_sp_active\` (\`is_active\`, \`is_archived\`),
          CONSTRAINT \`fk_cb_sp_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL,
          CONSTRAINT \`fk_cb_sp_updater\` FOREIGN KEY (\`updated_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS \`customer_bank_deal_sales_persons\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`deal_id\` INT UNSIGNED NOT NULL,
          \`sales_person_id\` INT UNSIGNED NOT NULL,
          \`sort_order\` INT NOT NULL DEFAULT 0,
          \`created_by\` INT UNSIGNED DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_cb_deal_sp\` (\`deal_id\`, \`sales_person_id\`),
          KEY \`idx_cb_dsp_sp\` (\`sales_person_id\`),
          CONSTRAINT \`fk_cb_dsp_deal\` FOREIGN KEY (\`deal_id\`) REFERENCES \`customer_bank_deals\` (\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_cb_dsp_sp\` FOREIGN KEY (\`sales_person_id\`) REFERENCES \`customer_bank_sales_persons\` (\`id\`) ON DELETE RESTRICT,
          CONSTRAINT \`fk_cb_dsp_creator\` FOREIGN KEY (\`created_by\`) REFERENCES \`admins\` (\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      // Safe additive columns for deal photos/documents/is_active, customer gender/dob/address/is_active, and standalone profile form links
      const dealCols = await getCols("customer_bank_deals");
      if (!dealCols.has("photo_urls")) {
        await safeAlterCb("ALTER TABLE `customer_bank_deals` ADD COLUMN `photo_urls` LONGTEXT DEFAULT NULL");
      }
      if (!dealCols.has("document_urls")) {
        await safeAlterCb("ALTER TABLE `customer_bank_deals` ADD COLUMN `document_urls` LONGTEXT DEFAULT NULL");
      }
      if (!dealCols.has("is_active")) {
        await safeAlterCb("ALTER TABLE `customer_bank_deals` ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1");
      }

      const custBankCols = await getCols("customer_bank_customers");
      if (!custBankCols.has("photo_url")) {
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `photo_url` VARCHAR(500) DEFAULT NULL");
      }
      if (!custBankCols.has("gender")) {
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `gender` VARCHAR(30) DEFAULT NULL");
      }
      if (!custBankCols.has("date_of_birth")) {
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `date_of_birth` DATE DEFAULT NULL");
      }
      if (!custBankCols.has("address_line1")) {
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `address_line1` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `address_line2` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `address_line3` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `city` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `district` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `state` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `pincode` VARCHAR(20) DEFAULT NULL");
      }
      if (!custBankCols.has("is_active")) {
        await safeAlterCb("ALTER TABLE `customer_bank_customers` ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1");
      }

      const linkCols = await getCols("customer_bank_form_links");
      await safeAlterCb("ALTER TABLE `customer_bank_form_links` MODIFY COLUMN `deal_id` INT UNSIGNED DEFAULT NULL");
      if (!linkCols.has("target_type")) {
        await safeAlterCb(
          "ALTER TABLE `customer_bank_form_links` ADD COLUMN `target_type` ENUM('client','sales_person','deal_client') NOT NULL DEFAULT 'deal_client' AFTER `token_prefix`"
        );
      }
      if (!linkCols.has("customer_id")) {
        await safeAlterCb("ALTER TABLE `customer_bank_form_links` ADD COLUMN `customer_id` INT UNSIGNED DEFAULT NULL AFTER `deal_id`");
      }
      if (!linkCols.has("sales_person_id")) {
        await safeAlterCb("ALTER TABLE `customer_bank_form_links` ADD COLUMN `sales_person_id` INT UNSIGNED DEFAULT NULL AFTER `customer_id`");
      }

      const subCols = await getCols("customer_bank_submissions");
      await safeAlterCb("ALTER TABLE `customer_bank_submissions` MODIFY COLUMN `deal_id` INT UNSIGNED DEFAULT NULL");
      if (!subCols.has("target_type")) {
        await safeAlterCb(
          "ALTER TABLE `customer_bank_submissions` ADD COLUMN `target_type` ENUM('client','sales_person','deal_client') NOT NULL DEFAULT 'deal_client' AFTER `form_link_id`"
        );
      }
      if (!subCols.has("customer_id")) {
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `customer_id` INT UNSIGNED DEFAULT NULL AFTER `deal_id`");
      }
      if (!subCols.has("sales_person_id")) {
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `sales_person_id` INT UNSIGNED DEFAULT NULL AFTER `customer_id`");
      }
      if (!subCols.has("approved_sales_person_id")) {
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `approved_sales_person_id` INT UNSIGNED DEFAULT NULL AFTER `approved_customer_id`");
      }
      if (!subCols.has("gender")) {
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `gender` VARCHAR(30) DEFAULT NULL AFTER `email_id`");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `date_of_birth` DATE DEFAULT NULL AFTER `gender`");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `photo_url` VARCHAR(500) DEFAULT NULL AFTER `date_of_birth`");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `address_line1` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `address_line2` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `address_line3` VARCHAR(255) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `city` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `district` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `state` VARCHAR(120) DEFAULT NULL");
        await safeAlterCb("ALTER TABLE `customer_bank_submissions` ADD COLUMN `pincode` VARCHAR(20) DEFAULT NULL");
      }

      // Backfill any invalid/zero DOB values on customers & sales persons from matching submissions
      try {
        await db.query(`
          UPDATE \`customer_bank_customers\` c
          JOIN \`customer_bank_submissions\` s
            ON (s.approved_customer_id = c.id OR s.customer_id = c.id)
           AND s.date_of_birth IS NOT NULL
           AND s.date_of_birth <> '0000-00-00'
          SET c.date_of_birth = s.date_of_birth
          WHERE c.date_of_birth IS NULL OR c.date_of_birth = '0000-00-00'
        `);
        await db.query(`
          UPDATE \`customer_bank_sales_persons\` sp
          JOIN \`customer_bank_submissions\` s
            ON (s.approved_sales_person_id = sp.id OR s.sales_person_id = sp.id)
           AND s.date_of_birth IS NOT NULL
           AND s.date_of_birth <> '0000-00-00'
          SET sp.date_of_birth = s.date_of_birth
          WHERE sp.date_of_birth IS NULL OR sp.date_of_birth = '0000-00-00'
        `);
        await db.query(`UPDATE \`customer_bank_customers\` SET date_of_birth = NULL WHERE date_of_birth = '0000-00-00'`);
        await db.query(`UPDATE \`customer_bank_sales_persons\` SET date_of_birth = NULL WHERE date_of_birth = '0000-00-00'`);
        await db.query(`UPDATE \`customer_bank_submissions\` SET date_of_birth = NULL WHERE date_of_birth = '0000-00-00'`);
        await db.query(`UPDATE \`customer_bank_deals\` SET deal_date = NULL WHERE deal_date = '0000-00-00'`);
      } catch (repairErr) {
        console.warn("[CustomerBankDB] Non-fatal DOB repair warning:", repairErr);
      }

      await db.query(
        `INSERT INTO \`website_settings\` (\`setting_key\`, \`setting_group\`, \`setting_value\`, \`value_type\`)
         VALUES ('cb_schema_version', 'customer_bank', '4', 'string')
         ON DUPLICATE KEY UPDATE \`setting_value\` = '4'`
      );
    } catch (err) {
      globalThis.cbSchemaPromise = undefined;
      console.error("[CustomerBankDB] Schema initialization failed:", err);
      throw err;
    }
  })();

  globalThis.cbSchemaPromise = promise;
  return promise;
}

export function toIsoDateString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const yyyy = val.getFullYear();
    if (yyyy < 1900) return null;
    const mm = String(val.getMonth() + 1).padStart(2, "0");
    const dd = String(val.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  const s = String(val).trim();
  if (!s || s === "0000-00-00" || s.startsWith("0000-00-00")) return null;
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1900) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export function toUpperTrimmed(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().replace(/\s+/g, " ").toUpperCase();
  return s || null;
}

export function normalizeEmailLower(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().toLowerCase();
  return s || null;
}

export function formatCompleteAddress(input: {
  address_line1?: string | null;
  address_line2?: string | null;
  address_line3?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  complete_address?: string | null;
}): string | null {
  const parts = [
    toUpperTrimmed(input.address_line1),
    toUpperTrimmed(input.address_line2),
    toUpperTrimmed(input.address_line3),
    toUpperTrimmed(input.city),
    toUpperTrimmed(input.district),
    toUpperTrimmed(input.state),
  ].filter(Boolean) as string[];
  const pin = toUpperTrimmed(input.pincode);
  if (parts.length > 0) {
    return pin ? `${parts.join(", ")} - ${pin}` : parts.join(", ");
  }
  const raw = toUpperTrimmed(input.complete_address);
  return raw || null;
}

export function normalizeProjectName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

export function parseSizeParts(raw: string | number | null | undefined, fallbackUnit = "Sq. Ft."): {
  display: string | null;
  numeric: number | null;
  unit: string;
} {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { display: null, numeric: null, unit: fallbackUnit };
  }
  const s = String(raw).trim();
  const numMatch = s.match(/[\d,.]+/);
  const numeric = numMatch ? Number(numMatch[0].replace(/,/g, "")) : null;
  const cleanNum = numeric !== null && Number.isFinite(numeric) ? numeric : null;

  let unit = fallbackUnit;
  if (/sq\.?\s*m(tr|eter)?/i.test(s)) unit = "Sq. Meter";
  else if (/sq\.?\s*(yd|yard)/i.test(s)) unit = "Sq. Yard";
  else if (/sq\.?\s*ft|sqft/i.test(s)) unit = "Sq. Ft.";

  const display = cleanNum !== null ? String(cleanNum) : s;
  return { display, numeric: cleanNum, unit };
}

/**
 * Concurrency-safe sequential code generator inside a MySQL transaction.
 * Format: GR-DID-001, GR-CUSID-001, GR-SUB-001 (expands past 999 automatically to 1000+).
 */
export async function allocateSequenceCode(
  conn: mysql.PoolConnection,
  seqKey: "DEAL" | "CUSTOMER" | "SUBMISSION" | "SALES_PERSON"
): Promise<string> {
  const meta =
    seqKey === "DEAL"
      ? { prefix: "GR-DID-", table: "customer_bank_deals", col: "deal_code", regex: "^GR-DID-[0-9]+$" }
      : seqKey === "CUSTOMER"
      ? { prefix: "GR-CUSID-", table: "customer_bank_customers", col: "customer_code", regex: "^GR-CUSID-[0-9]+$" }
      : seqKey === "SALES_PERSON"
      ? { prefix: "GR-SPID-", table: "customer_bank_sales_persons", col: "sales_person_code", regex: "^GR-SPID-[0-9]+$" }
      : { prefix: "GR-SUB-", table: "customer_bank_submissions", col: "reference_code", regex: "^GR-SUB-[0-9]+$" };

  await conn.execute(
    `INSERT IGNORE INTO customer_bank_id_sequences (seq_key, prefix, current_val) VALUES (?, ?, 0)`,
    [seqKey, meta.prefix]
  );

  const [seqRows] = await conn.execute(
    `SELECT current_val FROM customer_bank_id_sequences WHERE seq_key = ? FOR UPDATE`,
    [seqKey]
  );
  const currentVal = Number((seqRows as Array<{ current_val: number }>)[0]?.current_val || 0);

  const [maxRows] = await conn.execute(
    `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(${meta.col}, '-', -1) AS UNSIGNED)), 0) AS max_num
     FROM ${meta.table}
     WHERE ${meta.col} REGEXP ?`,
    [meta.regex]
  );
  const existingMax = Number((maxRows as Array<{ max_num: number }>)[0]?.max_num || 0);
  const nextNum = Math.max(currentVal, existingMax) + 1;

  await conn.execute(
    `UPDATE customer_bank_id_sequences SET current_val = ? WHERE seq_key = ?`,
    [nextNum, seqKey]
  );

  return `${meta.prefix}${String(nextNum).padStart(3, "0")}`;
}

/** Ensures imported explicit IDs advance sequence counter safely so future auto-IDs never collide */
export async function bumpSequencePastCode(
  conn: mysql.PoolConnection,
  seqKey: "DEAL" | "CUSTOMER",
  code: string
): Promise<void> {
  const match = code.trim().toUpperCase().match(/^GR-(?:DID|CUSID)-(\d+)$/);
  if (!match) return;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return;
  await conn.execute(
    `UPDATE customer_bank_id_sequences SET current_val = GREATEST(current_val, ?) WHERE seq_key = ?`,
    [num, seqKey]
  );
}

export function packSensitiveIds(input: {
  pan?: string | null;
  aadhaar?: string | null;
  existing?: {
    pan_masked?: string | null;
    pan_encrypted?: string | null;
    pan_hash?: string | null;
    aadhaar_last4?: string | null;
    aadhaar_masked?: string | null;
    aadhaar_encrypted?: string | null;
    aadhaar_hash?: string | null;
  };
}) {
  // PAN
  let pan_masked = input.existing?.pan_masked ?? null;
  let pan_encrypted = input.existing?.pan_encrypted ?? null;
  let pan_hash = input.existing?.pan_hash ?? null;

  if (input.pan !== undefined) {
    const trimmed = (input.pan || "").trim();
    if (!trimmed) {
      pan_masked = null;
      pan_encrypted = null;
      pan_hash = null;
    } else if (!isMaskedPlaceholder(trimmed)) {
      const normalized = normalizePan(trimmed);
      pan_masked = maskPan(normalized);
      pan_encrypted = encryptSensitiveText(normalized);
      pan_hash = blindIndexHash(normalized);
    }
  }

  // Aadhaar
  let aadhaar_last4 = input.existing?.aadhaar_last4 ?? null;
  let aadhaar_masked = input.existing?.aadhaar_masked ?? null;
  let aadhaar_encrypted = input.existing?.aadhaar_encrypted ?? null;
  let aadhaar_hash = input.existing?.aadhaar_hash ?? null;

  if (input.aadhaar !== undefined) {
    const trimmed = (input.aadhaar || "").trim();
    if (!trimmed) {
      aadhaar_last4 = null;
      aadhaar_masked = null;
      aadhaar_encrypted = null;
      aadhaar_hash = null;
    } else if (!isMaskedPlaceholder(trimmed)) {
      const parsed = normalizeAadhaar(trimmed);
      aadhaar_last4 = parsed.last4;
      aadhaar_masked = parsed.last4 ? maskAadhaar(parsed.last4) : null;
      aadhaar_encrypted = parsed.rawDigits
        ? encryptSensitiveText(parsed.rawDigits)
        : parsed.last4
        ? encryptSensitiveText(parsed.last4)
        : null;
      aadhaar_hash = parsed.rawDigits
        ? blindIndexHash(parsed.rawDigits)
        : parsed.last4
        ? blindIndexHash(parsed.last4)
        : null;
    }
  }

  return {
    pan_masked,
    pan_encrypted,
    pan_hash,
    aadhaar_last4,
    aadhaar_masked,
    aadhaar_encrypted,
    aadhaar_hash,
  };
}

export async function logCustomerBankAudit(params: {
  actorId?: number | null;
  actorName?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    await execute(
      `INSERT INTO customer_bank_audit_logs
       (actor_id, actor_name, actor_role, action, entity_type, entity_id, details, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.actorId ?? null,
        params.actorName ?? "System",
        params.actorRole ?? null,
        params.action,
        params.entityType,
        params.entityId != null ? String(params.entityId) : null,
        params.details ?? null,
        params.ipAddress ?? null,
        params.userAgent ? params.userAgent.slice(0, 250) : null,
      ]
    );
  } catch (err) {
    console.error("[CustomerBankAudit] Write failed:", err);
  }
}

export async function getCustomerBankDropdowns(activeOnly = true) {
  await ensureCustomerBankSchema();
  const where = activeOnly ? "WHERE is_active = 1" : "";
  const rows = await query<{
    id: number;
    category: string;
    option_label: string;
    option_value: string;
    sort_order: number;
    is_active: number;
    is_system: number;
  }>(`SELECT * FROM customer_bank_dropdown_options ${where} ORDER BY category ASC, sort_order ASC, id ASC`);

  const grouped: Record<string, typeof rows> = {
    customer_type: [],
    deal_type: [],
    property_type: [],
    deal_status: [],
    size_unit: [],
  };
  for (const r of rows) {
    if (!grouped[r.category]) grouped[r.category] = [];
    grouped[r.category].push(r);
  }
  return { options: rows, grouped };
}

const BOOTSTRAP_CACHE_TTL_MS = 180_000;

export function invalidateServerCustomerBankCache(): void {
  globalThis.cbBootstrapCache = undefined;
}

export async function getServerCustomerBankBootstrap() {
  const cached = globalThis.cbBootstrapCache;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  await ensureCustomerBankSchema();
  const [dd, projects] = await Promise.all([
    getCustomerBankDropdowns(true),
    query<Record<string, unknown>>(
      `SELECT p.*,
              (SELECT COUNT(*) FROM customer_bank_properties pr WHERE pr.project_id = p.id) AS units_count,
              (SELECT COUNT(*) FROM customer_bank_deals d WHERE d.project_id = p.id AND d.is_archived = 0) AS deals_count
       FROM customer_bank_projects p
       WHERE p.is_active = 1
       ORDER BY p.project_name ASC`
    ),
  ]);
  const data = {
    dropdowns: dd.grouped,
    projects,
  };
  globalThis.cbBootstrapCache = {
    data,
    expiresAt: Date.now() + BOOTSTRAP_CACHE_TTL_MS,
  };
  return data;
}

export function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  return (async () => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })();
}
