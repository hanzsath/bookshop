# Dashboard and global search

The Dashboard (`/`) shows operational summaries and charts returned by the API. Financial presentation depends on role; some views intentionally omit revenue and invoice amounts. Choose an available date range and company filter when shown. Date periods use the existing application behavior, including Asia/Colombo date handling in reporting. Do not compare summaries across different filters as if they were the same period.

Global search can find invoice records available to the signed-in user and opens the existing invoice detail route. Search suggestions do not expose student names in invoice suggestion labels. Viewer access is restricted to existing Sales and Students views and details. Empty results mean no matching accessible record was returned; they do not prove a record does not exist in another company.

Use the sidebar collapse/expand control to adjust workspace width. BUG-UI-001 owner acceptance is recorded, but no independent frame-time profile is claimed.
