# Design notes

## Scope

This repository contains reusable domain logic from Relay Triage. It does not contain the Jira app, tenant configuration, notification providers, or production deployment files. The included functions are synchronous, deterministic transformations except for date calculations; callers provide their own persistence and authorization.

## Classification and priority

Text classification is keyword based and returns a category, urgency, impact, language, and a P1–P4 priority. The rules are intentionally inspectable and inexpensive. They are a starting point for a service desk, not a substitute for local policy review or human judgment.

## Workload routing

Routing ranks eligible staff by skill match, on-call status, and current load. It returns candidates and does not assign tickets. The host system decides who can see the roster and who makes the final assignment.

## SLA calendar

The calendar counts minutes inside configured business hours and workdays. Defaults use Johannesburg hours and South African public holidays. A deployment should set and verify its own calendar, time zone, holiday set, and service targets.

## Field-service job cards

Job cards are updated by returning new objects with appended history entries. The model validates ordered travel stages, monotonic odometer readings, evidence image bounds, one uniquely identified asset per transfer, and signature prerequisites. Current schema flows wait for required customer approvals and a confirmed register receipt before closing an asset transfer.

The package does not establish identity or permission. A host application must authenticate participants, authorize each transition, protect names and signature images, and retain records according to its own policy. The tests use synthetic names, keys, images, and assets only.
