# 10 · User Flows

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Official delivery flow (replaces the customer "request a delivery" flow):

1. Business receives an order outside GUDBI.
2. Company Admin or Staff creates the delivery in the Company Dashboard (manually, or with "Create with AI" and staff confirmation).
3. Company assigns (or reassigns) a driver.
4. Driver accepts (or declines), navigates to pickup and confirms pickup.
5. Recipient is notified and sees the delivery under Incoming (or tracks by code).
6. Recipient and company watch the live map with ETA and remaining distance; they can message or call.
7. At the door the driver enters the recipient's PIN and captures proof of delivery.
8. Recipient confirms receipt in the app.
9. Company sees confirmation and proof; the delivery appears in reports.

Customer onboarding describes receiving, tracking and confirming deliveries only.

## Customer

Register → Login → Dashboard → Create Delivery → Confirm → Track → Receive Updates → Delivery Completed.

```mermaid
flowchart TD
  A[Open app] --> B{Has account?}
  B -- No --> C[Register: name, phone, password]
  B -- Yes --> D[Login]
  C --> D
  D --> E[Customer dashboard]
  E --> F[Create delivery]
  F --> G[Choose company]
  G --> H[Set pickup: pin, saved place or landmark]
  H --> I[Set destination]
  I --> J{Address unclear?}
  J -- Yes --> K[AI address helper suggests pin]
  K --> L[Customer confirms pin]
  J -- No --> M[Recipient + parcel details]
  L --> M
  M --> N[Review: route + backend-calculated fee]
  N --> O[Confirm]
  O --> P[Status: Pending]
  P --> Q[Notification: driver assigned]
  Q --> R[Track driver on live map]
  R --> S[Updates: picked up, in transit, nearby]
  S --> T{Outcome}
  T -- Delivered --> U[Delivery completed + history]
  T -- Failed --> V[Failure reason shown + company contact]
  P -.-> W[Cancel allowed before pickup]
```

**Key screens:** Welcome, Register, Login, Home, New Delivery (3 steps), Review, Delivery Detail with timeline, Live Tracking, History, Assistant, Notifications, Profile.

**Edge cases:** no active company in the area → explain and offer a later notification; location permission denied → manual pin or saved place; socket lost → "reconnecting" banner and polling.

## Driver

Login → Dashboard → View Assignment → Accept → Pickup → Start Delivery → GPS Sharing → Complete Delivery.

```mermaid
flowchart TD
  A[Login with company-issued account] --> B{First login?}
  B -- Yes --> C[Set new password]
  B -- No --> D[Driver dashboard]
  C --> D
  D --> E[Go online]
  E --> F[New assignment notification]
  F --> G[View assignment: pickup, destination, notes]
  G --> H{Accept?}
  H -- Decline --> I[Back to company queue]
  H -- Accept --> J[Status: Accepted. GPS sharing starts]
  J --> K[Navigate to pickup]
  K --> L[Mark Picked up]
  L --> M[Start delivery: In transit]
  M --> N[Navigate to destination]
  N --> O{Delivered?}
  O -- Yes --> P[Confirm recipient, mark Delivered]
  O -- No --> Q[Mark Failed + reason]
  P --> R[GPS sharing stops]
  Q --> R
  R --> D
```

**GPS rules:** permission is requested with an explanation before the first accept; sharing runs only from Accepted to a final status; a persistent notification shows while sharing; going offline stops sharing.

## Company Admin

Login → Company Dashboard → Manage Orders → Manage Drivers → Assign Delivery → Monitor Tracking → Reports.

```mermaid
flowchart TD
  A[Login] --> B{Company status}
  B -- Pending or Suspended --> X[Blocked screen with reason]
  B -- Active --> C[Company dashboard]
  C --> D[Deliveries: list, filter, detail]
  C --> E[Drivers: create, edit, availability]
  D --> F[Pending delivery]
  F --> G[Assign: list of eligible drivers]
  E --> G
  G --> H[Driver accepts]
  H --> I[Live map: monitor active deliveries]
  I --> J{Problem?}
  J -- Not accepted in time --> G
  J -- Delay or failure --> K[Contact driver, reassign or mark failed]
  J -- No --> L[Delivered]
  L --> M[Reports: daily volume, completion, failures, CSV]
```

## Super Admin

Secure Login → Super Admin Dashboard → Manage Companies → Approve Accounts → Manage Users → Platform Monitoring.

```mermaid
flowchart TD
  A[Super Admin login page] --> B[Platform overview]
  B --> C[Companies]
  C --> D[Applications queue]
  D --> E{Review}
  E -- Approve --> F[Company Active + admin notified]
  E -- Reject --> G[Rejected with reason]
  C --> H[Active company detail]
  H --> I{Action}
  I -- Suspend --> J[Logins blocked, sockets disconnected, audited]
  I -- Reactivate --> F
  B --> K[Users: search, deactivate, revoke sessions]
  B --> L[Platform monitoring: stats, AI usage]
  B --> M[Configuration: AI flag, limits]
  B --> N[Audit logs]
```

## Company registration (onboarding)

Public landing page → "Register your company" form (company name, contact, admin account, service area) → status Pending → Super Admin review → Active → admin logs into the Company Dashboard → setup checklist (pricing, first driver, optional integration).
