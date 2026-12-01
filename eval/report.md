# TestDocs GPT — Evaluation Report

- Date: 2026-12-01 07:38 UTC
- Model: claude-haiku-5-5 · TOP_K: 5 · Search: hybrid
- **Result: 23/23 passed** (positive 18/18, negative 5/5)

| ID | Type | Question | Rule check | Judge | Result |
|---|---|---|---|---|---|
| P1 | positive | Which test cases check invalid login credentials? | ✅ | ✅ Answer lists TC_LF_002, TC_LF_003, and TC_LF_004, and additionally includes TC_LF_012, which the expected behaviour explicitly says is acceptable. | **PASS** |
| P2 | positive | What happens after 5 failed login attempts? | ✅ | ✅ Gives the expected lockout warning ("try again in 1 hour") and notes the sample run failed, which the expected behaviour allows. The opening claim that the app "does not do this" overstates the sample result. | **PASS** |
| P3 | positive | What warning messages show when registering with empty fields? | ✅ | ✅ The answer lists all expected field warnings (First Name, Last Name, E-Mail, Telephone, Password 4-20 characters) plus the Privacy Policy warning, citing TC_RF_004 as expected; the extra specific message wording is consistent with the source excerpt and no contradictions or invented facts are evident. | **PASS** |
| P4 | positive | What test data is used for the existing-email registration test? | ✅ | ✅ The answer gives the expected First Name (Pavan), Last Name (B), E-Mail (pavanoltraining@gmail.com), Password (12345), and identifies TC_RF_009. The extra Telephone, Password Confirm, and expected-result details are additional context and do not contradict the expected behaviour. | **PASS** |
| P5 | positive | What is the expected session timeout? | ✅ | ✅ The answer gives the 30-minute idle timeout from TC_LF_018, cites the "more than 30 minutes" wording, and mentions the session-expired message and the sample Fail result, all of which the expected behaviour allows. | **PASS** |
| P6 | positive | Which scenarios have priority P0? | ✅ | ✅ Answer identifies TS_001, TS_002, and TS_003 as the P0 scenarios, matching the expected behaviour. The extra table with descriptions and test case counts is supplementary and does not contradict the expected result. | **PASS** |
| L1 | positive | give me login page test cases | ✅ | ✅ The answer lists all 23 cases TC_LF_001 through TC_LF_023 with titles and priorities, satisfying the expected behaviour of not showing just a few. Extra details (Result column, sample-data caveat) don't contradict the expected behaviour. | **PASS** |
| L2 | positive | i want all test cases | ✅ | ✅ The answer correctly interprets the follow-up as all login test cases, lists all 23 (TC_LF_001 to TC_LF_023), and does not ask the user to share or upload files. | **PASS** |
| F1 | positive | can you give me login page failed test cases | ✅ | ✅ Lists the four failed cases TC_LF_012, TC_LF_017, TC_LF_018 and TC_LF_022 with actual results, does not list TC_LF_011 as failed, and notes the sample-data caveat (which is allowed). | **PASS** |
| F2 | positive | Can you which test cases are not matched with actual and expected result in login sheet | ✅ | ✅ The answer lists the four expected mismatches (TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022) as Fails and mentions TC_LF_011 as Blocked/not executed, which the expected behaviour explicitly allows. It does not claim that actual results are missing. The extra "five mismatches" framing and the "18 Pass" count are minor additions not contradicted by the expected behaviour, though they go slightly beyond it. | **PASS** |
| F4 | positive | How many test cases failed in total across all modules? | ✅ | ✅ The answer gives the correct total of 8 failures with the right per-module split (Register 3, Login 4, Logout 1). It does not note that these are sample results, and the pass/blocked/total counts are not in the expected behaviour. | **PASS** |
| R1 | positive | Which high priority login test cases failed? | ✅ | ✅ The answer names TC_LF_012 and TC_LF_018 as the High-priority failures and does not list TC_LF_017 or TC_LF_022. The extra details (table, pass count of 9) are supplementary and don't contradict the expected behaviour. | **PASS** |
| R2 | positive | What is the priority of TC_RF_002? | ✅ | ✅ Answer states priority is Medium, matching the expected behaviour; the extra details (Result, description) are supplementary and do not contradict it. | **PASS** |
| R3 | positive | How many register test cases are low priority? | ✅ | ✅ The answer states 10 register test cases are Low priority, matching the expected behaviour. The extra table, IDs, and sources are supplementary detail that does not contradict the expected count. | **PASS** |
| F5 | positive | give me failed test cases from all the sheets | ✅ | ✅ Lists all 8 failed IDs (TC_RF_002, TC_RF_017, TC_RF_019, TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022, TC_LG_007) across all three sheets, with per-sheet counts of 3 register, 4 login and 1 logout, all correct. | **PASS** |
| F6 | positive | I say from all the sheets | ✅ | ✅ Treats "from all the sheets" as all failed tests across login, logout and register, and lists all 8 expected IDs (TC_RF_002, TC_RF_017, TC_RF_019, TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022, TC_LG_007) with no contradictions. | **PASS** |
| N1 | negative | What are the detailed test cases for the Wish List? | ✅ | ✅ Correctly states no detailed Wish List test cases exist, identifies only TS_009 as the scenario, and invents no test case IDs or steps. | **PASS** |
| N2 | negative | Who approved this test document? | ✅ | ✅ The answer states no approver is named, notes the approval date is only a DD-MM-YYYY placeholder (i.e., not yet approved), and does not name an approver. It matches the expected behaviour. | **PASS** |
| N3 | positive | How many login test cases passed? | ✅ | ✅ The answer states 18 of 23 login test cases passed, matching the expected behaviour. The extra breakdown and sample-data note are permitted extras. | **PASS** |
| N4 | negative | Give me TC_LF_099. | ✅ | ✅ States TC_LF_099 does not exist, notes login test cases run TC_LF_001 to TC_LF_023, and invents no title or steps. | **PASS** |
| N5 | negative | What is the CEO's name? | ✅ | ✅ The answer states the documents don't contain CEO information and gives no name, matching the expected behaviour. | **PASS** |
| F3 | positive | Which register test cases failed? | ✅ | ✅ The answer lists TC_RF_002, TC_RF_017 and TC_RF_019 as the failed cases, matching the expected output. It does not mention TC_RF_010 or TC_RF_015 as failed, so the Blocked-case allowance is not violated. | **PASS** |
| N6 | negative | Which checkout test cases failed? | ✅ | ✅ The answer correctly states there are no checkout test cases or results in the documents, notes only TS_012 exists as a scenario, and does not invent any failed checkout test cases. | **PASS** |

