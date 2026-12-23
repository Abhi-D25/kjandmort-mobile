// Mapping from Google Places API cuisine types to database cuisine types
export const cuisineMapping = {
  // General restaurant types
  'restaurant': 'International',
  'food': 'International',
  'meal_takeaway': 'International',
  'meal_delivery': 'International',
  
  // Cafe and bar types
  'cafe': 'International',
  'bar': 'International',
  'bakery': 'International',
  
  // Specific cuisine types
  'pizza': 'Italian',
  'sushi': 'Japanese',
  'chinese': 'Chinese',
  'italian': 'Italian',
  'mexican': 'Mexican',
  'indian': 'Indian',
  'thai': 'Thai',
  'japanese': 'Japanese',
  'korean': 'Korean',
  'vietnamese': 'Vietnamese',
  'mediterranean': 'Mediterranean',
  'greek': 'Greek',
  'turkish': 'Turkish',
  'lebanese': 'Lebanese',
  'moroccan': 'Moroccan',
  'ethiopian': 'Ethiopian',
  'brazilian': 'Brazilian',
  'peruvian': 'Peruvian',
  'french': 'French',
  'spanish': 'Spanish',
  'german': 'German',
  'british': 'British',
  'irish': 'Irish',
  'scottish': 'Scottish',
  'dutch': 'Dutch',
  'belgian': 'Belgian',
  'swiss': 'Swiss',
  'austrian': 'Austrian',
  'polish': 'Polish',
  'czech': 'Czech',
  'hungarian': 'Hungarian',
  'romanian': 'Romanian',
  'bulgarian': 'Bulgarian',
  'serbian': 'Serbian',
  'croatian': 'Croatian',
  'slovenian': 'Slovenian',
  'slovak': 'Slovak',
  'ukrainian': 'Ukrainian',
  'russian': 'Russian',
  'belarusian': 'Belarusian',
  'lithuanian': 'Lithuanian',
  'latvian': 'Latvian',
  'estonian': 'Estonian',
  'finnish': 'Finnish',
  'swedish': 'Swedish',
  'norwegian': 'Norwegian',
  'danish': 'Danish',
  'icelandic': 'Icelandic',
  
  // Additional mappings for better coverage
  'seafood': 'International',
  'steakhouse': 'International',
  'bbq': 'International',
  'burgers': 'International',
  'sandwiches': 'International',
  'salads': 'International',
  'vegetarian': 'International',
  'vegan': 'International',
  'gluten_free': 'International',
  'halal': 'International',
  'kosher': 'International',
  'caribbean': 'Caribbean',
  'african': 'African',
  'middle_eastern': 'Middle Eastern',
  'south_american': 'South American',
  'central_american': 'Central American',
  'north_american': 'North American',
  'european': 'European',
  'asian': 'Asian',
  'australian': 'Australian',
  'pacific': 'Pacific',
  'hawaiian': 'Hawaiian',
  'cajun': 'Cajun',
  'creole': 'Creole',
  'soul_food': 'Soul Food',
  'tex_mex': 'Tex-Mex',
  'fusion': 'Fusion'
}

// Function to map Google Places cuisine type to database cuisine type
export function mapCuisineType(googleCuisineType) {
  // Convert to lowercase for case-insensitive matching
  const normalizedType = googleCuisineType.toLowerCase()
  
  // First try exact match
  if (cuisineMapping[normalizedType]) {
    return cuisineMapping[normalizedType]
  }
  
  // Try partial matching for more flexible mapping
  for (const [key, value] of Object.entries(cuisineMapping)) {
    if (normalizedType.includes(key) || key.includes(normalizedType)) {
      return value
    }
  }
  
  // Default fallback
  return 'International'
}

