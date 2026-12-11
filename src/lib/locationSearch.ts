const US_STATES: Record<string, string> = {
  al: "alabama",
  ak: "alaska",
  az: "arizona",
  ar: "arkansas",
  ca: "california",
  co: "colorado",
  ct: "connecticut",
  de: "delaware",
  fl: "florida",
  ga: "georgia",
  hi: "hawaii",
  id: "idaho",
  il: "illinois",
  in: "indiana",
  ia: "iowa",
  ks: "kansas",
  ky: "kentucky",
  la: "louisiana",
  me: "maine",
  md: "maryland",
  ma: "massachusetts",
  mi: "michigan",
  mn: "minnesota",
  ms: "mississippi",
  mo: "missouri",
  mt: "montana",
  ne: "nebraska",
  nv: "nevada",
  nh: "new hampshire",
  nj: "new jersey",
  nm: "new mexico",
  ny: "new york",
  nc: "north carolina",
  nd: "north dakota",
  oh: "ohio",
  ok: "oklahoma",
  or: "oregon",
  pa: "pennsylvania",
  ri: "rhode island",
  sc: "south carolina",
  sd: "south dakota",
  tn: "tennessee",
  tx: "texas",
  ut: "utah",
  vt: "vermont",
  va: "virginia",
  wa: "washington",
  wv: "west virginia",
  wi: "wisconsin",
  wy: "wyoming",
  dc: "district of columbia",
};

const STATE_NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name, code]),
);

