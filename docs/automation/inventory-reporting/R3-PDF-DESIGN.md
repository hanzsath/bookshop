# R3 — PDF Design Specification

Shared style: A4 landscape, white background, restrained navy header, dark text, subtle neutral rules, zebra shading, compact four-column metric summary, consistent margins and type sizes, and gray-readable contrast. Negative quantities and negative monetary values use restrained red in addition to the minus sign. Warnings use a restrained amber label. Tables repeat their header on continuation pages; each page footer shows report date and page X of Y. Sinhala-capable Noto Sans is used for item text.

R3.1 tightened the space beneath the business heading, improved column widths/abbreviations for narrow distribution headers, added thousands separators for quantities, and replaced machine-style status and data-quality codes with readable labels. Monetary values use consistent LKR grouping and two decimal places.

## R3.2 typography

English and numeric runs use PDFKit built-in Helvetica; bold headings and totals use Helvetica Bold. A run containing Sinhala characters uses the existing embedded Noto Sans Sinhala font for the entire run so mixed Sinhala/English content remains intact. No font dependency was added. Business name is 16 pt bold, report title 14 pt bold, business details 9 pt, summary labels 9 pt, summary values 11 pt bold, standard table headers/content 9 pt, distribution and valuation table headers/content 8.2 pt, and footer 8 pt. Warnings are 8.5 pt. Secondary text uses a darker gray-blue. Text uses zero character spacing and 1.2 pt table line gap; summary rows have additional vertical separation. Wider row heights and extra pages are preferred over reducing these sizes.

Source inspection found the prior issue: nearly all English/numeric report text used embedded Noto at 6.8–7.1 pt; summary labels were 6.8 pt and table line gap was 0.5 pt. No custom character spacing was set. Synthetic PDF tests assert Helvetica, Helvetica Bold and embedded Noto output. Real report item names are English, so the final live-data PDFs use Helvetica/Helvetica Bold; Sinhala fallback is verified using the synthetic mixed-language fixture.

Headers show the configured business name and, only when present in `business_info`, tagline/address/phone/email; the existing logo is included when safely available. No contact details are invented. Reports show scope, period, Asia/Colombo generated and snapshot timestamps, and snapshot ID. Valuation pages display `CONFIDENTIAL — AUTHORIZED MANAGEMENT ONLY` in the header and footer.

## Inventory Stock Report

Summary: total/active/inactive items, total added, positive units, negative deficit, signed available total, four stock status counts, and missing inventory count. The detail table is SKU, English name, total added stock, available stock and R2 calculated status. Inactive items retain their R2 status with an explicit `INACTIVE` marker. Missing balances display `Unknown`. The total row never substitutes zero for a missing balance.

## Stock Distribution Report

R3.3 uses the readable heading `Unmapped Qty` in a 55 pt column and 42 pt Omega 1/Omega 2 columns. The same quantities and all 15 table columns are preserved.

Compact summary includes reconciliation state/counts, added stock, totals for the five fixed company codes, additional and unmapped company quantities, Other Billing, adjustments, returns, other movements and available stock. The detailed table includes SKU, English name, added quantity, Alpha 1, Alpha 2, Omega 1, Omega 2, Siriyo, Other Companies, Unmapped Company Quantity, Other Billing, Adjustments, Returns, Other Movements and Available Stock. Company display labels map to the R2 verified stable codes.

A distinct reconciliation section displays expected ledger and invoice stock, actual balance, and differences. Nonzero item differences are listed. Missing source data is identified separately and never silently presented as a zero mismatch.

## Stock Addition History

R3.3 narrows the English item-name column to 235 pt and gives Added By the remaining 111 pt on A4 landscape. Actor text wraps on whitespace using the existing measured row-height path; chronological ordering and local-date subtotals are unchanged.

The all-time report shows event/opening/purchase/added totals. Events are grouped by Colombo local calendar date and ordered by R2 event timestamp/ID. Rows include SKU, English name, opening stock or purchase, quantity, local date/time and safe actor display. Each date has opening, purchase and total subtotals, followed by an all-time total. Empty data is rendered as an explicit empty report. An incomplete or oversized event set is rejected.

## Inventory Stock Valuation

The report is labeled `Current Catalog Cost Estimate · LKR`, restricted, and includes all items. Summary includes added-stock, completed-invoice depletion and adjustment value estimates plus positive remaining value, negative deficit and signed net value. Detail includes SKU, name/activity, current unit cost, added/depleted/adjusted quantities, available stock and estimated added/depletion/remaining values. A supplementary table shows returns and other movement quantities and estimates. Missing/invalid costs and balances display as unknown. Negative remaining values are preserved. The method limitation statement explicitly excludes historical purchase expenditure, actual COGS, FIFO, weighted average and profit.

## Pagination and data limits

Text wraps within bounded row heights; continuation pages repeat the table heading. More than 20,000 rows/events, 500 pages, 12 MiB per PDF or 24 MiB per internal bundle returns an explicit error. The system never shortens all-time event history silently. Font/column/page rendering still needs visual review in an environment with an approved PDF viewer.
