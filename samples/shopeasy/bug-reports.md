# Bug Reports — Sprint 14 and 15

## BUG-1042 Account not locked after 5 failed logins
Module: Auth · Severity: Critical · Status: Fixed in build 2.0.7
Steps: Enter wrong password 5 times quickly in two browser tabs.
Actual: Counter resets per tab, so the account is never locked.
Expected: Lock after 5 attempts in total (REQ-AUTH-02).
Root cause: Failed-attempt counter stored in session instead of database.

## BUG-1057 Expired coupon still applied on mobile web
Module: Coupons · Severity: High · Status: Open
Steps: On mobile browser apply coupon SAVE20 after its expiry date.
Actual: 20% discount applied.
Expected: "Coupon has expired" error.
Notes: Desktop works correctly. Expiry is checked with device time on mobile.

## BUG-1063 Guest cart items lost after login
Module: Cart · Severity: High · Status: Fixed in build 2.1.0
Steps: Add 3 items as guest, log in with Google.
Actual: Cart is empty after social login (email login works).
Expected: Guest cart merged (REQ-CART-01).

## BUG-1071 Stock not released after payment timeout
Module: Payment · Severity: Critical · Status: Open
Steps: Start UPI payment, close the UPI app, wait 10+ minutes.
Actual: Order cancelled but product stock stays reserved.
Expected: Stock released (REQ-PAY-01).
Notes: Happens only for UPI; card timeout works.

## BUG-1078 Search slow for brand filter
Module: Search · Severity: Medium · Status: In progress
Actual: Brand filter on "Electronics" takes 4–6 seconds.
Expected: Under 2 seconds (REQ-SEARCH-01). Missing database index on brand_id.

## BUG-1080 Refund amount wrong for coupon orders
Module: Refunds · Severity: High · Status: Open
Steps: Order 2 items with a 10% coupon, refund one item.
Actual: Refund is the full item price, ignoring the coupon discount.
Expected: Refund the price actually paid for that item.
