# Maintenance Mode operating procedure

Use Maintenance Mode only after confirming the application is idle. It prevents
new protected API requests from entering business routes; it does not drain,
cancel, or wait for requests that already passed the middleware. An in-flight
request may finish after Maintenance Mode is enabled. External database writers
and uncoordinated background jobs are not stopped by this application control.

1. Notify users that maintenance is planned and ask them to finish their work.
2. Confirm users have completed business operations and signed out where
   practical.
3. Check for known imports, scheduled/background writes, and other business
   operations. Wait for them to finish; stop or coordinate them through their
   separately approved operational procedures.
4. Enable Maintenance Mode in the authorized maintenance settings page. Set the
   message and optional estimated duration. The estimate is informational; its
   expiry does not disable maintenance.
5. Confirm the public maintenance status reports `enabled: true` and verify a
   protected business request is rejected with HTTP 503 and
   `MAINTENANCE_MODE`. Do not use a business mutation as the verification.
6. Perform only separately authorized backup and maintenance operations.
7. Verify application health and the required read-only functionality while
   maintenance remains enabled.
8. Disable Maintenance Mode from the authorized settings page and confirm the
   public status reports `enabled: false`.
9. Notify users that the system is available again.

The middleware applies to new requests after it observes enabled maintenance.
It is not a transaction coordinator: requests already in progress may commit
after activation. Direct database access, external SQL clients, and writers
that bypass the application middleware are outside its protection. Plan the
idle window accordingly.
