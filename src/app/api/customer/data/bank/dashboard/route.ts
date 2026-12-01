import { NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { requireCustomerBankUser } from "@/lib/auth";
import { ensureCustomerBankSchema } from "@/lib/customerBankDb";
import { apiError } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireCustomerBankUser("customer_bank.view");
    await ensureCustomerBankSchema();

    const [
      customerStats,
      dealStats,
      roleStats,
      pendingStats,
      projectStats,
      dealStatusBreakdown,
      dealTypeBreakdown,
      recentDeals,
      recentActivity,
      pendingSubmissions,
    ] = await Promise.all([
      queryOne<{ total: number }>(
        `SELECT COUNT(*) AS total FROM customer_bank_customers WHERE is_archived = 0`
      ),
      queryOne<{
        total: number;
        fresh_count: number;
        resale_count: number;
        in_progress_count: number;
        under_transfer_count: number;
        completed_count: number;
      }>(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN deal_type = 'Fresh' THEN 1 ELSE 0 END) AS fresh_count,
          SUM(CASE WHEN deal_type = 'Resale' THEN 1 ELSE 0 END) AS resale_count,
          SUM(CASE WHEN deal_status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress_count,
          SUM(CASE WHEN deal_status = 'Under Transfer' THEN 1 ELSE 0 END) AS under_transfer_count,
          SUM(CASE WHEN deal_status = 'Completed' THEN 1 ELSE 0 END) AS completed_count
        FROM customer_bank_deals
        WHERE is_archived = 0
      `),
      queryOne<{ buyers: number; sellers: number }>(`
        SELECT
          SUM(CASE WHEN dc.customer_type = 'Buyer' THEN 1 ELSE 0 END) AS buyers,
          SUM(CASE WHEN dc.customer_type = 'Seller' THEN 1 ELSE 0 END) AS sellers
        FROM customer_bank_deal_customers dc
        JOIN customer_bank_deals d ON d.id = dc.deal_id
        JOIN customer_bank_customers c ON c.id = dc.customer_id
        WHERE dc.is_archived = 0 AND d.is_archived = 0 AND c.is_archived = 0
      `),
      queryOne<{ pending_count: number }>(`
        SELECT COUNT(*) AS pending_count
        FROM customer_bank_submissions
        WHERE review_status IN ('Submitted', 'Under Review')
      `),
      queryOne<{ projects: number; units: number }>(`
        SELECT
          (SELECT COUNT(*) FROM customer_bank_projects WHERE is_active = 1) AS projects,
          (SELECT COUNT(*) FROM customer_bank_properties WHERE is_active = 1) AS units
      `),
      query<{ name: string; value: number }>(`
        SELECT deal_status AS name, COUNT(*) AS value
        FROM customer_bank_deals
        WHERE is_archived = 0
        GROUP BY deal_status
        ORDER BY value DESC
      `),
      query<{ name: string; value: number }>(`
        SELECT deal_type AS name, COUNT(*) AS value
        FROM customer_bank_deals
        WHERE is_archived = 0
        GROUP BY deal_type
        ORDER BY value DESC
      `),
      query(`
        SELECT d.id, d.deal_code, d.project_name_snapshot, d.unit_number_snapshot,
               d.property_type, d.property_size_display, d.property_size_unit,
               d.deal_type, d.deal_date, d.deal_status, d.created_at,
               (SELECT COUNT(*) FROM customer_bank_deal_customers dc WHERE dc.deal_id = d.id AND dc.is_archived = 0 AND dc.customer_type = 'Buyer') AS buyers_count,
               (SELECT COUNT(*) FROM customer_bank_deal_customers dc WHERE dc.deal_id = d.id AND dc.is_archived = 0 AND dc.customer_type = 'Seller') AS sellers_count
        FROM customer_bank_deals d
        WHERE d.is_archived = 0
        ORDER BY d.created_at DESC
        LIMIT 8
      `),
      query(`
        SELECT id, actor_name, actor_role, action, entity_type, entity_id, details, ip_address, created_at
        FROM customer_bank_audit_logs
        ORDER BY created_at DESC
        LIMIT 12
      `),
      query(`
        SELECT s.id, s.reference_code, s.customer_type, s.customer_name, s.phone_number,
               s.review_status, s.created_at, d.deal_code, d.project_name_snapshot, d.unit_number_snapshot
        FROM customer_bank_submissions s
        JOIN customer_bank_deals d ON d.id = s.deal_id
        WHERE s.review_status IN ('Submitted', 'Under Review')
        ORDER BY s.created_at DESC
        LIMIT 6
      `),
    ]);

    return NextResponse.json(
      {
        summary: {
          totalCustomers: Number(customerStats?.total || 0),
          totalDeals: Number(dealStats?.total || 0),
          totalBuyers: Number(roleStats?.buyers || 0),
          totalSellers: Number(roleStats?.sellers || 0),
          freshDeals: Number(dealStats?.fresh_count || 0),
          resaleDeals: Number(dealStats?.resale_count || 0),
          inProgressDeals: Number(dealStats?.in_progress_count || 0),
          underTransferDeals: Number(dealStats?.under_transfer_count || 0),
          completedDeals: Number(dealStats?.completed_count || 0),
          pendingSubmissions: Number(pendingStats?.pending_count || 0),
          activeProjects: Number(projectStats?.projects || 0),
          activeUnits: Number(projectStats?.units || 0),
        },
        charts: {
          dealStatusBreakdown: dealStatusBreakdown.map((r) => ({
            name: r.name,
            value: Number(r.value || 0),
          })),
          dealTypeBreakdown: dealTypeBreakdown.map((r) => ({
            name: r.name,
            value: Number(r.value || 0),
          })),
        },
        recentDeals,
        recentActivity,
        pendingSubmissions,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return apiError(err, "Failed to load Customer Data Bank dashboard");
  }
}
