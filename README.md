# Reserving-Sandbox
A full stack project designed to demonstrate how loss reserving methodologies can be translated into an accessible &amp; interactive web application. Reserving Sandbox incorporates four deterministic reserving algorithms, enabling users to contrast baseline development projections with hybrid loss ratio and claim count models across synthetic datasets.

1. Executive Context & Portfolio Overview
In Property and Casualty (P&C) insurance analytics, bridging domain specific mathematical algorithms with modern interactive software architecture represents a crucial frontier. The  Reserving Sandbox  is a full-stack personal project designed to demonstrate how classical actuarial loss reserving methodologies can be translated into an accessible, interactive web application.

This portfolio summary report provides a technical examination of the Reserving Sandbox for actuarial and data science evaluators. It outlines the foundational actuarial challenge of Incurred But Not Reported ( $\text{IBNR}$ ) loss estimation, dissects the mathematical mechanics of the four underlying reserving algorithms, articulates the multi-tier software stack (Python, SQL, React), highlights its linkage to open-source tools such as chainladder-python.

2. Core Methodology: The Four Actuarial Reserving Models
+---------------------------------------------------------------------------------------+
|                                  RESERVING SANDBOX                                    |
|                                                                                       |
|  +--------------------+  +--------------------+  +------------------+  +---------------+  |
|  |    Chain Ladder    |  |Bornhuetter-Ferguson|  |     Cape Cod     |  |  Freq x Sev   |  |
|  | Historical factors |  | Prior loss ratio   |  | Expected ratio   |  | Claim counts  |  |
|  |     projection     |  |    blended model   |  | from total exposure|  | x avg severity|  |
|  +--------------------+  +--------------------+  +------------------+  +---------------+  |
+---------------------------------------------------------------------------------------+

3. Technical Architecture: Python, SQL, and React Integration
The Reserving Sandbox implements a modern full-stack decoupled architecture designed to maintain strict separation between numerical computation, data transformation, and front-end state rendering.
3.1 System Component Architecture
+------------------+         +--------------------+         +-----------------------+
|   React Front    |  HTTP/  |  Python Analytics  |  SQL    |  Structured Triangle  |
|   Interface      |<------->|    Engine          |<------->|     Data Store        |
| (Create React App|   JSON  | (pandas, numpy,    | Query   |  (Claims Aggregation  |
|  State/Visuals)  |         |  actuarial logic)  |         |   & Exposure Tables)  |
+------------------+         +--------------------+         +-----------------------+

Data Layer (SQL) : Raw claims transaction logs and policy exposure records are queried, filtered, and aggregated using SQL window functions and group-by aggregations. The database layer transforms unformatted claim transactions into structured, balanced loss development triangles across four simulated P&C lines of business.
Analytics Engine (Python) : Mathematical algorithms and array transformations are executed in Python utilizing vectorization through numpy and tabular structures via pandas. The analytical layer computes age-to-age factors, tail factors, cumulative development multipliers, and matrix-based  $\text{IBNR}$  projections.
User Interface (React & Create React App) : Built with React and bootstrapped using Create React App (npm start for local development, npm test for automated unit testing, and npm run build for optimized production bundling), the client interface provides an interactive, responsive control panel. Users can dynamically switch between lines of business, override expected loss ratios, adjust development factor averages, and visually inspect real-time reserve sensitivity graphs.

4. Ecosystem Linkage: Open-Source Contributions via chainladder-python
A distinguishing feature of the project's background is its connection to open-source actuarial software development. Som Raj Sharma serves as an active maintainer for chainladder-python under the Casualty Actuarial Society (CAS) Open Source Projects Working Group.
+---------------------------------------------------------------------------------------+
|                              CHAINLADDER-PYTHON ECOSYSTEM                              |
|                                                                                       |
|   * Open-source Python library hosted on GitHub (MPL-2.0 License).                    |
|   * Familiar syntax modeled after pandas and scikit-learn.                             |
|   * Standardizes triangle operations, link ratio estimation, and IBNR calculations.   |
|   * Replaces legacy proprietary desktop software with scalable Python pipelines.       |
+---------------------------------------------------------------------------------------+


As documented in the repository guidelines for chainladder-python, the package aligns with data science conventions by adopting syntax patterns similar to pandas for data manipulation and scikit-learn for estimator construction. Maintaining this core open-source package directly informed the design of the Reserving Sandbox, ensuring that the application's underlying calculations adhere to industry standards used by professional casualty actuaries worldwide.



