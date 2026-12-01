# OpenCart (Frontend) — Test Case Document Overview

Source: Google Sheet "OpenCart_Test Cases" (tabs: Version History, TestCase_Scenarios, Register, Login, logout)

## Project details
- Project Name: OpenCart (Frontend)
- Client: Open Cart
- Application under test: https://demo.opencart.com
- Reference Document: FRS (Functional Requirement Specification)
- Created by: Prianti
- Creation Date: 5-Aug-2023
- Approval Date: not yet approved (DD-MM-YYYY placeholder)

## Version history
- Version 3.0, prepared by Prianti: Added Test Cases for new functionalities.

## What is in this document set
- 31 test scenarios (TS_001 to TS_031) are listed in opencart-test-scenarios.csv.
- Detailed test cases are written for only 3 of them so far:
  - TS_001 Register Functionality: 27 test cases (TC_RF_001 to TC_RF_027) in opencart-register.csv
  - TS_002 Login Functionality: 23 test cases (TC_LF_001 to TC_LF_023) in opencart-login.csv
  - TS_003 Logout Functionality: 11 test cases (TC_LG_001 to TC_LG_011) in opencart-logout.csv
- Scenarios TS_004 to TS_031 (Forgot password, Search, Product compare, Add to Cart, Wish List, Shopping cart, Checkout, My Account, Order History, Affiliate, Newsletter, Contact Us and others) have no detailed test cases in this document yet.
## Test execution results
All results below are SAMPLE results added for demonstration; they do not come from a real test run.

| Scenario | Test cases | Pass | Fail | Blocked |
|---|---|---|---|---|
| TS_001 Register | 27 | 22 | 3 (TC_RF_002, TC_RF_017, TC_RF_019) | 2 (TC_RF_010 expected result missing, TC_RF_015 no database access) |
| TS_002 Login | 23 | 18 | 4 (TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022) | 1 (TC_LF_011 test data pending) |
| TS_003 Logout | 11 | 10 | 1 (TC_LG_007) | 0 |
| Total | 61 | 50 | 8 | 3 |

## Test case priority
Every test case has a Priority of High, Medium or Low (the scenario priority P0–P4 is a separate column in the scenarios list).

| Scenario | High | Medium | Low |
|---|---|---|---|
| TS_001 Register | 11 | 6 | 10 |
| TS_002 Login | 11 | 7 | 5 |
| TS_003 Logout | 4 | 4 | 3 |
| Total | 26 | 17 | 18 |

High-priority test cases that failed (sample results): TC_RF_017, TC_LF_012, TC_LF_018, TC_LG_007.
