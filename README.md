# Reserving-Sandbox
In Property and Casualty (P&C) insurance analytics, bridging domain specific mathematical algorithms with modern interactive software architecture represents a crucial frontier. The  Reserving-Sandbox  is a full stack personal project designed to demonstrate how classical actuarial loss reserving methodologies can be translated into an accessible, interactive web application.

It incorporates four classic deterministic reserving algorithms, enabling users to contrast baseline development projections with hybrid loss ratio and claim count models across synthetic datasets.

    +---------------------------------------------------------------------------------------+

    |                                  RESERVING SANDBOX                                    |
    |                                                                                       |
    
    |  +--------------------+  +--------------------+  +------------------+  +---------------+  |
    |  |    Chain Ladder    |  |Bornhuetter-Ferguson|  |     Cape Cod     |  |  Freq x Sev   |  |
    |  | Historical factors |  | Prior loss ratio   |  | Expected ratio   |  | Claim counts  |  |
    |  |     projection     |  |    blended model   |  | from total exposure|  | x avg severity|  |
    |  +--------------------+  +--------------------+  +------------------+  +---------------+  |

    +---------------------------------------------------------------------------------------+

The Reserving Sandbox implements a modern full-stack decoupled architecture designed to maintain strict separation between numerical computation, data transformation, and front-end state rendering.

System Component Architecture

        +------------------+         +--------------------+         +-----------------------+
        
        |   React Front    |  HTTP/  |  Python Analytics  |  SQL    |  Structured Triangle  |

        |   Interface      |<------->|    Engine          |<------->|     Data Store        |
                                                            
        | (Create React App|   JSON  | (pandas, numpy,    | Query   |  (Claims Aggregation  |
        |  State/Visuals)  |         |  actuarial logic)  |         |   & Exposure Tables)  |
                                                            
        +------------------+         +--------------------+         +-----------------------+

# Future Enhancements

Ongoing - Integration of more exotic tail factors (curve fitting, exponential decay) and export capabilities (PDF reports, Excel triangles).

2027 Releases - Replacing synthetic datasets with new loss reserving data pulled from **NAIC Schedule P with Additional Accident Years** and multi-currency and inflation adjustments features.