// Major US cities grouped by state code so querying a state matches candidates
// whose location only lists the city name (e.g. "Austin" -> matches "Texas" / "TX").
const STATE_CITIES: Record<string, string[]> = {
  al: ["birmingham", "huntsville", "montgomery", "mobile", "tuscaloosa"],
  ak: ["anchorage", "fairbanks", "juneau"],
  az: ["phoenix", "tucson", "mesa", "chandler", "scottsdale", "glendale", "tempe", "gilbert"],
  ar: ["little rock", "fayetteville", "bentonville", "fort smith"],
  ca: [
    "los angeles", "san francisco", "san diego", "san jose", "sacramento", "fresno",
    "oakland", "bakersfield", "anaheim", "santa ana", "riverside", "irvine",
    "santa clara", "sunnyvale", "mountain view", "palo alto", "cupertino", "fremont",
    "pasadena", "burbank", "long beach", "berkeley", "menlo park", "redwood city",
    "san mateo", "pleasanton", "walnut creek", "santa monica", "culver city",
  ],
  co: ["denver", "colorado springs", "aurora", "boulder", "fort collins", "lakewood", "broomfield"],
  ct: ["hartford", "stamford", "new haven", "bridgeport", "norwalk", "danbury", "greenwich"],
  de: ["wilmington", "dover", "newark"],
  dc: ["washington"],
  fl: [
    "miami", "orlando", "tampa", "jacksonville", "st petersburg", "fort lauderdale",
    "tallahassee", "sarasota", "naples", "west palm beach", "boca raton", "clearwater",
  ],
  ga: ["atlanta", "alpharetta", "marietta", "savannah", "augusta", "macon", "roswell", "sandy springs"],
  hi: ["honolulu", "maui", "pearl city"],
  id: ["boise", "meridian", "nampa", "idaho falls"],
  il: ["chicago", "naperville", "evanston", "schaumburg", "aurora", "rockford", "joliet", "peoria"],
  in: ["indianapolis", "fort wayne", "evansville", "south bend", "carmel", "bloomington"],
  ia: ["des moines", "cedar rapids", "davenport", "iowa city"],
  ks: ["wichita", "overland park", "kansas city", "topeka", "olathe"],
  ky: ["louisville", "lexington", "bowling green", "covington"],
  la: ["new orleans", "baton rouge", "shreveport", "lafayette"],
  me: ["portland", "bangor", "lewiston"],
  md: ["baltimore", "bethesda", "rockville", "silver spring", "columbia", "annapolis", "gaithersburg"],
  ma: ["boston", "cambridge", "worcester", "somerville", "waltham", "quincy", "springfield", "lowell"],
  mi: ["detroit", "ann arbor", "grand rapids", "troy", "dearborn", "lansing", "novi", "southfield"],
  mn: ["minneapolis", "st paul", "saint paul", "bloomington", "eden prairie", "rochester"],
  ms: ["jackson", "gulfport", "biloxi", "hattiesburg"],
  mo: ["st louis", "saint louis", "kansas city", "springfield", "columbia"],
  mt: ["billings", "missoula", "bozeman", "helena"],
  ne: ["omaha", "lincoln", "bellevue"],
  nv: ["las vegas", "henderson", "reno", "carson city"],
  nh: ["manchester", "nashua", "concord", "portsmouth"],
  nj: [
    "jersey city", "newark", "hoboken", "princeton", "edison", "morristown",
    "parsippany", "iselin", "woodbridge", "trenton", "cherry hill", "secaucus",
  ],
  nm: ["albuquerque", "santa fe", "las cruces"],
  ny: [
    "new york", "manhattan", "brooklyn", "queens", "bronx", "buffalo", "rochester",
    "albany", "syracuse", "white plains", "yonkers", "long island",
  ],
  nc: ["charlotte", "raleigh", "durham", "chapel hill", "greensboro", "winston salem", "cary", "morrisville"],
  nd: ["fargo", "bismarck", "grand forks"],
  oh: ["columbus", "cleveland", "cincinnati", "toledo", "akron", "dayton", "dublin"],
  ok: ["oklahoma city", "tulsa", "norman"],
  or: ["portland", "beaverton", "hillsboro", "eugene", "salem", "bend"],
  pa: ["philadelphia", "pittsburgh", "king of prussia", "malvern", "harrisburg", "allentown", "wayne"],
  ri: ["providence", "warwick", "cranston"],
  sc: ["charleston", "columbia", "greenville", "myrtle beach", "spartanburg"],
  sd: ["sioux falls", "rapid city"],
  tn: ["nashville", "memphis", "knoxville", "chattanooga", "franklin", "brentwood"],
  tx: [
    "austin", "dallas", "houston", "san antonio", "fort worth", "el paso",
    "plano", "irving", "frisco", "richardson", "arlington", "round rock",
    "the woodlands", "sugar land", "mckinney", "katy", "corpus christi", "lubbock",
  ],
  ut: ["salt lake city", "lehi", "provo", "draper", "sandy", "ogden"],
  vt: ["burlington", "montpelier", "rutland"],
  va: [
    "reston", "mclean", "tysons", "arlington", "alexandria", "herndon", "ashburn",
    "richmond", "virginia beach", "norfolk", "charlottesville", "fairfax", "chantilly",
  ],
  wa: ["seattle", "bellevue", "redmond", "kirkland", "tacoma", "spokane", "bothell", "renton"],
  wv: ["charleston", "morgantown", "huntington"],
  wi: ["milwaukee", "madison", "green bay", "brookfield"],
  wy: ["cheyenne", "casper", "laramie"],
};

const CITY_TO_STATES: Record<string, string[]> = {};
for (const [stateCode, cities] of Object.entries(STATE_CITIES)) {
  for (const city of cities) {
    if (!CITY_TO_STATES[city]) CITY_TO_STATES[city] = [];
    CITY_TO_STATES[city].push(stateCode);
  }
}

const METRO_ALIASES: Record<string, string[]> = {
  nyc: ["new york", "new york city", "manhattan", "brooklyn", "ny"],
  sf: ["san francisco", "bay area", "ca", "california"],
  la: ["los angeles", "ca", "california"],
  dfw: ["dallas", "fort worth", "tx", "texas"],
  atl: ["atlanta", "ga", "georgia"],
  chi: ["chicago", "il", "illinois"],
  dmv: ["washington", "dc", "maryland", "md", "virginia", "va"],
  dc: ["washington", "washington dc", "district of columbia"],
  bay: ["san francisco", "san jose", "oakland", "ca", "california"],
  silicon: ["san jose", "palo alto", "mountain view", "sunnyvale", "santa clara", "ca", "california"],
  phx: ["phoenix", "az", "arizona"],
  sea: ["seattle", "wa", "washington"],
  bos: ["boston", "ma", "massachusetts"],
  wfh: ["remote"],
};

