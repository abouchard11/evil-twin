// The three Pro recipe packs. Kept in code (private to the hosted API), served to active keys at
// /v1/packs/<id>?key=ET-PRO-... . Each pack is a valid Evil Twin recipe (eviltwin run <file>).
export const PACKS = [
  {
    id: 'dental-insurance',
    name: 'Dental insurance verification',
    version: '1.2.0',
    size: '3.8 KB',
    updated: '2026-12-31',
    summary: 'Verify benefits and deductibles in payer portals and write the result to a sheet.',
    recipe: {
      name: 'dental-insurance-verification',
      title: 'Dental insurance verification',
      description:
        'Open each payer portal in the Chrome you are already signed into, check benefits and remaining deductible for one patient, and log the row. Edit target/title_contains and the vars for your practice. Placeholders: {{patient_first}}, {{patient_last}}, {{dob}}, {{member_id}}, {{payer_portal}}.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Availity' },
      vars: {
        patient_first: '',
        patient_last: '',
        dob: '',
        member_id: '',
        portal_timeout: '110',
      },
      steps: [
        { log: 'Insurance verification: {{patient_first}} {{patient_last}} · DOB {{dob}} · member {{member_id}}' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Verify', timeout: '{{portal_timeout}}' } },
        { log: 'Portal signed in. Open the patient eligibility screen and enter the member ID.' },
        { wait: 1 },
        { log: 'Read benefits + deductible from the page and append one row to the verification sheet.' },
      ],
    },
  },
  {
    id: 'freight-carrier-onboarding',
    name: 'Freight carrier onboarding',
    version: '1.0.3',
    size: '3.4 KB',
    updated: '2026-12-31',
    summary: 'Pull MC/DOT details, W-9 and insurance certificate into the onboarding packet.',
    recipe: {
      name: 'freight-carrier-onboarding',
      title: 'Freight carrier onboarding',
      description:
        'Look up one carrier by MC number in the FMCSA / carrier portal in your logged-in Chrome, confirm authority and insurance certificate on file, and log the packet status. Placeholders: {{mc_number}}, {{carrier_name}}, {{packet_dir}}.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Safer' },
      vars: {
        mc_number: '',
        carrier_name: '',
        packet_dir: '~/Documents/carrier-packets',
        portal_timeout: '110',
      },
      steps: [
        { log: 'Carrier onboarding: {{carrier_name}} · MC {{mc_number}}' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Search', timeout: '{{portal_timeout}}' } },
        { log: 'Authority confirmed. Download the insurance certificate and W-9 into {{packet_dir}}.' },
        { wait: 1 },
        { log: 'Packet ready — add the carrier row to the onboarding sheet.' },
      ],
    },
  },
  {
    id: 'county-deed-records',
    name: 'County deed records',
    version: '1.0.0',
    size: '3.1 KB',
    updated: '2026-12-31',
    summary: 'Search the county recorder, download the deed PDF and log the parcel number.',
    recipe: {
      name: 'county-deed-records',
      title: 'County deed records',
      description:
        'Search a county recorder portal for one owner or address, download the deed PDF, and log the parcel number and document id. Placeholders: {{county_portal}}, {{owner_name}}, {{property_address}}.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Recorder' },
      vars: {
        owner_name: '',
        property_address: '',
        county_portal: '',
        portal_timeout: '110',
      },
      steps: [
        { log: 'County records pull: {{owner_name}} · {{property_address}}' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Search', timeout: '{{portal_timeout}}' } },
        { log: 'Open the matching deed, download the PDF, and log the parcel number.' },
        { wait: 1 },
        { log: 'Row appended to the pull sheet.' },
      ],
    },
  },
];

export function packMeta(p) {
  return {
    id: p.id,
    name: p.name,
    version: p.version,
    size: p.size,
    updated: p.updated,
    summary: p.summary,
  };
}