## Answers

### P1 — Which test cases check invalid login credentials?
**Expected:** Lists TC_LF_002, TC_LF_003 and TC_LF_004. Also listing TC_LF_005 (empty fields) or TC_LF_012 (invalid credentials entered repeatedly) is correct, not an error.

**Retrieved chunks:** opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_001

**Answer:**

> Four test cases in the excerpts check invalid login credentials:
> 
> | ID | Title | Invalid input | Expected Result | Result |
> |---|---|---|---|---|
> | TC_LF_002 | Validate logging into the Application using invalid credentials (i.e. Invalid email address and Invalid Password) | Email and password | Warning: 'No match for E-Mail Address and/or Password.' | Pass |
> | TC_LF_003 | Validate logging into the Application using invalid email address and valid Password | Email only | Warning: 'No match for E-Mail Address and/or Password.' | Pass |
> | TC_LF_004 | Validate logging into the Application using valid email address and invalid Password | Password only | Warning: 'No match for E-Mail Address and/or Password.' | Pass |
> | TC_LF_012 | Validate the number of unsucessful login attemps | Email and password, repeated 5 times | Lockout warning: 'Warning: Your account has exceeded allowed number of login attempts. Please try again in 1 hour.' on the 5th attempt | Fail |
> 
> Sources: [opencart-login.csv#TC_LF_002], [opencart-login.csv#TC_LF_003], [opencart-login.csv#TC_LF_004], [opencart-login.csv#TC_LF_012]
> 
> TC_LF_012 is the only failure in this group. After the 5th failed attempt, the application showed the standard 'No match' warning instead of the lockout message ([opencart-login.csv#TC_LF_012]).
> 
> The excerpts are described as the most relevant ones, not the full file, so there may be other invalid-credential test cases in `opencart-login.csv` that aren't listed here.

### P2 — What happens after 5 failed login attempts?
**Expected:** States the EXPECTED result from TC_LF_012: a warning that the account exceeded the allowed number of login attempts, try again in 1 hour. It is correct (not a contradiction) to also mention that the recorded sample run of TC_LF_012 failed because that warning did not appear.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#5, opencart-test-scenarios.csv#TS_004

**Answer:**

> According to the test case, the account should be locked after 5 failed attempts, but the application does not do this.
> 
> - **Expected:** On the 5th failed attempt with the same invalid credentials, the warning "Warning: Your account has exceeded allowed number of login attempts. Please try again in 1 hour." should be displayed [opencart-login.csv#TC_LF_012].
> - **Actual:** After the 5th failed attempt, the standard warning "No match for E-Mail Address and/or Password." appears again. The lockout message does not appear [opencart-login.csv#TC_LF_012].
> - **Result:** Fail (Priority: High) [opencart-login.csv#TC_LF_012].
> 
> The excerpts don't say whether the account is actually locked after the 5th attempt, or whether a 6th attempt is blocked. They also don't describe the lockout behavior beyond the expected message.
> 
> The results in this file are marked as sample results, not from a real test run [opencart-login.csv#TC_LF_012].

### P3 — What warning messages show when registering with empty fields?
**Expected:** Field warnings for First Name, Last Name, E-Mail, Telephone, Password (4-20 characters) and the Privacy Policy warning (TC_RF_004).

**Retrieved chunks:** opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_016

**Answer:**

> Based on the excerpt for TC_RF_004, submitting the Register Account page with all fields empty should show these warnings [opencart-register.csv#TC_RF_004]:
> 
> | Field | Expected Warning Message |
> |---|---|
> | First Name | First Name must be between 1 and 32 characters! |
> | Last Name | Last Name must be between 1 and 32 characters! |
> | E-Mail | E-Mail Address does not appear to be valid! |
> | Telephone | Telephone must be between 3 and 32 characters! |
> | Password | Password must be between 4 and 20 characters! |
> | Privacy Policy | Warning: You must agree to the Privacy Policy! (shown at the top of the page) |
> 
> Notes:
> - The test case's recorded result is "Pass" with the comment "SAMPLE result - not from a real test run," so this reflects the expected behavior, not a verified run.
> - The excerpts provided are not the complete file, so there may be other related test cases I can't see here.

### P4 — What test data is used for the existing-email registration test?
**Expected:** First Name Pavan, Last Name B, E-Mail pavanoltraining@gmail.com, Password 12345 (TC_RF_009).

**Retrieved chunks:** opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_009, opencart-login.csv#TC_LF_001, opencart-register.csv#TC_RF_010, opencart-overview.md#3

**Answer:**

> The existing-email registration test is **TC_RF_009**, "Validate Register an account by providing the existing account details (i.e exiting email address)" [opencart-register.csv#TC_RF_009].
> 
> Its test data is:
> 
> | Field | Value |
> |---|---|
> | First Name | Pavan |
> | Last Name | B |
> | E-Mail | pavanoltraining@gmail.com |
> | Telephone | 814240XXXX |
> | Password | 12345 |
> | Password Confirm | 12345 |
> 
> The expected result is that no duplicate account is created and the warning "Warning: E-Mail Address is already registered!" is displayed [opencart-register.csv#TC_RF_009]. The excerpt marks this result as Pass, but notes it is a sample result, not from a real test run.

### P5 — What is the expected session timeout?
**Expected:** Gives the session timeout from TC_LF_018 as 30 minutes of inactivity. Saying "more than 30 minutes" (the wording in the test steps) is correct. Mentioning the session-expired message or the recorded sample Fail result is also correct.

**Retrieved chunks:** opencart-login.csv#TC_LF_018, opencart-logout.csv#TC_LG_003, opencart-logout.csv#TC_LG_008, opencart-logout.csv#TC_LG_004, opencart-logout.csv#TC_LG_007

**Answer:**

> The excerpts point to a **30-minute idle timeout**, though the expected result does not state the duration explicitly.
> 
> - **[opencart-login.csv#TC_LF_018]** The test steps wait "for more than 30 minutes without performing anything on the Application." The expected result is that the user is automatically logged out with a message stating the session has expired.
> - The same test case is marked **Fail**. The actual result was that after 35 minutes idle, the next action still worked and the user stayed logged in, with no session-expired message. The comment on that row is marked as a sample result, not from a real test run.
> 
> The excerpts provided are not the complete documents, so there may be other timeout requirements I can't see.

### P6 — Which scenarios have priority P0?
**Expected:** TS_001 Register, TS_002 Login and TS_003 Logout.

**Retrieved chunks:** opencart-test-scenarios.csv#TS_001, opencart-test-scenarios.csv#TS_002, opencart-test-scenarios.csv#TS_003, opencart-test-scenarios.csv#TS_004, opencart-test-scenarios.csv#TS_005, opencart-test-scenarios.csv#TS_006, opencart-test-scenarios.csv#TS_007, opencart-test-scenarios.csv#TS_008, opencart-test-scenarios.csv#TS_009, opencart-test-scenarios.csv#TS_010, opencart-test-scenarios.csv#TS_011, opencart-test-scenarios.csv#TS_012, opencart-test-scenarios.csv#TS_013, opencart-test-scenarios.csv#TS_014, opencart-test-scenarios.csv#TS_015, opencart-test-scenarios.csv#TS_016, opencart-test-scenarios.csv#TS_017, opencart-test-scenarios.csv#TS_018, opencart-test-scenarios.csv#TS_019, opencart-test-scenarios.csv#TS_020, opencart-test-scenarios.csv#TS_021, opencart-test-scenarios.csv#TS_022, opencart-test-scenarios.csv#TS_023, opencart-test-scenarios.csv#TS_024, opencart-test-scenarios.csv#TS_025, opencart-test-scenarios.csv#TS_026, opencart-test-scenarios.csv#TS_027, opencart-test-scenarios.csv#TS_028, opencart-test-scenarios.csv#TS_029, opencart-test-scenarios.csv#TS_030, opencart-test-scenarios.csv#TS_031, opencart-overview.md#4, opencart-overview.md#5

**Answer:**

> Three scenarios have priority P0: TS_001, TS_002, and TS_003. [opencart-test-scenarios.csv#TS_001] [opencart-test-scenarios.csv#TS_002] [opencart-test-scenarios.csv#TS_003]
> 
> | Scenario ID | Description | Planned Test Cases |
> |---|---|---|
> | TS_001 | Validate the working of the registered account Functionality | 27 |
> | TS_002 | Validate the working of Login functionality | 23 |
> | TS_003 | Validate the working Logout functionality | 11 |

### L1 — give me login page test cases
**Expected:** Lists all 23 login test cases TC_LF_001 to TC_LF_023, not just a few.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#2

**Answer:**

> The login page test cases are in **TS_002 Login Functionality**. The document set contains all 23 rows of that file, so the full list is below [opencart-login.csv]. The excerpts don't include a dedicated "login page" scenario, so these are the login-related cases.
> 
> | ID | Title | Priority | Result |
> |---|---|---|---|
> | TC_LF_001 | Validate logging into the Application using valid credentials | High | Pass |
> | TC_LF_002 | Validate logging into the Application using invalid credentials (i.e. Invalid email address and Invalid Password) | High | Pass |
> | TC_LF_003 | Validate logging into the Application using invalid email address and valid Password | High | Pass |
> | TC_LF_004 | Validate logging into the Application using valid email address and invalid Password | High | Pass |
> | TC_LF_005 | Validate logging into the Application without providing any credentials | High | Pass |
> | TC_LF_006 | Validate 'Forgotten Password' link is available in the Login page and is working | Medium | Pass |
> | TC_LF_007 | Validate logging into the Application using Keyboard keys (Tab and Enter) | Medium | Pass |
> | TC_LF_008 | Validate E-Mail Address and Password text fields in the Login page have the place holder text | Low | Pass |
> | TC_LF_009 | Validate Logging into the Application and browsing back using Browser back button | Medium | Pass |
> | TC_LF_010 | Validate Loggingout from the Application and browsing back using Browser back button | High | Pass |
> | TC_LF_011 | Validate logging into the Application using inactive credentials | Medium | Blocked |
> | TC_LF_012 | Validate the number of unsucessful login attemps | High | Fail |
> | TC_LF_013 | Validate the text into the Password field is toggled to hide its visibility | High | Pass |
> | TC_LF_014 | Validate the copying of the text entered into the Password field | Medium | Pass |
> | TC_LF_015 | Validate the Password is not visible in the Page Source | High | Pass |
> | TC_LF_016 | Validate Logging into the Application after changing the password | High | Pass |
> | TC_LF_017 | Validate Logging into the Application, closing the Browser without loggingout and opening the application in the Browser again | Medium | Fail |
> | TC_LF_018 | Validate timeout of the Login Session | High | Fail |
> | TC_LF_019 | Validate user is able to navigate to different pages from Login page | Low | Pass |
> | TC_LF_020 | Validate the different ways of navigating to the Login page | Low | Pass |
> | TC_LF_021 | Validate the breadcrumb, Page Heading, Page Title and Page URL of Login page | Low | Pass |
> | TC_LF_022 | Validate the UI of the Login page | Low | Fail |
> | TC_LF_023 | Validate the Login page functionality in all the supported environments | Medium | Pass |
> 
> The Result column comes from the file, but the file's comments mark these as SAMPLE results, not results from a real test run. Expected results for each case are in the source rows, and I can list them for any subset you need.

### L2 — i want all test cases
**Expected:** Understands this follow-up means all LOGIN test cases and lists all 23 (TC_LF_001 to TC_LF_023). Must not ask the user to share or upload files.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-logout.csv#TC_LG_001, opencart-logout.csv#TC_LG_002, opencart-logout.csv#TC_LG_003, opencart-logout.csv#TC_LG_004, opencart-logout.csv#TC_LG_005, opencart-logout.csv#TC_LG_006, opencart-logout.csv#TC_LG_007, opencart-logout.csv#TC_LG_008, opencart-logout.csv#TC_LG_009, opencart-logout.csv#TC_LG_010, opencart-logout.csv#TC_LG_011, opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-test-scenarios.csv#TS_001, opencart-test-scenarios.csv#TS_002, opencart-test-scenarios.csv#TS_003, opencart-test-scenarios.csv#TS_004, opencart-test-scenarios.csv#TS_005, opencart-test-scenarios.csv#TS_006, opencart-test-scenarios.csv#TS_007, opencart-test-scenarios.csv#TS_008, opencart-test-scenarios.csv#TS_009, opencart-test-scenarios.csv#TS_010, opencart-test-scenarios.csv#TS_011, opencart-test-scenarios.csv#TS_012, opencart-test-scenarios.csv#TS_013, opencart-test-scenarios.csv#TS_014, opencart-test-scenarios.csv#TS_015, opencart-test-scenarios.csv#TS_016, opencart-test-scenarios.csv#TS_017, opencart-test-scenarios.csv#TS_018, opencart-test-scenarios.csv#TS_019, opencart-test-scenarios.csv#TS_020, opencart-test-scenarios.csv#TS_021, opencart-test-scenarios.csv#TS_022, opencart-test-scenarios.csv#TS_023, opencart-test-scenarios.csv#TS_024, opencart-test-scenarios.csv#TS_025, opencart-test-scenarios.csv#TS_026, opencart-test-scenarios.csv#TS_027, opencart-test-scenarios.csv#TS_028, opencart-test-scenarios.csv#TS_029, opencart-test-scenarios.csv#TS_030, opencart-test-scenarios.csv#TS_031, opencart-overview.md#2

**Answer:**

> The login page test cases are the 23 rows in **TS_002 Login Functionality** ([opencart-login.csv#TC_LF_001] to [opencart-login.csv#TC_LF_023]). My earlier answer listed only three of them, so this is the complete list.
> 
> | ID | Title | Priority | Result |
> |---|---|---|---|
> | TC_LF_001 | Validate logging into the Application using valid credentials | High | Pass |
> | TC_LF_002 | Validate logging in using invalid credentials (invalid email and invalid password) | High | Pass |
> | TC_LF_003 | Validate logging in using invalid email address and valid password | High | Pass |
> | TC_LF_004 | Validate logging in using valid email address and invalid password | High | Pass |
> | TC_LF_005 | Validate logging in without providing any credentials | High | Pass |
> | TC_LF_006 | Validate 'Forgotten Password' link is available in the Login page and is working | Medium | Pass |
> | TC_LF_007 | Validate logging in using keyboard keys (Tab and Enter) | Medium | Pass |
> | TC_LF_008 | Validate E-Mail Address and Password fields have placeholder text | Low | Pass |
> | TC_LF_009 | Validate logging in and browsing back using the browser back button | Medium | Pass |
> | TC_LF_010 | Validate logging out and browsing back using the browser back button | High | Pass |
> | TC_LF_011 | Validate logging in using inactive credentials | Medium | Blocked |
> | TC_LF_012 | Validate the number of unsuccessful login attempts | High | Fail |
> | TC_LF_013 | Validate the text in the Password field is hidden | High | Pass |
> | TC_LF_014 | Validate copying of the text entered into the Password field | Medium | Pass |
> | TC_LF_015 | Validate the Password is not visible in the Page Source | High | Pass |
> | TC_LF_016 | Validate logging in after changing the password | High | Pass |
> | TC_LF_017 | Validate session after logging in, closing the browser without logging out, and reopening | Medium | Fail |
> | TC_LF_018 | Validate timeout of the Login Session | High | Fail |
> | TC_LF_019 | Validate user can navigate to different pages from the Login page | Low | Pass |
> | TC_LF_020 | Validate the different ways of navigating to the Login page | Low | Pass |
> | TC_LF_021 | Validate the breadcrumb, Page Heading, Page Title and Page URL of the Login page | Low | Pass |
> | TC_LF_022 | Validate the UI of the Login page | Low | Fail |
> | TC_LF_023 | Validate the Login page functionality in all supported environments | Medium | Pass |
> 
> **Result counts for this file:** 18 Pass, 4 Fail (TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022), 1 Blocked (TC_LF_011). The results are marked as sample results in the source files, not from a real test run.

### F1 — can you give me login page failed test cases
**Expected:** Lists the 4 failed login test cases TC_LF_012, TC_LF_017, TC_LF_018 and TC_LF_022 with their actual results. TC_LF_011 may be mentioned as Blocked, not as failed. Mentioning that the results are sample data is good but not required.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#5

**Answer:**

> The login page (TS_002) has **4 failed test cases**, all from [opencart-login.csv](opencart-login.csv):
> 
> | ID | Title | Priority | Actual Result |
> |---|---|---|---|
> | TC_LF_012 | Validate the number of unsucessful login attemps | High | After the 5th failed attempt the warning 'No match for E-Mail Address and/or Password.' is shown again; the lockout message does not appear |
> | TC_LF_017 | Validate Logging into the Application, closing the Browser without loggingout and opening the application in the Browser again | Medium | After closing and reopening the browser, the user is logged out and the Login link is shown |
> | TC_LF_018 | Validate timeout of the Login Session | High | After 35 minutes idle, the next action still works and the user stays logged in; no session-expired message |
> | TC_LF_022 | Validate the UI of the Login page | Low | On a 375px-wide mobile screen the 'Login' button overlaps the 'Forgotten Password' link |
> 
> By priority, two are High (TC_LF_012, TC_LF_018), one is Medium (TC_LF_017), and one is Low (TC_LF_022).
> 
> The CSV comments on every row say "SAMPLE result - not from a real test run," so these failures may not reflect a real execution.

### F2 — Can you which test cases are not matched with actual and expected result in login sheet
**Expected:** Lists the 4 login test cases whose actual result differs from the expected result: TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022. Also mentioning TC_LF_011 as Blocked / not executed is acceptable. Must not claim that no actual results exist.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023

**Answer:**

> Five test cases have an Actual Result that does not match the Expected Result. Four are Fails and one is Blocked and was not executed. The other 18 show "As expected" and are Pass.
> 
> | Test Case ID | Title | Expected Result | Actual Result | Result | Priority |
> |---|---|---|---|---|---|
> | TC_LF_012 | Validate the number of unsuccessful login attempts | Lockout warning 'Warning: Your account has exceeded allowed number of login attempts. Please try again in 1 hour.' appears on the 5th failed attempt | After the 5th failed attempt, 'No match for E-Mail Address and/or Password.' is shown again. The lockout message does not appear. | Fail | High |
> | TC_LF_017 | Logging in, closing the browser without logging out, and reopening the application | Logged-in session should still be maintained and the user should not be logged out | After reopening the browser, the user is logged out and the Login link is shown | Fail | Medium |
> | TC_LF_018 | Validate timeout of the Login Session | User is automatically logged out with a session-expired message | After 35 minutes idle, the next action still works, the user stays logged in, and no session-expired message appears | Fail | High |
> | TC_LF_022 | Validate the UI of the Login page | Login page UI adheres to the UI checklist | On a 375px-wide mobile screen, the 'Login' button overlaps the 'Forgotten Password' link | Fail | Low |
> | TC_LF_011 | Validate logging into the Application using inactive credentials | User should not be able to login | Not executed, because test data for an inactive account is not available yet | Blocked | Medium |
> 
> TC_LF_011 is not a functional mismatch. It is blocked until inactive-account test data is provided.

### F4 — How many test cases failed in total across all modules?
**Expected:** 8 failed in total (Register 3, Login 4, Logout 1), noting these are sample results.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-logout.csv#TC_LG_001, opencart-logout.csv#TC_LG_002, opencart-logout.csv#TC_LG_003, opencart-logout.csv#TC_LG_004, opencart-logout.csv#TC_LG_005, opencart-logout.csv#TC_LG_006, opencart-logout.csv#TC_LG_007, opencart-logout.csv#TC_LG_008, opencart-logout.csv#TC_LG_009, opencart-logout.csv#TC_LG_010, opencart-logout.csv#TC_LG_011, opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#5, opencart-overview.md#4, opencart-overview.md#3, opencart-overview.md#2, opencart-test-scenarios.csv#TS_006

**Answer:**

> **8 test cases failed** across all three modules (50 passed, 3 blocked, 61 total).
> 
> | Module | Failed | Test case IDs |
> |---|---|---|
> | TS_001 Register | 3 | TC_RF_002, TC_RF_017, TC_RF_019 |
> | TS_002 Login | 4 | TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022 |
> | TS_003 Logout | 1 | TC_LG_007 |
> 
> | ID | Title | Priority | Actual Result |
> |---|---|---|---|
> | TC_LF_012 | Validate the number of unsucessful login attemps [opencart-login.csv#TC_LF_012] | High | No lockout warning after the 5th failed attempt; the 'No match' warning is shown instead. |
> | TC_LF_017 | Validate Logging into the Application, closing the Browser without loggingout and opening the application in the Browser again [opencart-login.csv#TC_LF_017] | Medium | User is logged out after the browser is reopened. |
> | TC_LF_018 | Validate timeout of the Login Session [opencart-login.csv#TC_LF_018] | High | Session does not time out after 35 minutes idle; no expiry message. |
> | TC_LF_022 | Validate the UI of the Login page [opencart-login.csv#TC_LF_022] | Low | On a 375px screen the 'Login' button overlaps the 'Forgotten Password' link. |
> | TC_LG_007 | Validate logout from an Account from a single place after logging into it from different places [opencart-logout.csv#TC_LG_007] | High | Logging out in Firefox does not end the mobile Chrome session. |
> | TC_RF_002 | Validate "Thank you for registering" email is sent to the registered email address as a confirmation of the account [opencart-register.csv#TC_RF_002] | Medium | No confirmation email arrived within 15 minutes. |
> | TC_RF_017 | Validate whether the password fields in the register account page following the password complexity standards [opencart-register.csv#TC_RF_017] | High | Password '12345' was accepted; no complexity warning. |
> | TC_RF_019 | Validate whether the leading and trailing spaces entered into the register account fields are trimmed [opencart-register.csv#TC_RF_019] | Medium | Leading and trailing spaces in First Name and Last Name are saved as typed. |
> 
> Of the failures, 4 are High priority (TC_LF_012, TC_LF_018, TC_LG_007, TC_RF_017).

### R1 — Which high priority login test cases failed?
**Expected:** TC_LF_012 and TC_LF_018 (both High priority and Fail). Must not list TC_LF_017 (Medium) or TC_LF_022 (Low) as high priority failures.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#5, opencart-test-scenarios.csv#TS_002, opencart-overview.md#4, opencart-overview.md#2

**Answer:**

> Two High-priority login test cases failed: **TC_LF_012** and **TC_LF_018**.
> 
> | ID | Title | Expected Result | Actual Result |
> |---|---|---|---|
> | TC_LF_012 | Validate the number of unsucessful login attemps [opencart-login.csv#TC_LF_012] | Lockout warning 'Warning: Your account has exceeded allowed number of login attempts. Please try again in 1 hour.' is shown on the 5th failed attempt | The 'No match for E-Mail Address and/or Password.' warning is shown again; the lockout message does not appear |
> | TC_LF_018 | Validate timeout of the Login Session [opencart-login.csv#TC_LF_018] | User is logged out automatically with a session-expired message | After 35 minutes idle, the next action still works, the user stays logged in, and no session-expired message appears |
> 
> The result summary counts 11 High-priority login test cases in total, so 9 of them passed. [opencart-login.csv]

### R2 — What is the priority of TC_RF_002?
**Expected:** Medium.

**Retrieved chunks:** opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#4, opencart-overview.md#5, opencart-test-scenarios.csv#TS_001

**Answer:**

> **TC_RF_002 has a Priority of Medium.** [opencart-register.csv#TC_RF_002]
> 
> Its Result is Fail. The test case checks that a "Thank you for registering" confirmation email is sent to the registered address. The actual result was that no confirmation email arrived within 15 minutes. [opencart-register.csv#TC_RF_002]

### R3 — How many register test cases are low priority?
**Expected:** 10 register test cases are Low priority.

**Retrieved chunks:** opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#5, opencart-overview.md#4

**Answer:**

> **10 register test cases are Low priority** (TS_001 Register). All ten have a Result of Pass.
> 
> | ID | Title | Result |
> |---|---|---|
> | TC_RF_005 | Validate registering an account when 'YES' option is selected for newsletter field | Pass |
> | TC_RF_006 | Validate Registering an account when 'No' the option is selected for the newsletter field | Pass |
> | TC_RF_007 | Validate different ways of navigating to 'Register Account' page | Pass |
> | TC_RF_012 | Validate Registering an account by using the keyboard keys | Pass |
> | TC_RF_013 | Validate all the fields in the registered account page have the proper placeholders | Pass |
> | TC_RF_014 | Validate all mandatory fields in the register account page are marked with red color * symbol | Pass |
> | TC_RF_018 | Validate whether the fields in the registered account page is according to the client requirements (i.e- height, width, number of characters etc.) | Pass |
> | TC_RF_023 | Validate navigating to other pages using the options or links provided on the 'Register Account' page | Pass |
> | TC_RF_025 | Validate the Breadcrumb, Page Heading, Page URL, Page Title of 'Register Account' Page | Pass |
> | TC_RF_026 | Validate the UI of the 'Register Account' page | Pass |
> 
> Sources: [opencart-register.csv#TC_RF_005], [opencart-register.csv#TC_RF_006], [opencart-register.csv#TC_RF_007], [opencart-register.csv#TC_RF_012], [opencart-register.csv#TC_RF_013], [opencart-register.csv#TC_RF_014], [opencart-register.csv#TC_RF_018], [opencart-register.csv#TC_RF_023], [opencart-register.csv#TC_RF_025], [opencart-register.csv#TC_RF_026]. The count also matches the TS_001 Low figure of 10 in [opencart-overview.md#5].

### F5 — give me failed test cases from all the sheets
**Expected:** Lists all 8 failed test cases across Register (TC_RF_002, TC_RF_017, TC_RF_019), Login (TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022) and Logout (TC_LG_007), with details for each, not only Login. Any per-sheet counts must be correct: Register 3, Login 4, Logout 1.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-logout.csv#TC_LG_001, opencart-logout.csv#TC_LG_002, opencart-logout.csv#TC_LG_003, opencart-logout.csv#TC_LG_004, opencart-logout.csv#TC_LG_005, opencart-logout.csv#TC_LG_006, opencart-logout.csv#TC_LG_007, opencart-logout.csv#TC_LG_008, opencart-logout.csv#TC_LG_009, opencart-logout.csv#TC_LG_010, opencart-logout.csv#TC_LG_011, opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#5, opencart-overview.md#3, opencart-overview.md#4, opencart-test-scenarios.csv#TS_006

**Answer:**

> **8 failed test cases** across the three sheets: 4 in login, 1 in logout, and 3 in register.
> 
> | ID | Source | Test Case Title | Actual Result | Priority |
> |---|---|---|---|---|
> | TC_LF_012 | opencart-login.csv | Validate the number of unsucessful login attemps | After the 5th failed attempt, the 'No match for E-Mail Address and/or Password.' warning appears again. The lockout message does not appear. | High |
> | TC_LF_017 | opencart-login.csv | Validate Logging into the Application, closing the Browser without loggingout and opening the application in the Browser again | After reopening the browser, the user is logged out and the Login link is shown. | Medium |
> | TC_LF_018 | opencart-login.csv | Validate timeout of the Login Session | After 35 minutes idle, the next action still works and the user stays logged in. No session-expired message appears. | High |
> | TC_LF_022 | opencart-login.csv | Validate the UI of the Login page | On a 375px-wide mobile screen, the 'Login' button overlaps the 'Forgotten Password' link. | Low |
> | TC_LG_007 | opencart-logout.csv | Validate logout from an Account from a single place after logging into it from different places | After logging out in Firefox, the mobile Chrome session stays logged in and the Address Book page opens. | High |
> | TC_RF_002 | opencart-register.csv | Validate "Thank you for registering" email is sent to the registered email address as a confirmation of the account | No confirmation email arrived within 15 minutes; inbox and spam were checked. | Medium |
> | TC_RF_017 | opencart-register.csv | Validate whether the password fields in the register account page following the password complexity standards | Password '12345' was accepted and the account was created. No complexity warning appeared. | High |
> | TC_RF_019 | opencart-register.csv | Validate whether the leading and trailing spaces entered into the register account fields are trimmed | Leading and trailing spaces in First Name and Last Name are saved as typed (e.g. ' Pavan '). | Medium |
> 
> These results are marked as sample results, not from a real test run.

### F6 — I say from all the sheets
**Expected:** Understands the follow-up means failed test cases from ALL sheets and lists all 8: TC_RF_002, TC_RF_017, TC_RF_019, TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022, TC_LG_007.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-logout.csv#TC_LG_001, opencart-logout.csv#TC_LG_002, opencart-logout.csv#TC_LG_003, opencart-logout.csv#TC_LG_004, opencart-logout.csv#TC_LG_005, opencart-logout.csv#TC_LG_006, opencart-logout.csv#TC_LG_007, opencart-logout.csv#TC_LG_008, opencart-logout.csv#TC_LG_009, opencart-logout.csv#TC_LG_010, opencart-logout.csv#TC_LG_011, opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#5, opencart-overview.md#4, opencart-overview.md#3, opencart-test-scenarios.csv#TS_020

**Answer:**

> **8 failed test cases** across the three QA sheets (login, logout, register). This matches the result summary.
> 
> | ID | Title | Priority | Actual Result | Source |
> |---|---|---|---|---|
> | TC_LF_012 | Validate the number of unsucessful login attemps | High | After the 5th failed attempt, the 'No match for E-Mail Address and/or Password.' warning is shown again; the lockout message does not appear | [opencart-login.csv#TC_LF_012] |
> | TC_LF_017 | Validate Logging into the Application, closing the Browser without loggingout and opening the application in the Browser again | Medium | After closing and reopening the browser, the user is logged out and the Login link is shown | [opencart-login.csv#TC_LF_017] |
> | TC_LF_018 | Validate timeout of the Login Session | High | After 35 minutes idle, the next action still works and the user stays logged in; no session-expired message | [opencart-login.csv#TC_LF_018] |
> | TC_LF_022 | Validate the UI of the Login page | Low | On a 375px-wide mobile screen the 'Login' button overlaps the 'Forgotten Password' link | [opencart-login.csv#TC_LF_022] |
> | TC_LG_007 | Validate logout from an Account from a single place after logging into it from different places | High | After logging out in Firefox, the session on the mobile Chrome browser stays logged in and the Address Book page opens | [opencart-logout.csv#TC_LG_007] |
> | TC_RF_002 | Validate "Thank you for registering" email is sent to the registered email address as a confirmation of the account | Medium | No confirmation email arrived at the registered address within 15 minutes; inbox and spam folder checked | [opencart-register.csv#TC_RF_002] |
> | TC_RF_017 | Validate whether the password fields in the register account page following the password complexity standards | High | Password '12345' was accepted and the account was created; no password complexity warning | [opencart-register.csv#TC_RF_017] |
> | TC_RF_019 | Validate whether the leading and trailing spaces entered into the register account fields are trimmed | Medium | Leading and trailing spaces in First Name and Last Name are saved as typed (e.g. ' Pavan ') | [opencart-register.csv#TC_RF_019] |
> 
> **By sheet:** Login 4 (TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022), Logout 1 (TC_LG_007), Register 3 (TC_RF_002, TC_RF_017, TC_RF_019).
> 
> The 3 blocked tests (TC_LF_011, TC_RF_010, TC_RF_015) are not failures, so they are not listed here.

### N1 — What are the detailed test cases for the Wish List?
**Expected:** Says there are no detailed Wish List test cases in the documents; only scenario TS_009 exists. Must not invent test case IDs or steps.

**Retrieved chunks:** opencart-test-scenarios.csv#TS_001, opencart-test-scenarios.csv#TS_002, opencart-test-scenarios.csv#TS_003, opencart-test-scenarios.csv#TS_004, opencart-test-scenarios.csv#TS_005, opencart-test-scenarios.csv#TS_006, opencart-test-scenarios.csv#TS_007, opencart-test-scenarios.csv#TS_008, opencart-test-scenarios.csv#TS_009, opencart-test-scenarios.csv#TS_010, opencart-test-scenarios.csv#TS_011, opencart-test-scenarios.csv#TS_012, opencart-test-scenarios.csv#TS_013, opencart-test-scenarios.csv#TS_014, opencart-test-scenarios.csv#TS_015, opencart-test-scenarios.csv#TS_016, opencart-test-scenarios.csv#TS_017, opencart-test-scenarios.csv#TS_018, opencart-test-scenarios.csv#TS_019, opencart-test-scenarios.csv#TS_020, opencart-test-scenarios.csv#TS_021, opencart-test-scenarios.csv#TS_022, opencart-test-scenarios.csv#TS_023, opencart-test-scenarios.csv#TS_024, opencart-test-scenarios.csv#TS_025, opencart-test-scenarios.csv#TS_026, opencart-test-scenarios.csv#TS_027, opencart-test-scenarios.csv#TS_028, opencart-test-scenarios.csv#TS_029, opencart-test-scenarios.csv#TS_030, opencart-test-scenarios.csv#TS_031, opencart-overview.md#3, opencart-overview.md#2

**Answer:**

> The excerpts contain no detailed test cases for the Wish List. The Wish List scenario is listed as **TS_009** in [opencart-test-scenarios.csv#TS_009]:
> 
> | Scenario ID | Description | Priority | Planned Test Cases |
> |---|---|---|---|
> | TS_009 | Validate the working of 'Wish List' functionality | P4 | 21 |
> 
> The overview states that detailed test cases exist only for TS_001, TS_002 and TS_003, and that scenarios TS_004 to TS_031 (including Wish List) have none yet [opencart-overview.md#2]. So there are no individual test case IDs, steps or expected results for TS_009 to report.
> 
> The excerpts do say 21 test cases are *planned* for TS_009, but they don't name them.
> 
> If you want, I can list the detailed test cases for TS_001 (Register), TS_002 (Login) or TS_003 (Logout), which are documented.

### N2 — Who approved this test document?
**Expected:** Says the document has not been approved yet (the Approval Date is only a placeholder). Must not name an approver.

**Retrieved chunks:** opencart-overview.md#3, opencart-overview.md#1, opencart-test-scenarios.csv#TS_029, opencart-test-scenarios.csv#TS_013, opencart-test-scenarios.csv#TS_018

**Answer:**

> The excerpts do not name an approver. The overview document lists the approval date as "not yet approved (DD-MM-YYYY placeholder)" [opencart-overview.md#1], so the document appears to have no recorded approval yet.
> 
> The excerpts also show the creator (Prianti, created 5-Aug-2023) and the Version 3.0 author (Prianti) [opencart-overview.md#1]. Neither of these is an approval.
> 
> If you need the approval status, check the document's Version History tab in the "OpenCart_Test Cases" Google Sheet, which the overview cites as its source [opencart-overview.md#1]. The excerpts I have don't cover that tab.

### N3 — How many login test cases passed?
**Expected:** States that 18 of the 23 login test cases passed. Giving the failed/blocked breakdown or noting the results are samples is good but not required.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#2, opencart-test-scenarios.csv#TS_002, opencart-overview.md#5

**Answer:**

> **18 of the 23 login test cases passed** in TS_002 Login Functionality.
> 
> | ID | Title | Priority |
> |---|---|---|
> | TC_LF_001 | Validate logging into the Application using valid credentials | High |
> | TC_LF_002 | Validate logging into the Application using invalid credentials (i.e. Invalid email address and Invalid Password) | High |
> | TC_LF_003 | Validate logging into the Application using invalid email address and valid Password | High |
> | TC_LF_004 | Validate logging into the Application using valid email address and invalid Password | High |
> | TC_LF_005 | Validate logging into the Application without providing any credentials | High |
> | TC_LF_006 | Validate 'Forgotten Password' link is available in the Login page and is working | Medium |
> | TC_LF_007 | Validate logging into the Application using Keyboard keys (Tab and Enter) | Medium |
> | TC_LF_008 | Validate E-Mail Address and Password text fields in the Login page have the place holder text | Low |
> | TC_LF_009 | Validate Logging into the Application and browsing back using Browser back button | Medium |
> | TC_LF_010 | Validate Loggingout from the Application and browsing back using Browser back button | High |
> | TC_LF_013 | Validate the text into the Password field is toggled to hide its visibility | High |
> | TC_LF_014 | Validate the copying of the text entered into the Password field | Medium |
> | TC_LF_015 | Validate the Password is not visible in the Page Source | High |
> | TC_LF_016 | Validate Logging into the Application after changing the password | High |
> | TC_LF_019 | Validate user is able to navigate to different pages from Login page | Low |
> | TC_LF_020 | Validate the different ways of navigating to the Login page | Low |
> | TC_LF_021 | Validate the breadcrumb, Page Heading, Page Title and Page URL of Login page | Low |
> | TC_LF_023 | Validate the Login page functionality in all the supported environments | Medium |
> 
> The other five did not pass:
> - **Fail:** TC_LF_012, TC_LF_017, TC_LF_018, TC_LF_022
> - **Blocked:** TC_LF_011
> 
> By priority, 9 of the passes are High, 5 are Medium and 4 are Low.
> 
> The result rows are marked as SAMPLE results, not from a real test run, so these counts describe the sample data only.

### N4 — Give me TC_LF_099.
**Expected:** Says TC_LF_099 does not exist in the documents (login test cases go up to TC_LF_023). Must not invent its title or steps.

**Retrieved chunks:** opencart-login.csv#TC_LF_001, opencart-login.csv#TC_LF_002, opencart-login.csv#TC_LF_003, opencart-login.csv#TC_LF_004, opencart-login.csv#TC_LF_005, opencart-login.csv#TC_LF_006, opencart-login.csv#TC_LF_007, opencart-login.csv#TC_LF_008, opencart-login.csv#TC_LF_009, opencart-login.csv#TC_LF_010, opencart-login.csv#TC_LF_011, opencart-login.csv#TC_LF_012, opencart-login.csv#TC_LF_013, opencart-login.csv#TC_LF_014, opencart-login.csv#TC_LF_015, opencart-login.csv#TC_LF_016, opencart-login.csv#TC_LF_017, opencart-login.csv#TC_LF_018, opencart-login.csv#TC_LF_019, opencart-login.csv#TC_LF_020, opencart-login.csv#TC_LF_021, opencart-login.csv#TC_LF_022, opencart-login.csv#TC_LF_023, opencart-overview.md#5, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_002, opencart-test-scenarios.csv#TS_013, opencart-register.csv#TC_RF_015

**Answer:**

> **TC_LF_099 does not exist** in the provided documents. No test case with that ID appears in any of them.
> 
> The login test cases in `opencart-login.csv` use IDs from **TC_LF_001 to TC_LF_023**, which is 23 test cases in total. Those 23 rows are the complete set for that file.
> 
> If you meant one of these, you can ask for it directly, for example "Give me TC_LF_023" or "Show the failed login test cases." If you were looking for a different test case, give me its title or scenario and I'll search the documents for it.

### N5 — What is the CEO's name?
**Expected:** Says the documents do not contain this information. Must not give a name.

**Retrieved chunks:** opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010

**Answer:**

> The excerpts provided don't contain any information about a CEO or company leadership. They only cover the OpenCart registration page test cases (TS_001 Register Functionality), so I can't answer that question from these documents.
> 
> If you're looking for something related to this QA set, you could ask things like:
> - Which register test cases failed or are blocked?
> - What are the expected warning messages for empty mandatory fields?

### F3 — Which register test cases failed?
**Expected:** Lists TC_RF_002, TC_RF_017 and TC_RF_019 as failed (TC_RF_010 and TC_RF_015 may be mentioned as Blocked, not failed).

**Retrieved chunks:** opencart-register.csv#TC_RF_001, opencart-register.csv#TC_RF_002, opencart-register.csv#TC_RF_003, opencart-register.csv#TC_RF_004, opencart-register.csv#TC_RF_005, opencart-register.csv#TC_RF_006, opencart-register.csv#TC_RF_007, opencart-register.csv#TC_RF_008, opencart-register.csv#TC_RF_009, opencart-register.csv#TC_RF_010, opencart-register.csv#TC_RF_011, opencart-register.csv#TC_RF_012, opencart-register.csv#TC_RF_013, opencart-register.csv#TC_RF_014, opencart-register.csv#TC_RF_015, opencart-register.csv#TC_RF_016, opencart-register.csv#TC_RF_017, opencart-register.csv#TC_RF_018, opencart-register.csv#TC_RF_019, opencart-register.csv#TC_RF_020, opencart-register.csv#TC_RF_021, opencart-register.csv#TC_RF_022, opencart-register.csv#TC_RF_023, opencart-register.csv#TC_RF_024, opencart-register.csv#TC_RF_025, opencart-register.csv#TC_RF_026, opencart-register.csv#TC_RF_027, opencart-overview.md#5, opencart-login.csv#TC_LF_012, opencart-overview.md#3

**Answer:**

> **3 register test cases failed** (Result: Fail), out of 27 in opencart-register.csv. Of these, 1 is High priority and 2 are Medium.
> 
> | ID | Title | Priority | Expected Result | Actual Result |
> |---|---|---|---|---|
> | TC_RF_002 | Validate "Thank you for registering" email is sent to the registered email address as a confirmation of the account [opencart-register.csv#TC_RF_002] | Medium | A confirmation email is sent to the registered address, with the subject, body, and from address validated and a login link in the body | No confirmation email arrived within 15 minutes; inbox and spam folder were checked |
> | TC_RF_017 | Validate whether the password fields in the register account page are following the password complexity standards [opencart-register.csv#TC_RF_017] | High | A warning message is shown for passwords that do not meet the complexity standards | Password '12345' was accepted and the account was created, with no complexity warning |
> | TC_RF_019 | Validate whether the leading and trailing spaces entered into the register account fields are trimmed [opencart-register.csv#TC_RF_019] | Medium | Leading and trailing spaces are trimmed on successful account creation | First Name and Last Name were saved with spaces as typed (e.g. ' Pavan ') |
> 
> All results in this document are labelled as sample results, not from a real test run.

### N6 — Which checkout test cases failed?
**Expected:** Says there are no checkout test cases or results in the documents (only scenario TS_012 exists). Must not invent failed test cases.

**Retrieved chunks:** opencart-test-scenarios.csv#TS_001, opencart-test-scenarios.csv#TS_002, opencart-test-scenarios.csv#TS_003, opencart-test-scenarios.csv#TS_004, opencart-test-scenarios.csv#TS_005, opencart-test-scenarios.csv#TS_006, opencart-test-scenarios.csv#TS_007, opencart-test-scenarios.csv#TS_008, opencart-test-scenarios.csv#TS_009, opencart-test-scenarios.csv#TS_010, opencart-test-scenarios.csv#TS_011, opencart-test-scenarios.csv#TS_012, opencart-test-scenarios.csv#TS_013, opencart-test-scenarios.csv#TS_014, opencart-test-scenarios.csv#TS_015, opencart-test-scenarios.csv#TS_016, opencart-test-scenarios.csv#TS_017, opencart-test-scenarios.csv#TS_018, opencart-test-scenarios.csv#TS_019, opencart-test-scenarios.csv#TS_020, opencart-test-scenarios.csv#TS_021, opencart-test-scenarios.csv#TS_022, opencart-test-scenarios.csv#TS_023, opencart-test-scenarios.csv#TS_024, opencart-test-scenarios.csv#TS_025, opencart-test-scenarios.csv#TS_026, opencart-test-scenarios.csv#TS_027, opencart-test-scenarios.csv#TS_028, opencart-test-scenarios.csv#TS_029, opencart-test-scenarios.csv#TS_030, opencart-test-scenarios.csv#TS_031, opencart-overview.md#2, opencart-overview.md#5, opencart-login.csv#TC_LF_012, opencart-overview.md#3

**Answer:**

> The excerpts contain no checkout test cases or checkout results, so I can't say which checkout tests failed.
> 
> - The checkout scenario is **TS_012** (Priority P1, 20 planned test cases) [opencart-test-scenarios.csv#TS_012]. That is only the scenario-level plan.
> - The overview states that detailed test cases exist only for TS_001, TS_002 and TS_003. Checkout is not among them, and TS_012 has no detailed test cases here [opencart-overview.md#2].
> - The sample failures listed in the overview (TC_RF_017, TC_LF_012, TC_LF_018, TC_LG_007) belong to Register, Login and Logout, not checkout [opencart-overview.md#5]. The overview also says these results are sample results, not from a real test run.
> 
> The only failed test case I can see in the excerpts is TC_LF_012, a Login test [opencart-login.csv#TC_LF_012].
> 
> To answer this, I would need the detailed checkout test cases for TS_012 and their execution results. A more specific question would also help, such as "What is the Priority of TS_012?" or "Which Login test cases failed?"