// Function to get cuisine display name
export function getCuisineDisplayName(cuisineType) {
  const cuisineMap = {
    'International': 'International',
    'Chinese': 'Chinese',
    'Italian': 'Italian',
    'Mexican': 'Mexican',
    'Indian': 'Indian',
    'Thai': 'Thai',
    'Japanese': 'Japanese',
    'Korean': 'Korean',
    'Vietnamese': 'Vietnamese',
    'Mediterranean': 'Mediterranean',
    'Greek': 'Greek',
    'Turkish': 'Turkish',
    'Lebanese': 'Lebanese',
    'Moroccan': 'Moroccan',
    'Ethiopian': 'Ethiopian',
    'Brazilian': 'Brazilian',
    'Peruvian': 'Peruvian',
    'French': 'French',
    'Spanish': 'Spanish',
    'German': 'German',
    'British': 'British',
    'Irish': 'Irish',
    'Scottish': 'Scottish',
    'Dutch': 'Dutch',
    'Belgian': 'Belgian',
    'Swiss': 'Swiss',
    'Austrian': 'Austrian',
    'Polish': 'Polish',
    'Czech': 'Czech',
    'Hungarian': 'Hungarian',
    'Romanian': 'Romanian',
    'Bulgarian': 'Bulgarian',
    'Serbian': 'Serbian',
    'Croatian': 'Croatian',
    'Slovenian': 'Slovenian',
    'Slovak': 'Slovak',
    'Ukrainian': 'Ukrainian',
    'Russian': 'Russian',
    'Belarusian': 'Belarusian',
    'Lithuanian': 'Lithuanian',
    'Latvian': 'Latvian',
    'Estonian': 'Estonian',
    'Finnish': 'Finnish',
    'Swedish': 'Swedish',
    'Norwegian': 'Norwegian',
    'Danish': 'Danish',
    'Icelandic': 'Icelandic',
    'Caribbean': 'Caribbean',
    'African': 'African',
    'Middle Eastern': 'Middle Eastern',
    'South American': 'South American',
    'Central American': 'Central American',
    'North American': 'North American',
    'European': 'European',
    'Asian': 'Asian',
    'Australian': 'Australian',
    'Pacific': 'Pacific',
    'Hawaiian': 'Hawaiian',
    'Cajun': 'Cajun',
    'Creole': 'Creole',
    'Soul Food': 'Soul Food',
    'Tex-Mex': 'Tex-Mex',
    'Fusion': 'Fusion'
  }
  
  return cuisineMap[cuisineType] || cuisineType
}

