# S0C.3 — Direct sale-company foreign key candidate

## Decision

Do not add a direct `sales.company_id -> companies.id` FK to the prerequisite or supported forward migration sequence in S0C.3. Preserve the existing composite tenant constraint `sales(company_id, student_id) -> students(company_id, id)` unchanged. The direct FK remains a candidate for isolated PostgreSQL verification and explicit owner approval.

## Source-derived assessment

| Topic | Assessment |
|---|---|
| Existing relationship | `sales.company_id` and `sales.student_id` are non-null, and the composite FK requires the selected student to belong to that same company. `students.company_id` itself references `companies.id`. |
| Referential action | A new FK with default `NO ACTION` would be the conservative candidate. `CASCADE` could delete or alter sales unexpectedly and is not proposed. Existing company deletion is already constrained by students and other company-scoped rows. |
| Nullable behavior | The source schema defines `sales.company_id` as `NOT NULL`, so this FK would apply to every sale; nullable semantics are not needed for this column. Verify this against the exact catalog before considering migration. |
| Redundancy | Given the existing non-null composite FK and student-to-company FK, a direct company FK is logically redundant for referential integrity, but makes the Prisma `Sale.company` relation explicit in PostgreSQL. Do not remove the composite relationship as a simplification. |
| Constraint naming | Select one stable, explicit name only after comparing naming conventions and checking for an existing equivalent object. Duplicate/ambiguous constraint state must fail closed. |
| Prisma compatibility | `Sale` in `backend/prisma/schema.prisma` declares a direct company relation. A direct database FK may improve model/catalog parity, but requires Prisma schema validation and migration-diff review in an isolated environment. |
| Validation and locking | A normal `ADD CONSTRAINT ... FOREIGN KEY` validates existing rows and can scan/lock the sales table. A `NOT VALID` then `VALIDATE CONSTRAINT` strategy has different lock behavior and must be assessed on PostgreSQL 16; neither form is selected here. |
| Existing data | No production or database records were inspected. Compatibility of any existing deployment is unknown. A migration must preflight orphan conditions without changing rows and must not silently repair them. |
| Future upgrades | The constraint must be represented consistently in Prisma and the canonical schema; it must not be added only to one installation path. Existing installations require a forward-only migration with an exact idempotency/shape contract. |

## Evidence required before approval

On a disposable PostgreSQL 16 instance with synthetic records only, verify the composite FK and proposed direct FK together, referential action, nullability, name, Prisma schema comparison, migration lock/validation approach, absent/exact/incompatible constraint states, and that mismatched company/student records remain rejected. Do not test against production. The owner must approve the business/schema change before it enters the supported chain.
