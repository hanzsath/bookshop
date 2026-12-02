# S0C.6 business-profile contract

## Identity boundaries

- **Application identity:** `Bookshop Management`; used as a neutral presentation or file-metadata label when no business identity is configured.
- **Business identity:** the existing `business_info` JSON setting, resolved without inventing owner data.
- **Company identity:** existing company records and company-scoped context; unchanged.
- **Invoice identity:** values stored on an invoice remain its historical snapshot and are not refreshed from current settings.

## Existing fields

| Field | Source | Contract |
|---|---|---|
| `name` | `business_info` | Required to save the settings form and to create a new Other Invoice snapshot. |
| `tagline` | `business_info` | Optional. |
| `address` | `business_info` | Optional. |
| `phone` | `business_info` | Optional. |
| `email` | `business_info` | Optional; existing validation remains in force. |
| Logo | Existing logo settings routes | Separate existing upload and permission contract. |
| Other Invoice salesperson and bank fields | Existing Other Invoice settings | Separate existing fields; structured bank fields are preserved. |

No new settings keys, database columns, defaults or configuration records are introduced. A missing setting resolves to empty strings for the existing business settings response fields. Resolution is read-only and does not create an `app_settings` row.

## Resolution rules

1. Use configured values when present.
2. Keep stored Other Invoice snapshots authoritative for their historical output.
3. Keep missing business values empty in the editable Settings response.
4. For reports and catalogue-style documents that need a heading, use the neutral application identity for presentation only.
5. For a workflow that creates a durable Other Invoice snapshot, reject a missing business name with a configuration-required response. Do not snapshot a generic application label as the owner's identity.
6. Preserve current date, currency, number, financial calculation, permission and company-scope rules.

## Other Invoice bank compatibility

The existing structured fields remain `bankName`, `bankAccountHolderName`, `bankAccountNumber` and `bankBranch` in the current settings and snapshot contracts. Existing required-bank-details validation remains unchanged. The retired free-text account-details field is not restored. Bank values are never populated automatically.

## Owner configuration before release

Before deploying the generalized behavior to an existing installation, an authorized owner should confirm through the existing Settings interface that the business name and any required contact, logo and structured bank fields are configured. This is a release precondition, not a setting inspected or changed by S0C.6. No production settings were read.

Fresh installation remains unsupported and unverified pending the separate bootstrap and isolated PostgreSQL work.