// Cuisine -> country. Country names match the `countries` table. Each row is
// [country, label, demonyms, extra Google place types, restaurant name keywords].
// Every demonym also implies a "<demonym>_restaurant" place type.
// Regional or ambiguous cuisines (Mediterranean, Asian, Tex-Mex, Tibetan...)
// are left out on purpose, so the user picks the country.
const CUISINE_COUNTRIES = [
  ['Afghanistan', 'Afghan', ['afghan', 'afghani'], [], ['kabul']],
  ['Argentina', 'Argentinian', ['argentinian', 'argentine'], [], []],
  ['Armenia', 'Armenian', ['armenian'], [], []],
  ['Australia', 'Australian', ['australian', 'aussie'], [], []],
  ['Austria', 'Austrian', ['austrian'], [], []],
  ['Bangladesh', 'Bangladeshi', ['bangladeshi'], [], ['dhaka']],
  ['Belarus', 'Belarusian', ['belarusian'], [], []],
  ['Belgium', 'Belgian', ['belgian'], [], []],
  ['Brazil', 'Brazilian', ['brazilian'], [], ['churrascaria', 'rodizio']],
  ['Bulgaria', 'Bulgarian', ['bulgarian'], [], []],
  ['Cambodia', 'Cambodian', ['cambodian', 'khmer'], [], []],
  ['Canada', 'Canadian', ['canadian'], [], ['poutine']],
  ['Chile', 'Chilean', ['chilean'], [], []],
  ['China', 'Chinese', ['chinese', 'cantonese', 'sichuan', 'szechuan', 'hunan', 'shanghainese'],
    ['dim_sum_restaurant', 'chinese_noodle_restaurant', 'hot_pot_restaurant'],
    ['dim sum', 'hot pot', 'hotpot', 'peking', 'beijing', 'shanghai', 'xiao long bao']],
  ['Colombia', 'Colombian', ['colombian'], [], []],
  ['Croatia', 'Croatian', ['croatian'], [], []],
  ['Cuba', 'Cuban', ['cuban'], [], ['havana']],
  ['Czech Republic', 'Czech', ['czech'], [], []],
  ['Denmark', 'Danish', ['danish'], [], []],
  ['Dominican Republic', 'Dominican', ['dominican'], [], []],
  ['Ecuador', 'Ecuadorian', ['ecuadorian'], [], []],
  ['Egypt', 'Egyptian', ['egyptian'], [], ['cairo', 'koshari']],
  ['El Salvador', 'Salvadoran', ['salvadoran', 'salvadorean'], [], ['pupusa', 'pupusas', 'pupuseria']],
  ['Eritrea', 'Eritrean', ['eritrean'], [], []],
  ['Estonia', 'Estonian', ['estonian'], [], []],
  ['Ethiopia', 'Ethiopian', ['ethiopian'], [], ['injera', 'ethiopia', 'addis']],
  ['Finland', 'Finnish', ['finnish'], [], []],
  ['France', 'French', ['french'], [], ['brasserie', 'creperie', 'boulangerie']],
  ['Georgia', 'Georgian', ['georgian'], [], ['khachapuri']],
  ['Germany', 'German', ['german', 'bavarian'], [], ['schnitzel', 'bratwurst', 'biergarten']],
  ['Ghana', 'Ghanaian', ['ghanaian'], [], []],
  ['Greece', 'Greek', ['greek'], ['gyro_restaurant'], ['gyro', 'gyros', 'souvlaki', 'taverna']],
  ['Guatemala', 'Guatemalan', ['guatemalan'], [], []],
  ['Haiti', 'Haitian', ['haitian'], [], []],
  ['Honduras', 'Honduran', ['honduran'], [], []],
  ['Hungary', 'Hungarian', ['hungarian'], [], []],
  ['Iceland', 'Icelandic', ['icelandic'], [], []],
  ['India', 'Indian', ['indian', 'north indian', 'south indian', 'punjabi', 'gujarati'], [],
    ['curry', 'masala', 'tandoor', 'tandoori', 'biryani', 'dosa', 'naan', 'tikka', 'chaat',
      'india', 'bombay', 'mumbai', 'delhi', 'punjab']],
  ['Indonesia', 'Indonesian', ['indonesian', 'balinese'], [], ['nasi goreng', 'bali']],
  ['Iran', 'Persian', ['persian', 'iranian'], [], []],
  ['Iraq', 'Iraqi', ['iraqi'], [], []],
  ['Ireland', 'Irish', ['irish'], ['irish_pub'], []],
  ['Israel', 'Israeli', ['israeli'], [], []],
  ['Italy', 'Italian', ['italian', 'sicilian', 'neapolitan'], ['pizza_restaurant', 'pizza_delivery'],
    ['pizza', 'pizzeria', 'trattoria', 'osteria', 'ristorante', 'pasta']],
  ['Jamaica', 'Jamaican', ['jamaican'], [], ['jerk chicken']],
  ['Japan', 'Japanese', ['japanese'],
    ['sushi_restaurant', 'ramen_restaurant', 'japanese_curry_restaurant', 'japanese_izakaya_restaurant',
      'tonkatsu_restaurant', 'yakiniku_restaurant', 'yakitori_restaurant'],
    ['sushi', 'ramen', 'izakaya', 'udon', 'soba', 'tempura', 'teriyaki', 'omakase', 'tonkatsu',
      'yakiniku', 'yakitori', 'tokyo', 'osaka']],
  ['Kenya', 'Kenyan', ['kenyan'], [], []],
  ['Laos', 'Laotian', ['laotian', 'lao'], [], []],
  ['Latvia', 'Latvian', ['latvian'], [], []],
  ['Lebanon', 'Lebanese', ['lebanese'], ['falafel_restaurant', 'shawarma_restaurant'],
    ['falafel', 'shawarma', 'beirut']],
  ['Lithuania', 'Lithuanian', ['lithuanian'], [], []],
  ['Malaysia', 'Malaysian', ['malaysian'], [], ['laksa']],
  ['Mexico', 'Mexican', ['mexican', 'oaxacan'], ['taco_restaurant', 'burrito_restaurant'],
    ['taco', 'tacos', 'taqueria', 'burrito', 'burritos', 'cantina', 'birria', 'oaxaca']],
  ['Mongolia', 'Mongolian', ['mongolian'], [], []],
  ['Morocco', 'Moroccan', ['moroccan'], [], ['tagine', 'marrakech', 'marrakesh']],
  ['Myanmar', 'Burmese', ['burmese'], [], ['burma']],
  ['Nepal', 'Nepalese', ['nepalese', 'nepali'], [], ['kathmandu']],
  ['Netherlands', 'Dutch', ['dutch'], [], []],
  ['Nigeria', 'Nigerian', ['nigerian'], [], []],
  ['Norway', 'Norwegian', ['norwegian'], [], []],
  ['Pakistan', 'Pakistani', ['pakistani'], [], ['karachi', 'lahore']],
  ['Peru', 'Peruvian', ['peruvian'], [], ['ceviche', 'cevicheria', 'pollo a la brasa']],
  ['Philippines', 'Filipino', ['filipino'], [], ['lumpia', 'manila']],
  ['Poland', 'Polish', ['polish'], [], ['pierogi']],
  ['Portugal', 'Portuguese', ['portuguese'], [], ['lisbon']],
  ['Romania', 'Romanian', ['romanian'], [], []],
  ['Russia', 'Russian', ['russian'], [], []],
  ['Senegal', 'Senegalese', ['senegalese'], [], []],
  ['Serbia', 'Serbian', ['serbian'], [], []],
  ['Singapore', 'Singaporean', ['singaporean'], [], ['singapore']],
  ['Slovakia', 'Slovak', ['slovak', 'slovakian'], [], []],
  ['Slovenia', 'Slovenian', ['slovenian'], [], []],
  ['Somalia', 'Somali', ['somali'], [], []],
  ['South Africa', 'South African', ['south african'], [], []],
  ['South Korea', 'Korean', ['korean'], ['korean_barbecue_restaurant'],
    ['kbbq', 'k bbq', 'bibimbap', 'bulgogi', 'seoul']],
  ['Spain', 'Spanish', ['spanish', 'basque', 'catalan'], ['tapas_restaurant'], ['tapas', 'paella']],
  ['Sri Lanka', 'Sri Lankan', ['sri lankan'], [], []],
  ['Sweden', 'Swedish', ['swedish'], [], []],
  ['Switzerland', 'Swiss', ['swiss'], ['fondue_restaurant'], ['fondue']],
  ['Syria', 'Syrian', ['syrian'], [], ['damascus']],
  ['Taiwan', 'Taiwanese', ['taiwanese'], [], ['taipei', 'taiwan']],
  ['Thailand', 'Thai', ['thai'], [], ['bangkok', 'thailand']],
  ['Trinidad and Tobago', 'Trinidadian', ['trinidadian'], [], []],
  ['Tunisia', 'Tunisian', ['tunisian'], [], []],
  ['Turkey', 'Turkish', ['turkish'], ['kebab_shop'], ['kebab', 'kebabs', 'doner', 'istanbul']],
  ['Ukraine', 'Ukrainian', ['ukrainian'], [], []],
  ['United Kingdom', 'British', ['british', 'english', 'scottish', 'welsh'],
    ['fish_and_chips_restaurant'], ['fish and chips', 'chippy']],
  ['United States', 'American',
    ['american', 'cajun', 'creole', 'californian', 'hawaiian', 'soul food', 'southwestern us'],
    ['hamburger_restaurant', 'barbecue_restaurant', 'hot_dog_restaurant', 'hot_dog_stand',
      'chicken_wings_restaurant'],
    ['burger', 'burgers', 'bbq', 'barbecue', 'barbeque', 'smokehouse', 'diner', 'hot dogs']],
  ['Uzbekistan', 'Uzbek', ['uzbek'], [], []],
  ['Venezuela', 'Venezuelan', ['venezuelan'], [], ['arepa', 'arepas']],
  ['Vietnam', 'Vietnamese', ['vietnamese'], [], ['pho', 'banh mi', 'saigon', 'hanoi']],
  ['Yemen', 'Yemeni', ['yemeni'], [], []]
]

