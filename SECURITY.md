# Security policy

The supported release line is 0.1.x. Use the latest patch in that line.

Report suspected vulnerabilities through the repository's private vulnerability reporting feature if it is enabled. Otherwise contact the maintainer privately through their public GitHub profile. Share the affected version, a concise synthetic reproduction, and the likely impact. Keep credentials, customer data, private reports and operational details out of public issues.

The application serves loopback HTTP for a trusted local workstation. Keep it local. The two recorded-mode credentials have distinct privileges. Generate both with a secure random source, keep them in private process configuration, and restart the app with new values to rotate them and invalidate browser sessions. The dashboard uses same-origin, HttpOnly, SameSite=Strict session cookies and checks the local Host header. The reporter API expects a local non-browser client.

A report's text can still carry sensitive data even when it passes schema validation. Sanitize it at the source, restrict database file access to the local account, and keep real feeds and backups outside Git. The database contains operational summaries in plaintext. Use operating-system encryption when you need data-at-rest protection. This application does not implement remote hosting, organization-level authorization, or per-project user permissions.
