# Grading Rubric — Mobile Development Course Project

## **Overview**
  - **Course Project Grade Formula:** 50% Assignment 01 (Specification) + 50% Assignment 02 (Implementation).
  - **Scoring:** Each assignment is scored out of 100 points and then converted to a 10-point scale.
  - **Acceptance Baseline:** Assignment 02 is assessed directly against the team's own Assignment 01 specification document.

### **Performance Levels**
| **Level** | **Share of Criterion Points** | **Meaning** |
| :- | :- | :- |
| **Excellent** | 90–100% | Complete, justified, at a professional document/product standard |
| **Good** | 75–89% | All main components present, minor gaps |
| **Satisfactory** | 60–74% | Basic components present but thin or unjustified |
| **Unsatisfactory** | 0–59% | Key components missing or seriously flawed |

## **Assignment 01 Rubric — Comprehensive Specification Document (100 points)**
*Deliverable: A single consolidated document covering everything from requirements elicitation to system architecture and UI mockups.*

| **#** | **Criterion** | **Max Points** | **Excellent (90–100%)** | **Satisfactory (60–74%)** | **Unsatisfactory (<60%)** |
| :- | :- | :- | :- | :- | :- |
| **1.1** | Problem analysis & requirements elicitation | 15 | Clear problem statement; stakeholders and personas; evidence of real elicitation (interviews, surveys, competitor app analysis) | Problem and users described, but mostly assumed | Vague problem; unclear who the users are or why the app is needed |
| **1.2** | Functional requirements specification | 20 | Use case diagram + use case specs / user stories with testable acceptance criteria; MoSCoW prioritisation | Use cases and feature list present, but acceptance criteria or priorities missing | Disconnected features that cannot be verified |
| **1.3** | Non-functional requirements & mobile constraints | 10 | Measurable NFRs: response time, offline behaviour, security, permissions, platform/OS versions, battery/network | Generic NFRs ("the app must be fast") | Missing or not mobile-relevant |
| **1.4** | System architecture design | 20 | Overall architecture (app ↔ backend ↔ external services) and in-app architecture (MVVM/Clean…); sequence diagrams for main flows; justified technology choices | Architecture diagram present but lacks justification or in-app detail | Technology names only, no design |
| **1.5** | Data & API design | 10 | ERD/data model, local storage strategy, API contract (endpoints, request/response, error codes) | Data model present, API only sketched | Missing or inconsistent with the features |
| **1.6** | UI/UX design & mockups | 15 | Complete user flows; consistent hi-fi mockups following Material/HIG; loading/empty/error states; clickable prototype; accessibility considered | Main screens covered, some inconsistency or missing secondary states | Rough wireframes, key screens missing |
| **1.7** | Traceability & document quality | 10 | Traceability matrix Requirement → Use case → Screen → Architecture component; consistent, professional presentation | Reasonable structure but sections cannot be traced to each other | Fragmented, many contradictions |
|  | **Total** | **100** |  |  |  |

## **Assignment 02 Rubric — Application Implementation (100 points)**
*Deliverable: The application evaluated against the acceptance criteria and architecture written in Assignment 01.*

| **#** | **Criterion** | **Max Points** | **Excellent (90–100%)** | **Satisfactory (60–74%)** | **Unsatisfactory (<60%)** |
| :- | :- | :- | :- | :- | :- |
| **2.1** | Completeness against the spec | 25 | 100% of Must-have and most Should-have features pass the acceptance criteria from A01 | Most Must-have features done; some incomplete | Many core features missing |
| **2.2** | Architecture compliance & code quality | 20 | Follows the designed architecture, clear layering, sound state management; clean code; steady Git history with branches/PRs | Minor deviation from the design; works but has duplication | Code lumped together, ignores the design; commits dumped at the end |
| **2.3** | Implemented UI/UX | 15 | Matches the mockups; handles loading/empty/error states; works well across screen sizes | Main screens resemble the mockups, minor display bugs | Deviates heavily from the mockups, broken layouts |
| **2.4** | Data, integration & error handling | 10 | Real backend/API integration; handles network loss, input validation, cache/offline where specified | Integrated, but error handling is thin | Hard-coded data, crashes on network errors |
| **2.5** | Testing | 10 | Unit tests for core logic + manual test cases mapped to acceptance criteria, with a results report | Some tests, not mapped to the spec | No testing |
| **2.6** | Security & performance | 5 | Tokens/keys stored securely, permissions requested at the right time, no secrets in the repo; smooth interaction | Basic precautions | Exposed API keys, excessive permissions |
| **2.7** | Build, deployment & documentation | 5 | Installable build (APK/TestFlight/Expo); clear README with run instructions | Runs, but configuration must be fixed manually | Cannot be built from the repo |
| **2.8** | Demo & oral defence | 10 | Smooth scripted demo; every member can explain the code they wrote | Demo works, answers are hesitant | Team cannot explain its own code |
|  | **Total** | **100** |  |  |  |

## **Additional Rules**
  - **Change Log Against Spec:** Every design change in A02 must be logged with its rationale (unexplained changes are penalized under criteria 2.1 and 2.2).
  - **Gate Condition:** The app must build and run from the repository following the README. If it does not build, the A02 grade is capped at **40/100**.
  - **Individual Factor:** Assigned based on peer review, Git contributions, and the oral defense (Individual Grade = Team Grade × 0.8–1.2).
  - **Use of AI Tools:** Permitted to the extent stated in the assignment brief, but must be declared. Undeclared use or an inability to explain the code affects criterion 2.8 and the individual factor.
  - **Late Submission:** Deduction of 10% per day late, up to a maximum of 3 days.
  - **A02 Mid-Term Review:** Teams present progress and a preliminary build for early feedback (not graded).