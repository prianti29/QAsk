# Test Plan — ShopEasy Release 2.1

## 1. Scope
In scope: authentication, cart, coupons, checkout, payments, refunds, order tracking, search.
Out of scope: seller portal, admin reports, mobile app (tested in a separate plan).

## 2. Test Approach
- Functional testing: manual + automated (Playwright) for web.
- API testing: Postman collections run in CI on every merge.
- Performance testing: JMeter load test with 5,000 virtual users before the sale event.
- Security testing: OWASP Top 10 checks on login, payment and coupon endpoints.
- Regression: full automated suite runs nightly; smoke suite runs on every deployment.

## 3. Environments
QA: qa.shopeasy.test (refreshed every Monday). Staging: staging.shopeasy.test (production-like data, masked). Payment gateway runs in sandbox mode on both.

## 4. Entry Criteria
Build deployed on QA, smoke tests passing, release notes and requirement changes shared.

## 5. Exit Criteria
- 100% of critical and high test cases executed.
- 95% pass rate overall.
- No open Critical or High bugs; Medium bugs need product owner sign-off.
- Performance targets in REQ-NFR-01 met.

## 6. Roles
QA Lead: Anita R. · Automation: Karthik S. · Performance: Meera J. · Product Owner: Rahul P.

## 7. Risks
- Payment gateway sandbox is unstable at times; keep mock gateway as a backup.
- Coupon rules changed late in the sprint; extra exploratory testing planned.
- Test data for refunds needs delivered orders; create them with the seed script.

## 8. Schedule
Test execution: 1–12 Dec. Regression: 13–15 Dec. Go/No-go meeting: 16 Dec.
