export const REGIONS = ['Americas', 'Europe', 'Asia', 'Middle East', 'Africa', 'Oceania']

// ISO 3166-1 alpha-2 codes (plus XK for Kosovo) grouped by region.
// Transcontinental choices: Turkey and Iran are Middle East, Egypt is Africa,
// Russia and Cyprus are Europe, and the Caucasus and Central Asia are Asia.
// Antarctica (AQ) is intentionally absent and resolves to 'Other'.
const CODES_BY_REGION = {
  Americas: `
    AG AI AR AW BB BL BM BO BQ BR BS BV BZ CA CL CO CR CU CW DM DO EC FK GD GF
    GL GP GS GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PM PR PY SR SV SX TC
    TT US UY VC VE VG VI
  `,
  Europe: `
    AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE
    IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM
    UA VA XK
  `,
  Asia: `
    AF AM AZ BD BN BT CN GE HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP
    PH PK SG TH TJ TL TM TW UZ VN
  `,
  'Middle East': `
    AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE
  `,
  Africa: `
    AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW IO KE
    KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ
    TD TF TG TN TZ UG YT ZA ZM ZW
  `,
  Oceania: `
    AS AU CC CK CX FJ FM GU HM KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV
    UM VU WF WS
  `,
}

const REGION_BY_CODE = new Map(
  REGIONS.flatMap((region) =>
    CODES_BY_REGION[region].trim().split(/\s+/).map((code) => [code, region])
  )
)

export function getCountryRegion(countryCode) {
  const code = String(countryCode ?? '').trim().toUpperCase()
  return REGION_BY_CODE.get(code) || 'Other'
}
