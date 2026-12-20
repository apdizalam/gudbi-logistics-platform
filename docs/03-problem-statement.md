# 03 · Problem Statement

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

The problem GUDBI solves is the business side of delivery: shops and companies in Borama already receive orders (in person, by phone, WhatsApp or their own website) but have no reliable way to dispatch drivers, see where parcels are, give recipients a live ETA, confirm hand-over, or report on performance. Informal addresses (landmarks, gate colours, directions from the main road) make the last mile slow. GUDBI does not sell products or take orders for businesses.

> ℹ️ These are the problems GAARSI is designed to address. They are stated as design assumptions for a portfolio project, not as measured findings: no statistics are claimed, and no specific company is said to have these problems. Validating them with real local businesses is listed as a future step.

## Problems

### 1. Limited delivery visibility

When a customer sends or expects a parcel, there is often no single place to see where it is in the process. Status is passed along by phone calls and messages, which is slow and depends on someone being available to answer.

### 2. No real-time parcel tracking

Without live location, customers cannot see where the driver is or estimate arrival, and companies cannot see the state of their fleet without contacting each driver.

### 3. Manual delivery assignment

Assigning deliveries by phone or chat makes it hard to know which driver is free, to balance work fairly, and to keep a record of who was responsible for what.

### 4. Difficult driver coordination

Drivers receive instructions from several channels, status updates are not recorded consistently, and pickup or drop-off confirmations may be missing.

### 5. Poor operational reporting

Without structured records, it is difficult to answer basic questions: how many deliveries were completed, how many failed and why, which drivers were active, how long deliveries took.

### 6. Businesses without digital logistics systems

Smaller delivery operations may run entirely on paper, spreadsheets and messaging apps, and building custom software is out of reach for them.

### 7. Companies that will not replace existing systems

Operators that already have management software need a way to benefit from customer-facing tracking and the driver app without migrating away from the tools they already rely on.

### 8. Hard-to-describe delivery locations

In places where formal street addresses and house numbers are not consistently used, locations are often described by landmarks (“near the mosque, behind the market”). This makes it hard for a driver who does not know the area to find the destination, and hard for software to geocode the address.

## Who is affected

| Group                       | Main pain points |
| --------------------------- | ---------------- |
| Customers                   | 1, 2, 8          |
| Drivers                     | 4, 8             |
| Company operators           | 3, 4, 5          |
| Businesses without software | 6                |
| Businesses with software    | 7                |

## What success looks like

A customer can request a delivery, see its status and the driver's live position, and get notified on each change. A company can assign, monitor and report on deliveries from one dashboard, or plug its own system in. A driver gets clear assignments and can find landmark-described locations.
