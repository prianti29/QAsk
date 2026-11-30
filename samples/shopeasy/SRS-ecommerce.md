# Software Requirements Specification — ShopEasy E-commerce

Version 2.1 · Owner: Product Team

## REQ-AUTH-01 User Registration
Users can register with email and password. Password must be at least 8 characters and contain one uppercase letter, one number and one special character. A verification email is sent and the account stays inactive until the link is clicked. The link expires after 24 hours.

## REQ-AUTH-02 Login
Registered users log in with email and password. After 5 consecutive failed attempts the account is locked for 15 minutes and the user receives an email alert. "Remember me" keeps the session for 30 days; otherwise the session expires after 30 minutes of inactivity.

## REQ-AUTH-03 Password Reset
Users can request a password reset link from the login page. The link is valid for 1 hour and can be used only once. The new password cannot be the same as the last 3 passwords.

## REQ-CART-01 Add to Cart
Users can add products to the cart from the product page and the listing page. Maximum quantity per product is 10. If stock is lower than the requested quantity, show "Only X left in stock". Guest users can use the cart; the guest cart is merged into the account cart after login.

## REQ-CART-02 Coupons
One coupon code can be applied per order. Coupons have an expiry date, a minimum order value and may be limited to specific categories. Invalid or expired coupons show a clear error message. Coupon discount is applied before tax.

## REQ-PAY-01 Checkout and Payment
Supported payment methods: credit/debit card, UPI, net banking and cash on delivery (COD). COD is available only for orders below ₹10,000. Payment gateway timeout is 10 minutes; after timeout the order is cancelled and stock is released. Card details are never stored on ShopEasy servers (PCI-DSS).

## REQ-PAY-02 Refunds
Customers can request a refund within 7 days of delivery. Refunds go back to the original payment method within 5–7 business days. COD refunds are paid to the customer's bank account or as store credit. Partial refunds are supported for multi-item orders.

## REQ-ORD-01 Order Tracking
Customers see order status: Placed, Packed, Shipped, Out for delivery, Delivered, Cancelled. An SMS and email are sent at every status change. Orders can be cancelled by the customer until they are Shipped.

## REQ-SEARCH-01 Product Search
Search supports product name, brand and category, with auto-suggest after 3 characters. Results can be filtered by price, rating and brand and sorted by relevance, price and newest. Search must return results in under 2 seconds for 95% of queries.

## REQ-NFR-01 Performance
Home page loads in under 3 seconds on a 4G connection. The system supports 5,000 concurrent users during sale events.
