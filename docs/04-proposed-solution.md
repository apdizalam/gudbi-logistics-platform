# 04 · Proposed Solution

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Companies create and assign deliveries in one web dashboard; drivers deliver with live GPS and road-based ETA; recipients track, chat or call, and confirm with a PIN; companies get confirmation, proof of delivery and reports. Two AI helpers reduce typing and address confusion (Smart Address Assistant, AI Delivery Creation Agent), always with human confirmation and a manual fallback. The customer app no longer requests deliveries.

## Summary

GAARSI is one connected platform with four role-specific experiences on a shared, secure, multi-tenant backend.

| Problem                     | GAARSI response                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| Limited delivery visibility | Delivery record with a defined status lifecycle, visible to the customer, driver and company |
| No real-time tracking       | Driver GPS shared over Socket.IO during active deliveries, shown on a live map               |
| Manual assignment           | Company dashboard shows driver availability; admins assign in one step, with history         |
| Driver coordination         | Driver app with assignment list, accept flow, and one-tap status updates                     |
| Poor reporting              | Structured events produce basic reports: volume, completion, failures, driver activity       |
| No digital system           | Built-in Company Management Dashboard                                                        |
| Existing systems            | Integration layer: company API keys and signed webhooks                                      |
| Hard-to-describe locations  | Map pin dropping, saved places, landmark notes, and an AI address-clarification assistant    |

## Core capabilities

1. **Customer delivery requests:** pickup and destination by map pin, saved place or landmark description; parcel details; confirmation.
2. **Driver assignment and management:** company admins manage drivers and assign deliveries; drivers accept eligible assignments.
3. **Real-time GPS tracking:** location shared only while a delivery is active; authorized viewers only.
4. **Delivery status updates:** a strict state machine (see the PRD business rules), with every transition validated on the backend and logged.
5. **Company Management Dashboard:** parcels, deliveries, drivers, live map, reports, settings.
6. **Super Admin Dashboard:** a separate web app for company approval, suspension, platform users, statistics, configuration and audit logs.
7. **AI delivery assistance:** a Somali/English assistant that answers from verified backend data through defined tools, and helps clarify addresses. It never invents statuses, locations or amounts.
8. **Integration capabilities:** REST API with company-scoped API keys plus outgoing webhooks, so companies with existing systems can sync orders and receive status events.
9. **Notifications:** in-app and push notifications for status changes and assignments.
10. **Basic operational reports:** daily and weekly counts, completion rate, failure reasons, active drivers.

## Two company models

|                               | Built-in model              | Integrated model                                                                                    |
| ----------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| Who                           | Companies without software  | Companies with their own system                                                                     |
| Orders enter via              | Customer app and dashboard  | Their system calls the GAARSI API                                                                   |
| Operations run in             | GAARSI Company Dashboard    | Their own system, dashboard optional                                                                |
| Status updates reach them via | Dashboard and notifications | Signed webhooks                                                                                     |
| MVP status                    | Full                        | API keys and webhooks with a mock partner only; no real external integrations without authorization |

## Resilience

- **AI is optional.** If the AI provider is unavailable, out of quota or disabled, the assistant shows a clear fallback (“The assistant is unavailable. Here is your delivery status: …”) built from backend data, and every other feature continues to work.
- **Realtime degrades to polling.** If the socket connection drops, the app reconnects with backoff and falls back to periodic REST polling for status.
- **Location gaps are explicit.** The map shows “last updated 2 min ago” rather than pretending a stale position is live.

## Why this approach

A single backend with strict tenant isolation keeps the data model consistent across four experiences and makes security testable in one place. Separating the Super Admin app from the Company app reduces the risk of privilege confusion and keeps each navigation focused. Using open map data (OpenStreetMap + PostGIS) and a free-first stack keeps the project buildable without a budget.
