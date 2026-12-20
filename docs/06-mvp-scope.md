# 06 · MVP Scope

> Source of truth: Notion. Exported 2026-12-14; rewritten 2026-12-20 for the official business model.

> The MVP covers four roles and two AI features. Anything not listed here is Version 2 or later. Scope changes must update this page first. GUDBI is a multi-tenant delivery management and real-time tracking platform for businesses. It is not a marketplace.

## Business model (official workflow)

1. A business receives an order outside GUDBI (shop, phone, WhatsApp, website).
2. A Company Admin or authorized Staff member creates the delivery in the Company Dashboard (or through the company's partner API key).
3. The company assigns a driver.
4. The driver accepts and collects the parcel.
5. The customer (recipient) is notified.
6. The customer and the company monitor the delivery in real time.
7. The driver completes the delivery with the recipient's delivery PIN and proof of delivery.
8. The recipient confirms receipt.
9. The company receives the confirmation.

Not in GUDBI: marketplace, product listings, carts, inventory, product checkout, in-app purchasing, customer-side delivery creation.

## Customer — Flutter

- [ ] Registration and login
- [ ] Incoming deliveries addressed to me
- [ ] Track by tracking code (with authorization)
- [ ] Real-time tracking: live map, ETA and remaining road distance (real routing only)
- [ ] Driver information, call driver, in-app messaging
- [ ] Notifications (in-app)
- [ ] Delivery history
- [ ] Request cancellation of a delivery (the company approves or rejects it)
- [ ] Delivery verification PIN and receipt confirmation
- [ ] Saved addresses with city, district, neighbourhood and landmark; profile photo and personal info
- [ ] Somali and English

## Driver — Flutter

- [ ] Login (company-issued account) and profile
- [ ] Online/offline
- [ ] Assigned deliveries; accept or decline
- [ ] Pickup confirmation
- [ ] Navigation to pickup and destination (road route)
- [ ] GPS sharing during active deliveries only
- [ ] Status updates; contact the customer
- [ ] Delivery PIN verification and proof of delivery
- [ ] Delivery history

## Company — Web (unified Next.js app)

- [ ] Unified login and company registration
- [ ] Overview dashboard
- [ ] Create and manage deliveries (the only place people create deliveries)
- [ ] Assign and reassign drivers
- [ ] Approve or reject customer cancellation requests
- [ ] Driver, staff (permissions) and customer management
- [ ] Live monitoring: active driver locations, remaining distance and ETA, delayed deliveries
- [ ] Delivery confirmation and proof of delivery
- [ ] Notifications
- [ ] Reports: daily, weekly, monthly, yearly and custom ranges; totals, completed, failed/cancelled, driver performance, average delivery time, success rate, delivery fees; PDF and Excel export (computed in PostgreSQL, no AI)
- [ ] Settings (pricing, API keys and webhook)

## Super Admin — Web (same app, separate role area)

- [ ] Manage companies; approve, activate or suspend
- [ ] Manage platform users
- [ ] Platform-wide statistics and configuration
- [ ] Audit log review

The Company Dashboard and the Super Admin Dashboard become **one Next.js application** with shared authentication, a shared design system and role-based navigation (task 137). Every permission and company isolation check is enforced by the backend; visiting another section's path or subdomain never grants access.

## AI — MVP (exactly two features)

- [ ] **01 Smart Address Assistant**: informal Somali/English addresses to structured address, candidate locations, clarification questions, landmark suggestions, pin confirmation, final-mile driver instructions. Never invents exact coordinates.
- [ ] **02 AI Delivery Creation Agent**: "Create with AI" in the Company Dashboard from WhatsApp/Somali/English text first, then voice and invoice/receipt images. Fills the form; staff confirmation is required before a delivery exists.

The core platform works fully without AI (manual fallback). No paid AI, no general chatbot, no AI-generated standard reports.

## Cross-cutting MVP requirements

- [ ] Multi-tenant isolation enforced on the backend and proven by tests
- [ ] Audit logging of sensitive actions
- [ ] Somali and English UI strings
- [ ] Native local setup guide (Windows: PostgreSQL + PostGIS service)
- [ ] CI with lint, type check and tests
- [ ] Mock partner integration demo (API key + webhook)
- [ ] Zero monthly cost for development, demos and testing (see [18 Cost Planning](18-cost-planning.md))

## Excluded from MVP

Tracked as Future Enhancement tasks and on **[16 · Future Enhancements](16-future-enhancements.md)**:

- Online payment gateways
- Advanced route optimization
- Machine-learning ETA prediction
- Warehouse management
- Complex financial accounting
- Loyalty systems
- Advanced analytics
- Production integrations with real external companies without authorization

## Version 2 candidates (after MVP release)

Password reset by OTP · 2FA for admins · customer ratings · SMS notifications (paid, needs approval) · push notifications (FCM, needs approval) · offline queue for driver status updates · multi-stop deliveries.

Moved into the MVP on 2026-12-20: proof of delivery (task 16). Dashboard dark mode was brought forward by owner decision 2026-12-18.
