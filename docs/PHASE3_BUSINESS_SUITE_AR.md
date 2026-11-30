# Rimbook — Phase 3 Business Suite

## Scope shipped in this phase
- Added a Business Suite hub reachable from the home quick actions.
- Redirected the legacy `more` route to the same hub to avoid a blank screen and duplicated navigation destinations.
- Added a grouped module launcher: operations, money/sales, relationships/data.
- Added real-data KPI cards for active projects, open tasks, active workers, outstanding invoice count, contacts, and purchases.
- Added an attention panel for due/overdue tasks, unpaid/partial invoice count, and active projects.
- Added a financial overview sourced from existing side-ledger summaries, grouped by currency. Currencies are never summed into one misleading total.
- Added a responsive layout and a dedicated test for the business-hub rendering and route behavior.
- Bumped the PWA cache version to v40 so the new shell is not stuck behind the previous cached app.

## External workflow and layout research
Rimbook's UI is original; this implementation does not copy proprietary source code or assets. The module grouping and workflow inspiration was reviewed from:
- ERPNext Accounting Introduction: source documents, ledger entries, payment allocations, receivables/payables, reconciliation, budget, projects, and traceability.
  https://docs.frappe.io/erpnext/accounting-introduction
- Odoo dashboard template catalogue: finance overview, receivables/payables, sales, CRM, purchases, inventory, HR, project, and executive groupings.
  https://www.odoodashboards.com/docs/reference/template-catalogue
- Odoo Project Dashboard: project status, tasks, timesheets, planned hours, milestones, costs, revenues, profitability and budgets.
  https://www.odoo.com/documentation/18.0/applications/services/project/project_management/project_dashboard.html
- UI Bakery template catalogue: reusable CRUD, expense, invoice approval, CRM, project, asset, logistics and financial dashboards.
  https://uibakery.io/templates

## Current limitations (not claimed complete)
- This is a hub and KPI/attention layer, not a complete ERP accounting engine.
- Invoice values are not combined across currencies in the hub; the hub shows invoice counts and ledger summaries by currency.
- The existing accounting ledger remains a side-ledger model. Full double-entry posting, tax localization, bank reconciliation and formal financial statements remain future work.
- Some linked destinations are legacy screens and need functional auditing before they can be considered production-ready.
- Visual browser/device testing was not available in this environment; responsive CSS and automated rendering checks were run instead.
