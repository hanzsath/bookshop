# Sales and billing

## New Sale

Open **New Sale** (`/sales/new`) if the current company grants `sales:create`. Confirm the company when prompted. Select the student through the existing student search/registration and barcode controls, then choose items from the catalogue. Review quantities, packing fee where enabled, subtotal and final total before using the existing bill submission confirmation. The screen's current calculations and server validation determine accepted values; do not infer stock policy from a displayed quantity alone.

## Find and view an invoice

Open **Sales** (`/sales`) to use its existing tabs, search/date controls and pagination. Select a row to open the invoice. Financial details shown depend on existing access restrictions.

## Edit a sale

Authorized users can use the existing Edit action when it is offered. Current item rows, student identifiers and other editable fields are governed by the editor and server permissions. **Add item** appends a blank editable row, scrolls it into view and focuses its item selector. Choose an item, then review its catalogue unit price and quantity. Remove an unsaved row using its row action. Clicking Add item does not save anything; the existing **Save changes** action submits the amendment. This fix is recorded in [BUG-UI-002](../ui-modernization/BUG-UI-002-EDIT-SALE-ADD-ITEM.md).

## Void

Use the existing Void action only when permitted and after reviewing its confirmation. Voiding changes sale state and triggers existing stock/audit behavior; it is not a cosmetic deletion. If the confirmation is unavailable, contact an administrator.

Invoice numbering, calculations, permissions, stock reconciliation and API validation are application-controlled. This text does not define new cashier policy.
