window.EVILTWIN_WORKFLOWS = [
 {
  "c": "Dental practices",
  "w": [
   [
    "Insurance verification",
    "Logs in to each payer portal, pulls eligibility, benefits, deductibles and annual maximums, and writes them into the PMS or a sheet.",
    "Delta Dental, MetLife, Cigna, Guardian, UHC, Aetna, Availity"
   ],
   [
    "Claim status checks",
    "Opens the payer portal, checks every outstanding claim and records paid, denied or pending with the reason.",
    "Payer portals"
   ],
   [
    "Denial follow-up and appeals",
    "Pulls denial reasons and remittance notes, re-checks the claim and files the appeal or corrected claim in the portal.",
    "Payer portals"
   ],
   [
    "Pre-authorization requests",
    "Fills and submits prior-auth forms with clinical notes and x-rays, then tracks approval status.",
    "Payer portals"
   ],
   [
    "Treatment plan estimates",
    "Runs each treatment plan through the payer's estimator and puts patient portion, frequency limits and waiting periods on one sheet.",
    "Payer portals"
   ],
   [
    "Next-day eligibility re-checks",
    "Re-verifies coverage for the next day's booked patients and flags changed plans or lapsed coverage.",
    "Payer portals, PMS"
   ],
   [
    "Secondary claims and coordination of benefits",
    "Works out primary vs secondary payer and submits the secondary claim with the primary EOB attached.",
    "Payer portals"
   ],
   [
    "Payment posting from EOB/ERA files",
    "Downloads remittance files from payer portals, matches payments to claims and posts them to the ledger.",
    "Payer portals"
   ],
   [
    "Fee schedule updates",
    "Pulls updated fee schedules from each payer portal and updates the practice's rate sheet.",
    "Payer portals"
   ],
   [
    "Provider roster maintenance",
    "Checks provider records in each payer portal and fixes names, addresses and NPI details.",
    "Payer portals"
   ],
   [
    "Patient recall and reminders",
    "Pulls overdue patients from the PMS and sends recall texts or emails from the practice's own messaging tool.",
    "PMS, messaging portal"
   ],
   [
    "New-patient intake entry",
    "Downloads completed intake forms, checks insurance card images and enters missing fields into the PMS.",
    "Intake portal, PMS"
   ],
   [
    "Credit-balance refund requests",
    "Finds credit balances in the PMS and files refund requests with the payer.",
    "Payer portals, PMS"
   ],
   [
    "Lab and supply ordering",
    "Reorders lab cases and supplies from vendor portals when stock runs low.",
    "Lab and supply portals"
   ]
  ]
 },
 {
  "c": "Medical and specialty clinics",
  "w": [
   [
    "Prior authorization submission",
    "Fills and submits prior-auth requests with clinical documents, then tracks the decision.",
    "Payer portals, Availity"
   ],
   [
    "Prior auth status tracking",
    "Checks each open authorization daily and records approved, pending or info-needed status.",
    "Payer portals"
   ],
   [
    "Eligibility and benefits checks",
    "Runs eligibility for scheduled patients and records copays, deductibles and plan limits.",
    "Payer portals, clearinghouses"
   ],
   [
    "Referral management",
    "Submits specialist referrals, attaches notes and confirms the specialist received them.",
    "Referral and payer portals"
   ],
   [
    "Claim status and denial queues",
    "Checks open claims and works the denial queue with corrected claims and appeals.",
    "Payer portals, clearinghouses"
   ],
   [
    "Medical records requests",
    "Requests records from hospital and clinic portals, downloads them and indexes by patient.",
    "Hospital EHR portals"
   ],
   [
    "Payment posting from remittances",
    "Downloads EOB/ERA files, matches payments to claims and posts them to the billing system.",
    "Payer portals"
   ],
   [
    "Credentialing and re-credentialing",
    "Completes payer enrollment and CAQH re-attestation, uploads licences and insurance, and tracks approvals.",
    "CAQH, payer enrollment portals"
   ],
   [
    "Payer directory updates",
    "Checks and corrects provider listings in each payer directory.",
    "Payer portals"
   ],
   [
    "Patient balance follow-up",
    "Checks patient payment portal balances and sends statements or payment-plan links.",
    "Payment portals, billing system"
   ],
   [
    "Surgery and procedure scheduling",
    "Books procedures in hospital and surgery-center portals with the right equipment and block time.",
    "Hospital scheduling portals"
   ],
   [
    "Workers' comp claim portals",
    "Files and checks workers' comp claims via each carrier's portal.",
    "Carrier portals"
   ],
   [
    "Prescription refill queues",
    "Works the pharmacy refill and prior-auth queue for specialty medications.",
    "Pharmacy and PBM portals"
   ],
   [
    "Lab order and result checks",
    "Enters lab orders and pulls results from reference-lab portals.",
    "Reference-lab portals"
   ],
   [
    "Insurance card entry",
    "Reads scanned insurance cards and keys the details into the practice management system.",
    "PMS, scanner inbox"
   ],
   [
    "Imaging center order portals",
    "Submits imaging orders and verifies authorizations.",
    "Imaging center portals"
   ]
  ]
 },
 {
  "c": "Insurance agencies",
  "w": [
   [
    "Certificates of insurance (ACORD 25)",
    "Checks coverage and endorsements in the carrier portal and issues the certificate the client asked for.",
    "Carrier portals, AMS, ACORD forms"
   ],
   [
    "Policy checking against the quote",
    "Compares the issued policy with the proposal line by line and flags differences.",
    "Carrier portals, AMS"
   ],
   [
    "Policy and endorsement downloads",
    "Downloads declarations, policies and endorsements from carrier portals into the AMS.",
    "Carrier portals, AMS"
   ],
   [
    "Loss runs ordering",
    "Requests loss runs from each carrier and files the PDFs in the client record.",
    "Carrier portals"
   ],
   [
    "Renewal packet preparation",
    "Pulls the expiring policy, loss runs and current schedules into one renewal folder.",
    "Carrier portals, AMS"
   ],
   [
    "Endorsement requests",
    "Submits add/remove vehicle, driver, property or payroll endorsements.",
    "Carrier portals"
   ],
   [
    "Motor vehicle record pulls",
    "Pulls MVRs for drivers from state DMV portals and saves them to the file.",
    "State DMV portals"
   ],
   [
    "First notice of loss and claim status",
    "Files claims and checks status in carrier claim portals.",
    "Carrier claim portals"
   ],
   [
    "Surplus lines filing",
    "Submits surplus lines filings and stamping-office paperwork in state portals.",
    "State surplus lines portals"
   ],
   [
    "Commission statement reconciliation",
    "Downloads carrier commission statements and matches them to the agency ledger.",
    "Carrier portals, accounting system"
   ],
   [
    "Premium audit submissions",
    "Uploads payroll and sales records for carrier premium audits.",
    "Carrier audit portals"
   ],
   [
    "Bond and surety submissions",
    "Prepares and submits bond requests through surety portals.",
    "Surety portals"
   ],
   [
    "Commercial auto schedule updates",
    "Keeps vehicle and driver schedules current in carrier portals.",
    "Carrier portals"
   ],
   [
    "Certificate holder updates",
    "Updates certificate holder and additional-insured details in carrier systems.",
    "Carrier portals"
   ]
  ]
 },
 {
  "c": "Freight and trucking",
  "w": [
   [
    "Carrier onboarding",
    "Pulls FMCSA authority and insurance, reads the COI PDF, collects the agreement and W-9, verifies the carrier and enters them in the TMS.",
    "FMCSA SAFER, RMIS, MyCarrierPackets, Highway, TMS"
   ],
   [
    "Insurance expiry monitoring",
    "Re-checks every active carrier's insurance expiry before loads move and flags lapses.",
    "FMCSA, RMIS, carrier portals"
   ],
   [
    "COI collection and verification",
    "Requests certificates from brokers of record, reads limits, dates and certificate holder, and files them.",
    "Email, insurer portals"
   ],
   [
    "Broker-carrier agreement and W-9 chase",
    "Sends, collects and files signed agreements and W-9s for new carriers.",
    "Email, e-sign, TMS"
   ],
   [
    "Load board posting",
    "Posts and refreshes loads with rates, equipment and stops.",
    "DAT, Truckstop"
   ],
   [
    "Rate confirmations",
    "Generates and sends rate confirmations to carriers and files the signed copies.",
    "TMS, e-sign"
   ],
   [
    "Double-brokering and carrier vetting",
    "Cross-checks carrier identity, authority age and prior load history before tendering.",
    "FMCSA, Highway, Carrier411"
   ],
   [
    "TMS data entry",
    "Keys new carriers, loads and stops into the TMS.",
    "McLeod, Tai, Turvo"
   ],
   [
    "POD and invoice collection",
    "Requests delivery receipts from carriers, checks them and submits invoices to the factoring or billing portal.",
    "Carrier and factoring portals"
   ],
   [
    "Driver qualification files",
    "Checks CDL, medical card and MVR against the DOT rules and updates the file.",
    "DMV portals, FMCSA"
   ],
   [
    "IFTA and quarterly filing pulls",
    "Downloads fuel reports and pulls mileage data for quarterly filings.",
    "Fuel card portals, TMS"
   ],
   [
    "FMCSA and UCR renewals",
    "Updates MCS-150 details and files UCR renewals in the government portals.",
    "FMCSA, UCR"
   ],
   [
    "Fuel card and toll administration",
    "Adds drivers, sets limits and downloads statements from fuel and toll portals.",
    "Fuel and toll portals"
   ],
   [
    "Detention and accessorial claims",
    "Submits detention and accessorial claims with backup documents to brokers.",
    "TMS, broker portals"
   ],
   [
    "Carrier packet requests",
    "Requests and completes carrier packets for new broker setups.",
    "Broker portals, e-sign"
   ]
  ]
 },
 {
  "c": "Real estate and investing",
  "w": [
   [
    "County tax-delinquent list pulls",
    "Searches county treasurer and assessor sites, downloads the delinquent list and cleans it into a CSV.",
    "3,143 county portals"
   ],
   [
    "Recorder deed and mortgage pulls",
    "Searches county recorder portals and downloads deeds and mortgages.",
    "County recorder portals"
   ],
   [
    "Assessor parcel records",
    "Pulls parcel detail, ownership and assessed-value pages for a target list.",
    "County assessor portals"
   ],
   [
    "Sheriff and tax sale lists",
    "Downloads upcoming sale lists and notices from sheriff and treasurer portals.",
    "County sheriff and treasurer portals"
   ],
   [
    "Probate and estate filings",
    "Searches county court portals for probate and estate filings.",
    "County court portals"
   ],
   [
    "Absentee and vacancy lists",
    "Pulls absentee-owner and vacant-property flags from county and city data portals.",
    "County and city portals"
   ],
   [
    "Skip trace via BatchData and TLO",
    "Loads names and addresses into skip-trace portals, runs the lookup and exports results.",
    "BatchData, TLO"
   ],
   [
    "MLS listing entry",
    "Keys new listings into the MLS with photos, remarks and disclosures.",
    "Local MLS"
   ],
   [
    "Showing scheduling",
    "Coordinates showing requests and puts confirmed times on the calendar.",
    "Showing platforms, calendar"
   ],
   [
    "Comps and CMA pulls",
    "Pulls recent sales and active listings for a subject property into a comparison sheet.",
    "MLS, county recorder"
   ],
   [
    "Property tax appeal filing",
    "Pulls comparable assessments and files the notice of protest in the county portal.",
    "County appraisal district portals"
   ],
   [
    "HOA records requests",
    "Requests HOA docs and statements from management portals.",
    "HOA portals"
   ],
   [
    "Permit and utility lookups",
    "Checks city permit portals and utility records for a property.",
    "City permit portals, utility portals"
   ],
   [
    "E-sign packet preparation",
    "Prepares offers and contract envelopes and sends them for signature.",
    "E-sign platform"
   ],
   [
    "GIS and parcel map downloads",
    "Exports parcel boundaries and zoning from county GIS portals.",
    "County GIS portals"
   ]
  ]
 },
 {
  "c": "Mortgage, title and escrow",
  "w": [
   [
    "Title search and recorder pulls",
    "Searches county recorders for deeds, liens, judgments and easements.",
    "County recorder portals"
   ],
   [
    "Lien and judgment checks",
    "Checks state and county court portals for liens and judgments against parties.",
    "Court and UCC portals"
   ],
   [
    "Payoff statement requests",
    "Requests payoff statements from lenders' portals and logs the amounts and dates.",
    "Lender servicing portals"
   ],
   [
    "Hazard insurance verification",
    "Checks HOI declarations and updates the loan record.",
    "Carrier portals, LOS"
   ],
   [
    "Property tax certificate pulls",
    "Downloads tax certificates from county treasurer portals.",
    "County treasurer portals"
   ],
   [
    "HOA statement requests",
    "Requests HOA dues statements and puts them in the file.",
    "HOA portals"
   ],
   [
    "Appraisal and inspection collection",
    "Orders appraisals and inspections through vendor portals and downloads the reports.",
    "AMC and inspection portals"
   ],
   [
    "Borrower document chase",
    "Checks the borrower portal for missing documents and messages them what's outstanding.",
    "Borrower portals, LOS"
   ],
   [
    "Closing package download and indexing",
    "Downloads signed closing packages from the e-closing portal and indexes them.",
    "E-closing portals"
   ],
   [
    "E-deed recording",
    "Submits deeds and releases to county recording portals and saves the stamped copies.",
    "County recording portals"
   ],
   [
    "Federal and state loan portal uploads",
    "Uploads loan data to FHA Connection, VA and state housing portals.",
    "FHA Connection, state portals"
   ],
   [
    "Servicing transfer uploads",
    "Submits transfer data to investor and MERS portals.",
    "Investor portals, MERS"
   ],
   [
    "Title commitment check",
    "Compares the commitment against the file and flags exceptions.",
    "Title production system"
   ]
  ]
 },
 {
  "c": "Legal practices",
  "w": [
   [
    "Court docket checks",
    "Checks dockets in state and federal portals and records new filings, dates and orders.",
    "PACER, state court portals"
   ],
   [
    "Case status monitoring",
    "Checks case status pages daily and flags changes.",
    "Court portals"
   ],
   [
    "E-filing confirmations",
    "Files documents in e-filing portals and downloads the confirmations.",
    "E-filing portals"
   ],
   [
    "Document collection from client portals",
    "Checks client, opposing-counsel and claims portals for new documents and files them.",
    "Client and insurer portals"
   ],
   [
    "Immigration case status",
    "Checks USCIS and EOIR case status and records updates.",
    "USCIS, EOIR"
   ],
   [
    "Bankruptcy creditor claims",
    "Files proofs of claim and checks status in bankruptcy portals.",
    "PACER, claims portals"
   ],
   [
    "Recorder and clerk document pulls",
    "Pulls recorded documents from county clerk portals for case files.",
    "County clerk portals"
   ],
   [
    "Certificate of service tracking",
    "Confirms service in process-server portals and saves proofs of service.",
    "Process-server portals"
   ],
   [
    "Trust and escrow portal checks",
    "Checks bank trust and escrow portals for balances and cleared items.",
    "Bank portals"
   ],
   [
    "Court date calendar entry",
    "Adds new hearing dates from court notices to the firm calendar.",
    "Court portals, calendar"
   ],
   [
    "Discovery and records requests",
    "Submits records requests to provider portals and downloads responses.",
    "Provider portals"
   ],
   [
    "Wage and employment verification requests",
    "Submits and tracks verification requests in employer and state portals.",
    "Employer and state portals"
   ],
   [
    "Pro bono and legal aid portals",
    "Checks legal-aid intake portals for new intakes and uploads documents.",
    "Legal-aid portals"
   ]
  ]
 },
 {
  "c": "Government contracting",
  "w": [
   [
    "SAM.gov registration renewal",
    "Checks SAM.gov registration status, updates the record and files the renewal.",
    "SAM.gov, login.gov"
   ],
   [
    "Bid opportunity monitoring",
    "Searches SAM.gov and state or county procurement portals for matching solicitations.",
    "SAM.gov, state and local portals"
   ],
   [
    "Solicitation and amendment downloads",
    "Downloads solicitations, amendments, drawings and Q&A into the bid folder.",
    "Agency procurement portals"
   ],
   [
    "Bid form and pricing sheet filling",
    "Fills bid forms and pricing sheets from the company's rate table.",
    "Bid portals, spreadsheets"
   ],
   [
    "Deadline and amendment tracking",
    "Tracks close dates, amendment acknowledgements and Q&A deadlines.",
    "Procurement portals"
   ],
   [
    "Set-aside certification renewals",
    "Updates 8(a), WOSB, HUBZone and SDVOSB records in the certification portals.",
    "certify.sba.gov, state portals"
   ],
   [
    "State vendor registrations",
    "Completes state vendor registration and renewal forms.",
    "State procurement portals"
   ],
   [
    "Invoice submission portals",
    "Submits invoices and checks payment status in agency portals.",
    "WAWF, DFAS, state portals"
   ],
   [
    "Insurance and bonding uploads",
    "Uploads certificates of insurance and bonding documents to the agency portal.",
    "Agency portals"
   ],
   [
    "Reps, certs and past performance",
    "Updates representations, certifications and past-performance records.",
    "SAM.gov, agency portals"
   ],
   [
    "Award and modification pulls",
    "Downloads award notices and modifications and updates the contract file.",
    "Agency portals"
   ],
   [
    "Small-business office registrations",
    "Registers the company with small-business development offices and minority-owner portals.",
    "SBA and state portals"
   ]
  ]
 },
 {
  "c": "Accounting, bookkeeping and tax",
  "w": [
   [
    "Bank and card statement downloads",
    "Logs into bank and card portals and downloads statements each month.",
    "Bank and card portals"
   ],
   [
    "State tax portal data entry",
    "Prepares and files sales-tax, withholding and franchise returns in state portals.",
    "State DOR portals"
   ],
   [
    "Secretary of State annual reports",
    "Files annual reports and updates agent and officer details.",
    "Secretary of State portals"
   ],
   [
    "IRS transcript pulls",
    "Orders transcripts and downloads account and return transcripts.",
    "IRS e-Services, tax software"
   ],
   [
    "Client document chase",
    "Checks client portals for missing documents and messages clients what's needed.",
    "Client portals, email"
   ],
   [
    "Payroll portal administration",
    "Runs payrolls, updates employees and downloads reports in payroll portals.",
    "ADP, Gusto, state portals"
   ],
   [
    "1099 and W-2 preparation",
    "Collects W-9s, prepares 1099s and files through the e-file portals.",
    "Vendor portals, e-file portals"
   ],
   [
    "Business licence renewals",
    "Renews city and state business licences and permits online.",
    "City and state portals"
   ],
   [
    "Property tax bill pulls and payments",
    "Downloads county tax bills and schedules payment portal runs.",
    "County tax portals"
   ],
   [
    "TIN matching",
    "Runs TIN matching for new vendors in the IRS portal.",
    "IRS TIN Matching"
   ],
   [
    "E-file acknowledgements",
    "Checks e-file acknowledgements and downloads accepted return copies.",
    "Tax software portals"
   ],
   [
    "Client portal onboarding",
    "Sets up clients in the secure document portal and requests e-signatures.",
    "SafeSend, TaxDome"
   ],
   [
    "IRS and state notice downloads",
    "Downloads notices and letters from IRS e-Services and state portals.",
    "IRS and state portals"
   ],
   [
    "Expense and receipt entry",
    "Pulls missing receipts from vendor portals and enters them in the accounting system.",
    "Vendor portals, accounting system"
   ]
  ]
 },
 {
  "c": "Property management",
  "w": [
   [
    "Vendor W-9 and COI collection",
    "Requests W-9s and certificates from vendors and checks they meet the portfolio requirements.",
    "Vendor portals, email"
   ],
   [
    "Work-order portal triage",
    "Checks new work orders, routes them to the right vendor and updates status.",
    "AppFolio, Property Meld"
   ],
   [
    "Utility transfers and account setup",
    "Sets up and transfers electric, gas, water and trash accounts at move-in.",
    "Utility portals"
   ],
   [
    "City rental registrations",
    "Tracks rental registrations and inspection renewals in city portals.",
    "City rental portals"
   ],
   [
    "Section 8 and HAP portal submissions",
    "Submits tenants and updates cases in housing authority portals.",
    "Housing authority portals"
   ],
   [
    "Insurance renewal data entry",
    "Updates property, unit and owner details in the insurance portal.",
    "Insurance portals"
   ],
   [
    "Owner statement downloads",
    "Downloads owner statements and distributes them.",
    "Property management software"
   ],
   [
    "Tenant screening portals",
    "Runs applications through screening portals and checks results.",
    "TransUnion SmartMove, Experian"
   ],
   [
    "Short-term rental permits",
    "Files short-term-rental and rental permits in city portals.",
    "City permit portals"
   ],
   [
    "HOA violation and compliance notices",
    "Checks HOA portals for violations and files compliance responses.",
    "HOA portals"
   ],
   [
    "Maintenance bid collection",
    "Sends scopes to vendors, collects bids and puts them in a comparison sheet.",
    "Email, procurement portals"
   ],
   [
    "Rent and utility payment portal checks",
    "Checks rent and utility portals for unpaid balances and posts payments.",
    "Rent and utility portals"
   ]
  ]
 },
 {
  "c": "HR, recruiting and staffing",
  "w": [
   [
    "Multi-board job posting",
    "Posts and refreshes the same role across job boards.",
    "Indeed, LinkedIn, ZipRecruiter"
   ],
   [
    "Candidate sourcing and resume downloads",
    "Pulls candidate resumes from job boards into the ATS.",
    "Job boards, ATS"
   ],
   [
    "Interview scheduling",
    "Coordinates interview times with candidates and hiring managers by email and calendar.",
    "Calendar, email"
   ],
   [
    "Background check portals",
    "Submits candidates to screening portals and downloads reports.",
    "Checkr, HireRight"
   ],
   [
    "E-Verify and I-9 processing",
    "Checks E-Verify cases and files I-9 documents.",
    "E-Verify, ATS"
   ],
   [
    "Onboarding paperwork",
    "Sends and collects onboarding packets in the HRIS portal.",
    "HRIS portals"
   ],
   [
    "Benefits enrollment portals",
    "Enteres new hires and checks benefit elections in carrier portals.",
    "Benefit portals"
   ],
   [
    "Timekeeping and payroll admin",
    "Updates timekeeper records and runs the portal approval steps.",
    "Timekeeping portals"
   ],
   [
    "Unemployment claim portals",
    "Responds to unemployment claims and uploads documents.",
    "State unemployment portals"
   ],
   [
    "Staff injury claim portals",
    "Files injury claims and tracks return-to-work status.",
    "Carrier portals"
   ],
   [
    "Certification and licence collection",
    "Requests expiring licences and certifications from staff and files them.",
    "Email, HRIS"
   ],
   [
    "Reference checks",
    "Sends reference forms and collects responses.",
    "Reference platforms"
   ],
   [
    "Applicant tracking cleanup",
    "Dedupes candidates, updates stages and closes filled roles in the ATS.",
    "ATS, job boards"
   ]
  ]
 },
 {
  "c": "E-commerce and wholesale",
  "w": [
   [
    "Marketplace case management",
    "Opens and works support cases in seller portals and uploads evidence.",
    "Amazon Seller Central, Walmart, eBay"
   ],
   [
    "Listing updates",
    "Edits titles, bullets, images and attributes in seller portals.",
    "Seller portals"
   ],
   [
    "Supplier portal ordering",
    "Places replenishment orders in supplier portals.",
    "Alibaba, Faire, supplier portals"
   ],
   [
    "Marketplace payout reconciliation",
    "Downloads statements and matches payouts to orders.",
    "Seller and payment portals"
   ],
   [
    "Returns and chargeback submissions",
    "Files returns and chargeback rebuttals with documents.",
    "Marketplace and payment portals"
   ],
   [
    "Shipping carrier portals",
    "Books shipments, prints labels and checks claims.",
    "UPS, FedEx, USPS"
   ],
   [
    "B2B wholesale portals",
    "Loads catalogs and confirms orders in wholesale portals.",
    "Faire, RangeMe, Shopify B2B"
   ],
   [
    "Merchant feed submissions",
    "Submits and corrects product feeds in merchant centers.",
    "Google Merchant Center"
   ],
   [
    "Dropship and PO confirmations",
    "Confirms purchase orders and tracking with suppliers.",
    "Supplier portals"
   ],
   [
    "Review and feedback monitoring",
    "Checks reviews across marketplaces and prepares responses.",
    "Seller portals"
   ],
   [
    "Marketplace tax and VAT uploads",
    "Downloads tax reports and uploads filings in state or VAT portals.",
    "Marketplace and tax portals"
   ],
   [
    "Cart and checkout checks",
    "Runs real checkout checks to confirm coupons, shipping and payment work.",
    "Storefront, payment portal"
   ]
  ]
 },
 {
  "c": "Automotive and dealerships",
  "w": [
   [
    "DMV title and registration",
    "Processes titles and registrations in state DMV portals.",
    "State DMV portals, dealer portals"
   ],
   [
    "Manufacturer warranty claims",
    "Files warranty and incentive claims in OEM portals and tracks payment.",
    "OEM portals"
   ],
   [
    "Parts ordering",
    "Orders parts from OEM and aftermarket portals.",
    "OEM portals"
   ],
   [
    "Auction bidding and monitoring",
    "Watches auction portals and places bids to a set limit.",
    "Manheim, ADESA"
   ],
   [
    "Recall and service portals",
    "Pulls open recalls and checks service history for each VIN.",
    "NHTSA, OEM portals"
   ],
   [
    "E-contracting and F&I portals",
    "Sends deal paperwork through e-contract and lender portals.",
    "E-contract, lender portals"
   ],
   [
    "Title and history checks",
    "Runs VIN history and title checks before a vehicle is bought.",
    "Carfax, AutoCheck"
   ],
   [
    "Dealer plate and inventory updates",
    "Updates inventory and plate records in dealer and state portals.",
    "Dealer portals, state portals"
   ]
  ]
 },
 {
  "c": "Veterinary and pharmacy",
  "w": [
   [
    "Vet insurance claim submission",
    "Submits pet insurance claims with invoices and records and tracks reimbursement.",
    "Trupanion, Nationwide portals"
   ],
   [
    "Vet lab and pharmacy ordering",
    "Orders diagnostics and pharmacy items from lab and distributor portals.",
    "IDEXX, Vetsource"
   ],
   [
    "Prescription refill portals",
    "Works refill requests in pharmacy portals and updates patients.",
    "Pharmacy portals"
   ],
   [
    "Pharmacy PBM claims and prior auth",
    "Checks PBM claim rejections and submits prior authorizations.",
    "PBM portals"
   ],
   [
    "Drug ordering and inventory",
    "Places supplier orders and downloads invoices.",
    "McKesson, Cardinal"
   ],
   [
    "Microchip and registry updates",
    "Registers microchips and updates owner details in registries.",
    "Microchip registries"
   ],
   [
    "Rabies and licence renewals",
    "Renews animal licences and rabies tags in city portals.",
    "City portals"
   ],
   [
    "Patient reminder messages",
    "Sends vaccine and refill reminders from the practice messaging tool.",
    "Practice software"
   ]
  ]
 },
 {
  "c": "Utilities, telecom and local government",
  "w": [
   [
    "Utility bill downloads",
    "Logs in to utility portals and downloads bills and usage history.",
    "Electric, gas, water portals"
   ],
   [
    "Utility payment portal runs",
    "Pays bills or schedules payments in utility portals within limits.",
    "Utility portals"
   ],
   [
    "Commercial energy account setup",
    "Sets up or moves accounts at each property.",
    "Utility portals"
   ],
   [
    "Telecom portal billing",
    "Downloads bills and checks charges in carrier portals.",
    "Verizon, AT&T, T-Mobile portals"
   ],
   [
    "DMV and licence portals",
    "Renews licences, registrations and permits.",
    "State DMV portals"
   ],
   [
    "County clerk filings",
    "Files documents and pulls copies from county clerk portals.",
    "County clerk portals"
   ],
   [
    "Permit applications",
    "Applies for building, right-of-way and event permits.",
    "City permit portals"
   ],
   [
    "Public records requests",
    "Files FOIA and open-records requests in agency portals.",
    "Federal, state and county portals"
   ],
   [
    "Business licence and tax registrations",
    "Registers a new business and renews licences.",
    "City and state portals"
   ],
   [
    "Municipal bid portal monitoring",
    "Checks city, school and county bid portals for new opportunities.",
    "Bid portals"
   ],
   [
    "Water, sewer and trash account management",
    "Sets up, transfers and closes utility accounts.",
    "Municipal utility portals"
   ]
  ]
 },
 {
  "c": "Education and nonprofits",
  "w": [
   [
    "Student system data entry",
    "Updates enrolment, contact and attendance data in the SIS.",
    "PowerSchool, Brightspace"
   ],
   [
    "LMS gradebook uploads",
    "Uploads grades and assignments to the learning platform.",
    "Canvas, Moodle"
   ],
   [
    "Admissions application portals",
    "Checks applications, downloads documents and updates decisions.",
    "Admissions portals"
   ],
   [
    "Transcript requests",
    "Orders transcripts and checks delivery status.",
    "National Student Clearinghouse"
   ],
   [
    "Financial aid portals",
    "Uploads verification documents and checks award status.",
    "FAFSA, state aid portals"
   ],
   [
    "Grant submission portals",
    "Prepares and submits grant applications in portal systems.",
    "Grants.gov, foundation portals"
   ],
   [
    "Donor CRM data entry",
    "Enters gifts, updates donor records and pulls reports.",
    "Blackbaud, Little Green Light"
   ],
   [
    "Volunteer background checks",
    "Submits volunteer screening requests and files results.",
    "Screening portals"
   ],
   [
    "Student and parent reminder sends",
    "Sends field-trip, forms and payment reminders from the school tool.",
    "School messaging portal"
   ]
  ]
 },
 {
  "c": "Hospitality, travel and venues",
  "w": [
   [
    "Booking calendar and rate updates",
    "Updates calendars, rates and availability in accommodation portals.",
    "Airbnb, Vrbo, Booking.com"
   ],
   [
    "Channel manager reconciliation",
    "Checks that rates and bookings match across the channel manager and portals.",
    "Channel manager, OTA portals"
   ],
   [
    "Event and venue booking portals",
    "Responds to booking inquiries and updates availability.",
    "Venue booking platforms"
   ],
   [
    "Guest messaging",
    "Answers routine guest messages and sends check-in details.",
    "Guest messaging platforms"
   ],
   [
    "Crew and corporate travel booking",
    "Books flights, hotel and rental cars in corporate travel portals.",
    "Travel portals"
   ],
   [
    "Delivery menu and order updates",
    "Updates menu items, hours and sold-out items in delivery portals.",
    "DoorDash, Uber Eats, Grubhub"
   ],
   [
    "Tour and activity booking",
    "Updates availability and prices in activity portals.",
    "Viator, GetYourGuide"
   ],
   [
    "Food licence and inspection renewals",
    "Renews health permits and uploads inspection paperwork.",
    "City and health department portals"
   ]
  ]
 },
 {
  "c": "Manufacturing and field services",
  "w": [
   [
    "Supplier and procurement portals",
    "Acknowledges POs, submits invoices and updates catalogs.",
    "Ariba, Coupa, SAP portals"
   ],
   [
    "RFQ submission portals",
    "Downloads RFQs and submits quotes.",
    "Customer procurement portals"
   ],
   [
    "Vendor safety prequalification",
    "Keeps ISNetworld, Avetta and Veriforce records current and uploads documents.",
    "ISNetworld, Avetta, Veriforce"
   ],
   [
    "Certificate of insurance uploads",
    "Uploads job-site COIs to customer compliance portals.",
    "Customer compliance portals"
   ],
   [
    "Warranty claim portals",
    "Files warranty claims and tracks credits.",
    "Customer and OEM portals"
   ],
   [
    "Shipping and customs portals",
    "Files customs entries and books freight in carrier portals.",
    "ACE, carrier portals"
   ],
   [
    "Dispatch and work-order entry",
    "Keys jobs, schedules and notes into the field-service system.",
    "ServiceTitan, Jobber"
   ],
   [
    "Building permit and inspection portals",
    "Submits permit applications and books inspections.",
    "City permit portals"
   ]
  ]
 },
 {
  "c": "Marketing, media and agencies",
  "w": [
   [
    "Ad platform reporting pulls",
    "Downloads spend, clicks and conversion reports by account and date range.",
    "Google Ads, Meta, LinkedIn"
   ],
   [
    "Affiliate and publisher reporting",
    "Pulls commissions and clicks from affiliate portals into a report.",
    "Affiliate networks, publisher portals"
   ],
   [
    "Media list and PR submissions",
    "Submits press releases and story pitches in distribution portals.",
    "PR distribution portals"
   ],
   [
    "Client report downloads",
    "Pulls monthly numbers from each client's stack into the reporting sheet.",
    "GA4, ad and CRM portals"
   ],
   [
    "Influencer and creator payouts",
    "Checks creator and affiliate payout portals and downloads statements.",
    "Creator payout portals"
   ],
   [
    "Podcast and directory submissions",
    "Submits shows and guests to podcast and directory portals.",
    "Podcast directories"
   ],
   [
    "Domain and hosting dashboards",
    "Checks renewals, DNS and bills across registrar portals.",
    "Registrar and hosting portals"
   ],
   [
    "Social account and review checks",
    "Checks comments, mentions and reviews across platforms and flags replies.",
    "Platform and review portals"
   ]
  ]
 },
 {
  "c": "Small office and personal admin",
  "w": [
   [
    "Bill pay portal runs",
    "Downloads bills and schedules payments in vendor portals.",
    "Utility, insurance and vendor portals"
   ],
   [
    "Subscription management",
    "Checks renewals, downloads invoices and cancels unwanted subscriptions.",
    "Vendor portals"
   ],
   [
    "Travel booking and receipts",
    "Books travel and downloads receipts into the expense system.",
    "Airline, hotel and expense portals"
   ],
   [
    "Government form portals",
    "Completes passport, DMV and tax-portal forms.",
    "DMV, passport and tax portals"
   ],
   [
    "Online banking downloads",
    "Downloads statements and transaction exports.",
    "Bank portals"
   ],
   [
    "Appointment scheduling",
    "Books appointments in DMV, medical and service portals.",
    "Scheduling portals"
   ],
   [
    "Supply reordering",
    "Reorders office and kitchen supplies from vendor portals.",
    "Supply portals"
   ],
   [
    "Expense report entry",
    "Enters receipts and mileage into the expense system.",
    "Concur, Expensify"
   ]
  ]
 }
];
