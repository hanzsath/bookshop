# S0C.6 business configuration audit

## Scope and evidence

This audit is based on repository source inspection and synthetic fixtures. No production settings, invoices, database, API or deployment were accessed. Application identity, business profile, company identity, invoice snapshots and document metadata are treated as separate concepts.

## Source-derived classification

| Category | Existing use | S0C.6 disposition |
|---|---|---|
| Application identity | Product labels, workbook/PDF metadata and generic document presentation | Use the neutral application identity `Bookshop Management`; preserve SatHSec copyright and the established maintenance-page brand. |
| Configurable business identity | `app_settings.business_info`: name, tagline, address, phone and email | Preserve the setting key and response field names. Missing fields are now empty in settings reads; configured values remain authoritative. |
| Company-specific identity | Company records and company-scoped reports | Preserve company selection, scoping and company names. Do not substitute business-profile values for company identity. |
| Historical invoice snapshot | Other Invoice business, contact and structured bank fields stored on the invoice | Keep stored values authoritative for detail, PDF and Excel output. No record is backfilled or rewritten. |
| Presentation fallback | Report and catalogue document headings, metadata and filenames | Use the application identity or stable generic filename when business information is absent. Do not persist these labels as settings or invoice snapshots. |
| Demonstration fixture | Tests and preview inputs | Use synthetic business names, addresses and contact details. No live business records or production screenshots are used. |
| Private operational information | Production configuration and records | Not inspected or copied. Private evidence remains outside this change. |
| Software attribution | MIT copyright and existing third-party notices | Preserve project attribution and the bundled Noto Sans Sinhala SIL Open Font License notice. |

## Workflows reviewed

- Settings API and Settings page.
- Student sales invoice PDF.
- Other Invoice creation, configuration preview, stored detail, PDF and Excel data paths.
- Sales and company report PDFs and workbooks.
- Item catalogue PDF, stock addition PDF and inventory report PDFs.
- Hand Over Items workbook and item sales summary documents.
- Company identity and item/report routes that read `business_info`.

The current supported profile fields are the five `business_info` fields above. The logo is managed through its existing separate settings routes. Other Invoice salesperson, prefix and structured bank details remain in their existing settings contract. No business registration field, currency setting or timezone setting is added.

## Confirmed compatibility boundary

Other Invoice records store the business profile and bank fields as invoice snapshots. Their document readers consume the stored invoice fields. New Other Invoices now require a configured business name before creating the snapshot; optional business and bank fields remain optional unless the existing bank-details option requires its current structured fields.

Student sales invoice PDFs do **not** store a business-profile snapshot. Their PDF renderer reads current settings and has a legacy source fallback. This fallback is intentionally unchanged in S0C.6 because output compatibility cannot be established without inspecting prohibited production settings or owner-provided evidence. It is a source cleanup and distribution blocker for a later owner-reviewed change.

The maintenance page's established branded header is retained as application presentation, not used as business-profile configuration.

## Public distribution and historical exposure

Current source fallback strings were reviewed and most business-profile and document metadata uses were generalized. The sales invoice PDF fallback remains as the explicit blocker above. Current-source cleanup does not remove prior values from Git history, clones, forks or caches. Historical exposure must be included in the later S0F review; this milestone does not rewrite history.
