// Guided Pro recipe packs, served to active keys at /v1/packs/<id>?key=ET-PRO-... .
// Review before running. Each pack includes a live portal step and manual guidance.
export const PACKS = [
  {
    id: 'dental-insurance',
    name: 'Dental insurance verification · Guided template',
    version: '1.2.1',
    updated: '2027-01-01',
    summary: 'Guided template. Walk through an eligibility check and document benefits in the practice system.',
    recipe: {
      name: 'dental-insurance-verification',
      title: 'Dental insurance verification · Guided template',
      description: 'Open the signed-in payer portal before running this walkthrough. Enter patient details directly in the portal.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Availity' },
      vars: { portal_timeout: '110' },
      steps: [
        { log: 'Guided template. Review the portal and complete the remaining steps manually.' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Verify', timeout: '{{portal_timeout}}' } },
        { log: 'Open the eligibility screen and look up the patient directly in the payer portal.' },
        { log: 'Review the displayed benefits and remaining deductible, then record the findings in your practice system.' },
        { log: 'Outcome unverified. Confirm the result in your own records.' },
      ],
    },
  },
  {
    id: 'freight-carrier-onboarding',
    name: 'Freight carrier onboarding · Guided template',
    version: '1.0.4',
    updated: '2027-01-01',
    summary: 'Guided template. Walk through carrier authority checks and assemble the onboarding packet.',
    recipe: {
      name: 'freight-carrier-onboarding',
      title: 'Freight carrier onboarding · Guided template',
      description: 'Open the carrier lookup before running this walkthrough. Use the carrier identifier directly in the lookup.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Safer' },
      vars: { portal_timeout: '110' },
      steps: [
        { log: 'Guided template. Review the portal and complete the remaining steps manually.' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Search', timeout: '{{portal_timeout}}' } },
        { log: 'Look up the carrier and review its authority using your approved source.' },
        { log: 'Check that the insurance certificate and W-9 match the carrier before saving the documents and recording packet status.' },
        { log: 'Outcome unverified. Confirm the result in your own records.' },
      ],
    },
  },
  {
    id: 'county-deed-records',
    name: 'County deed records · Guided template',
    version: '1.0.1',
    updated: '2027-01-01',
    summary: 'Guided template. Walk through finding the correct recorder document and saving the deed.',
    recipe: {
      name: 'county-deed-records',
      title: 'County deed records · Guided template',
      description: 'Open the county recorder before running this walkthrough. Enter property details directly in the portal.',
      session: 'Evil Twin',
      target: { app: 'Google Chrome', title_contains: 'Recorder' },
      vars: { portal_timeout: '110' },
      steps: [
        { log: 'Guided template. Review the portal and complete the remaining steps manually.' },
        { wait: 0.5 },
        { captcha: { submit_label: 'Search', timeout: '{{portal_timeout}}' } },
        { log: 'Search the recorder and compare the document details with the property you need.' },
        { log: 'Save the matching deed PDF and verify that the downloaded document opens before recording the parcel and document references.' },
        { log: 'Outcome unverified. Confirm the result in your own records.' },
      ],
    },
  },
];

export function packMeta(p) {
  return {
    id: p.id,
    name: p.name,
    version: p.version,
    size: (Buffer.byteLength(JSON.stringify(p.recipe)) / 1024).toFixed(1) + ' KB',
    updated: p.updated,
    summary: p.summary,
  };
}