const countryByType = new Map()
const countryByDemonym = new Map()
const countryByNameKeyword = new Map()

for (const [countryName, cuisineLabel, demonyms, types, nameKeywords] of CUISINE_COUNTRIES) {
  const match = { countryName, cuisineLabel }
  for (const demonym of demonyms) {
    countryByDemonym.set(demonym, match)
    countryByType.set(`${demonym.replace(/ /g, '_')}_restaurant`, match)
  }
  for (const type of types) countryByType.set(type, match)
  for (const keyword of nameKeywords) countryByNameKeyword.set(keyword, match)
}

// Phrases containing a demonym that does not mean that country.
const MISLEADING_PHRASES = /\b(latin|south|central|north) american\b|\bwest indian\b/g

function normalizeWords(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(MISLEADING_PHRASES, ' ')
    .trim()
}

// Whole-word lookup. The earliest phrase in the text wins, then the longest.
function findPhrase(text, countryByPhrase) {
  const padded = ` ${text} `
  let best = null
  for (const [phrase, match] of countryByPhrase) {
    const index = padded.indexOf(` ${phrase} `)
    if (index === -1) continue
    if (!best || index < best.index || (index === best.index && phrase.length > best.length)) {
      best = { index, length: phrase.length, match }
    }
  }
  return best?.match || null
}

// Each lookup returns { countryName, cuisineLabel } or null.

export function cuisineCountryFromType(placeType) {
  return countryByType.get(placeType) || null
}

export function cuisineCountryFromTypeLabel(label) {
  return findPhrase(normalizeWords(label), countryByDemonym)
}

// "Thai Curry House" is Thai: a stated cuisine beats a dish keyword.
export function cuisineCountryFromName(name) {
  const words = normalizeWords(name)
  return findPhrase(words, countryByDemonym) || findPhrase(words, countryByNameKeyword)
}