function normalizeLocation(value: string): string {
  return value
    .toLowerCase()
    .replace(/[,./\\\-()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectExplicitStateCodes(norm: string, tokens: string[]): Set<string> {
  const found = new Set<string>();
  for (const tok of tokens) {
    if (tok === "la" && tokens.length === 1) continue;
    if (US_STATES[tok]) found.add(tok);
  }
  for (const [name, code] of Object.entries(STATE_NAME_TO_CODE)) {
    if (name === "virginia" && norm.includes("west virginia")) continue;
    if (name === "washington" && found.has("dc")) continue;
    if (name === "kansas" && norm.includes("kansas city") && found.has("mo")) continue;
    if (new RegExp(`\\b${name}\\b`).test(norm)) {
      found.add(code);
    }
  }
  return found;
}

function expandLocationText(raw: string): string {
  const norm = normalizeLocation(raw);
  if (!norm) return "";

  const extras: string[] = [norm];
  const tokens = norm.split(" ").filter(Boolean);
  const explicitStates = detectExplicitStateCodes(norm, tokens);

  for (const tok of tokens) {
    if (US_STATES[tok]) extras.push(US_STATES[tok]);
    if (METRO_ALIASES[tok]) extras.push(...METRO_ALIASES[tok]);
  }

  for (const code of explicitStates) {
    extras.push(code, US_STATES[code]);
  }

  // Only infer state from city name when candidate location does not specify another state
  if (explicitStates.size === 0) {
    for (const [city, stateCodes] of Object.entries(CITY_TO_STATES)) {
      if (norm.includes(city)) {
        for (const code of stateCodes) {
          extras.push(code, US_STATES[code]);
        }
      }
    }
  }

  return extras.join(" ");
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function isTokenFuzzyMatch(queryToken: string, candidateWords: string[]): boolean {
  for (const word of candidateWords) {
    if (word.includes(queryToken)) return true;
  }

  if (queryToken.length < 3) return false;
  // Allow up to 2 edits for 5+ char words (e.g. "taxes" -> "texas"), 1 for shorter tokens
  const maxDist = queryToken.length >= 5 ? 2 : 1;

  for (const word of candidateWords) {
    if (word.length < 3) continue;
    if (Math.abs(word.length - queryToken.length) > maxDist) continue;
    if (damerauLevenshtein(queryToken, word) <= maxDist) return true;
  }

  return false;
}

/**
 * Fuzzy location matching supporting partial city/state queries, abbreviations
 * (TX <-> Texas, NYC <-> New York), city-to-state inference ("Austin" matches
 * "Texas" / "taxes"), and spelling typos.
 */
export function matchesLocationFuzzy(
  candidateLocation: string | null | undefined,
  query: string,
): boolean {
  const normQuery = normalizeLocation(query);
  if (!normQuery) return true;
  if (!candidateLocation || !candidateLocation.trim()) return false;

  const normCandidate = normalizeLocation(candidateLocation);
  const candidateTokens = normCandidate.split(" ").filter(Boolean);
  const explicitCandidateStates = detectExplicitStateCodes(normCandidate, candidateTokens);

  // If the user explicitly typed a 2-letter US state code (e.g. "ks", "va") and the
  // candidate explicitly specifies a different state ("Kansas City, MO"), respect the explicit state.
  if (
    US_STATES[normQuery] &&
    explicitCandidateStates.size > 0 &&
    !explicitCandidateStates.has(normQuery)
  ) {
    return false;
  }

  const expandedCandidate = expandLocationText(candidateLocation);

  if (normCandidate.includes(normQuery) || expandedCandidate.includes(normQuery)) {
    return true;
  }

  const candidateWords = Array.from(new Set(expandedCandidate.split(" ").filter(Boolean)));
  const queryTokens = normQuery.split(" ").filter(Boolean);

  return queryTokens.every((qTok) => {
    const expandedVariants = [qTok];
    if (US_STATES[qTok]) expandedVariants.push(...US_STATES[qTok].split(" "));
    if (METRO_ALIASES[qTok]) {
      for (const alias of METRO_ALIASES[qTok]) {
        expandedVariants.push(...alias.split(" "));
      }
    }
    return expandedVariants.some((variant) => isTokenFuzzyMatch(variant, candidateWords));
  });
}
