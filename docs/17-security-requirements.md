# 17 · Security Requirements

> Source of truth: Notion. Created 2026-12-20.

> Collects the security rules that already govern GUDBI (from the PRD, Architecture and Testing pages) and the new ones from the business-model update. Every rule is enforced on the backend; the UI only hides.

## Identity and access

- Roles: CUSTOMER, DRIVER, COMPANY_ADMIN, STAFF (with permission flags), SUPER_ADMIN.
- Only Company Admins, authorized Staff and partner API keys create deliveries (task 136). Customers never create deliveries.
- One web app with path (later subdomain) sections. Visiting /admin, /company or a subdomain never grants access; every request is authorized by the backend from the token's role and company.
- Short-lived access tokens, rotating refresh tokens, logout revokes; rate limits on login and registration.
- Admin 2FA and password reset by OTP remain Version 2 (tasks 14, 15).

## Tenant isolation

- Every company-scoped row carries company_id and is protected by Row-Level Security; the runtime role is not a superuser.
- REST and Socket.IO rooms are authorized per delivery and per company; isolation suites (tasks 60, 87) must stay green for every new feature (messaging, reports, customers, AI).
- Reports, exports, proof-of-delivery files and AI calls are company-scoped.

## Delivery verification

- Delivery PIN generated per delivery, stored hashed, shown only to the recipient, limited attempts with lockout, never logged or sent to AI (task 140).
- Company override requires a reason and writes an audit entry.
- Track by code requires a second factor and is rate limited (task 141).

## Location and personal data

- GPS is shared only while the driver has an active delivery and stops at the final status or logout.
- No customer names, phone numbers or PINs are sent to public geocoders, routing services or AI providers whose terms allow using submitted content (Gemini unpaid tier allows product use and human review). Only place text is sent.
- Phone numbers and chat are available only while a delivery is active; proof-of-delivery images strip EXIF and use signed URLs.

## Secrets and configuration

- Secrets only in local .env (never committed) and in host secret stores (Render, Vercel, Supabase, GitHub). AI keys are backend-only.
- The release signing key stays outside the repository; creating it needs owner approval.
- Secret scanning in CI; a leaked secret is rotated immediately.

## Audit and recovery

- Audit log for sensitive actions (creation, assignment, overrides, permission changes); the runtime role cannot update or delete audit rows.
- Hosted database: scheduled logical backups and a tested restore (task 138).

## Verification

Security review and testing: task 99. AI safety suite: task 94. Tenant isolation: tasks 60 and 87.
