export const COUNTRY_CODES = [
  { code: "+91", label: "IN (+91)" },
  { code: "+971", label: "AE (+971)" },
  { code: "+1", label: "US/CA (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+65", label: "SG (+65)" },
  { code: "+61", label: "AU (+61)" },
  { code: "+966", label: "SA (+966)" },
  { code: "+49", label: "DE (+49)" },
] as const;

export function splitPhoneParts(raw?: string | null): {
  countryCode: string;
  localPhone: string;
} {
  const s = String(raw || "").trim();
  if (!s) return { countryCode: "+91", localPhone: "" };
  const sortedCodes = [...COUNTRY_CODES]
    .map((c) => c.code)
    .sort((a, b) => b.length - a.length);
  for (const code of sortedCodes) {
    if (s.startsWith(code)) {
      const restDigits = s.slice(code.length).replace(/\D/g, "").slice(-10);
      return { countryCode: code, localPhone: restDigits };
    }
  }
  const allDigits = s.replace(/\D/g, "");
  if (allDigits.length > 10 && allDigits.startsWith("91")) {
    return { countryCode: "+91", localPhone: allDigits.slice(-10) };
  }
  return { countryCode: "+91", localPhone: allDigits.slice(-10) };
}

export function joinPhoneParts(countryCode: string, localPhone: string): string {
  const code = (countryCode || "+91").trim();
  const digits = String(localPhone || "").replace(/\D/g, "").slice(0, 10);
  if (!digits) return "";
  return `${code} ${digits}`;
}

export const INDIA_STATE_DISTRICTS: Record<string, string[]> = {
  "UTTAR PRADESH": [
    "GAUTAM BUDDHA NAGAR",
    "GHAZIABAD",
    "LUCKNOW",
    "AGRA",
    "ALIGARH",
    "AMBEDKAR NAGAR",
    "AMETHI",
    "AMROHA",
    "AURAIYA",
    "AYODHYA",
    "AZAMGARH",
    "BAGHPAT",
    "BAHRAICH",
    "BALLIA",
    "BALRAMPUR",
    "BANDA",
    "BARABANKI",
    "BAREILLY",
    "BASTI",
    "BHADOHI",
    "BIJNOR",
    "BUDAUN",
    "BULANDSHAHR",
    "CHANDAULI",
    "CHITRAKOOT",
    "DEORIA",
    "ETAH",
    "ETAWAH",
    "FARRUKHABAD",
    "FATEHPUR",
    "FIROZABAD",
    "GHAZIPUR",
    "GONDA",
    "GORAKHPUR",
    "HAMIRPUR",
    "HAPUR",
    "HARDOI",
    "HATHRAS",
    "JALAUN",
    "JAUNPUR",
    "JHANSI",
    "KANNAUJ",
    "KANPUR DEHAT",
    "KANPUR NAGAR",
    "KASGANJ",
    "KAUSHAMBI",
    "KHERI",
    "KUSHINAGAR",
    "LALITPUR",
    "MAHARAJGANJ",
    "MAHOBA",
    "MAINPURI",
    "MATHURA",
    "MAU",
    "MEERUT",
    "MIRZAPUR",
    "MORADABAD",
    "MUZAFFARNAGAR",
    "PILIBHIT",
    "PRATAPGARH",
    "PRAYAGRAJ",
    "RAEBARELI",
    "RAMPUR",
    "SAHARANPUR",
    "SAMBHAL",
    "SANT KABIR NAGAR",
    "SHAHJAHANPUR",
    "SHAMLI",
    "SHRAVASTI",
    "SIDDHARTHNAGAR",
    "SITAPUR",
    "SONBHADRA",
    "SULTANPUR",
    "UNNAO",
    "VARANASI",
  ],
  "DELHI": [
    "CENTRAL DELHI",
    "EAST DELHI",
    "NEW DELHI",
    "NORTH DELHI",
    "NORTH EAST DELHI",
    "NORTH WEST DELHI",
    "SHAHDARA",
    "SOUTH DELHI",
    "SOUTH EAST DELHI",
    "SOUTH WEST DELHI",
    "WEST DELHI",
  ],
  "HARYANA": [
    "GURUGRAM",
    "FARIDABAD",
    "SONIPAT",
    "PANIPAT",
    "AMBALA",
    "BHIWANI",
    "CHARKHI DADRI",
    "FATEHABAD",
    "HISAR",
    "JHAJJAR",
    "JIND",
    "KAITHAL",
    "KARNAL",
    "KURUKSHETRA",
    "MAHENDRAGARH",
    "NUH",
    "PALWAL",
    "PANCHKULA",
    "REWARI",
    "ROHTAK",
    "SIRSA",
    "YAMUNANAGAR",
  ],
  "MAHARASHTRA": [
    "MUMBAI CITY",
    "MUMBAI SUBURBAN",
    "PUNE",
    "THANE",
    "NAVI MUMBAI",
    "NAGPUR",
    "NASHIK",
    "PALGHAR",
    "RAIGAD",
    "AURANGABAD",
    "KOLHAPUR",
    "SOLAPUR",
    "SATARA",
    "SANGLI",
    "AHMEDNAGAR",
    "AMRAVATI",
    "JALGAON",
  ],
  "KARNATAKA": [
    "BENGALURU URBAN",
    "BENGALURU RURAL",
    "MYSURU",
    "DAKSHINA KANNADA",
    "UDUPI",
    "BELAGAVI",
    "DHARWAD",
    "HUBBALLI",
    "MANGALURU",
    "TUMKUR",
    "SHIVAMOGGA",
    "KALABURAGI",
  ],
  "RAJASTHAN": [
    "JAIPUR",
    "JODHPUR",
    "UDAIPUR",
    "ALWAR",
    "BHIWADI",
    "AJMER",
    "KOTA",
    "BIKANER",
    "SIKAR",
    "BHARATPUR",
    "BHILWARA",
    "PALI",
    "NAGAUR",
  ],
  "PUNJAB": [
    "MOHALI (SAS NAGAR)",
    "LUDHIANA",
    "AMRITSAR",
    "JALANDHAR",
    "PATIALA",
    "BATHINDA",
    "PATHANKOT",
    "HOSHIARPUR",
    "MOGA",
    "ZIRAKPUR",
  ],
  "UTTARAKHAND": [
    "DEHRADUN",
    "HARIDWAR",
    "NAINITAL",
    "UDHAM SINGH NAGAR",
    "RISHIKESH",
    "TEHRI GARHWAL",
    "PAURI GARHWAL",
    "ALMORA",
    "PITHORAGARH",
  ],
  "GUJARAT": [
    "AHMEDABAD",
    "SURAT",
    "VADODARA",
    "RAJKOT",
    "GANDHINAGAR",
    "BHAVNAGAR",
    "JAMNAGAR",
    "VAPI",
    "BHARUCH",
  ],
  "TAMIL NADU": [
    "CHENNAI",
    "COIMBATORE",
    "MADURAI",
    "CHENGALPATTU",
    "KANCHIPURAM",
    "TIRUCHIRAPPALLI",
    "SALEM",
    "TIRUPPUR",
    "VELLORE",
  ],
  "TELANGANA": [
    "HYDERABAD",
    "RANGAREDDY",
    "MEDCHAL MALKAJGIRI",
    "SANGAREDDY",
    "WARANGAL",
    "NIZAMABAD",
    "KARIMNAGAR",
  ],
  "WEST BENGAL": [
    "KOLKATA",
    "NORTH 24 PARGANAS",
    "SOUTH 24 PARGANAS",
    "HOWRAH",
    "HOOGHLY",
    "DARJEELING",
    "PASCHIM BARDHAMAN",
    "PURBA BARDHAMAN",
    "SILIGURI",
  ],
  "MADHYA PRADESH": [
    "INDORE",
    "BHOPAL",
    "GWALIOR",
    "JABALPUR",
    "UJJAIN",
    "REWA",
    "SATNA",
    "SAGAR",
    "DEWAS",
  ],
  "BIHAR": [
    "PATNA",
    "GAYA",
    "MUZAFFARPUR",
    "BHAGALPUR",
    "DARBHANGA",
    "PURNIA",
    "BEGUSARAI",
    "NALANDA",
  ],
  "ANDHRA PRADESH": [
    "VISAKHAPATNAM",
    "VIJAYAWADA",
    "GUNTUR",
    "TIRUPATI",
    "KAKINADA",
    "NELLORE",
    "KURNOOL",
  ],
  "KERALA": [
    "ERNAKULAM",
    "THIRUVANANTHAPURAM",
    "KOZHIKODE",
    "THRISSUR",
    "KANNUR",
    "KOTTAYAM",
    "KOLLAM",
  ],
  "CHANDIGARH": ["CHANDIGARH"],
  "HIMACHAL PRADESH": ["SHIMLA", "SOLAN", "KANGRA", "MANDI", "KULLU", "SIRMAUR", "UNA"],
  "JAMMU AND KASHMIR": ["JAMMU", "SRINAGAR", "UDHAMPUR", "ANANTNAG", "BARAMULLA", "KATHUA"],
  "JHARKHAND": ["RANCHI", "JAMSHEDPUR", "DHANBAD", "BOKARO", "HAZARIBAGH", "DEOGHAR"],
  "ODISHA": ["KHORDHA (BHUBANESWAR)", "CUTTACK", "PURI", "SUNDARGARH", "SAMBALPUR", "GANJAM"],
  "CHHATTISGARH": ["RAIPUR", "BILASPUR", "DURG", "BHILAI", "KORBA", "RAIGARH"],
  "ASSAM": ["KAMRUP METROPOLITAN (GUWAHATI)", "DIBRUGARH", "JORHAT", "NAGAON", "CACHAR"],
  "GOA": ["NORTH GOA", "SOUTH GOA"],
  "TRIPURA": ["WEST TRIPURA", "SOUTH TRIPURA", "NORTH TRIPURA"],
  "MEGHALAYA": ["EAST KHASI HILLS", "WEST GARO HILLS"],
  "MANIPUR": ["IMPHAL WEST", "IMPHAL EAST"],
  "NAGALAND": ["DIMAPUR", "KOHIMA"],
  "ARUNACHAL PRADESH": ["PAPUM PARE", "ITANAGAR CAPITAL COMPLEX"],
  "MIZORAM": ["AIZAWL", "LUNGLEI"],
  "SIKKIM": ["GANGTOK", "NAMCHI"],
  "PUDUCHERRY": ["PUDUCHERRY", "KARAIKAL"],
  "ANDAMAN AND NICOBAR ISLANDS": ["SOUTH ANDAMAN", "NORTH AND MIDDLE ANDAMAN"],
  "DADRA AND NAGAR HAVELI AND DAMAN AND DIU": ["DADRA AND NAGAR HAVELI", "DAMAN", "DIU"],
  "LADAKH": ["LEH", "KARGIL"],
  "LAKSHADWEEP": ["LAKSHADWEEP"],
};

export const INDIA_STATES_LIST: string[] = Object.keys(INDIA_STATE_DISTRICTS).sort((a, b) =>
  a.localeCompare(b)
);

export const INDIA_CITIES_SUGGESTIONS: string[] = [
  "NOIDA",
  "GREATER NOIDA",
  "GREATER NOIDA WEST",
  "GHAZIABAD",
  "INDIRAPURAM",
  "VAISHALI",
  "GURUGRAM",
  "FARIDABAD",
  "NEW DELHI",
  "DELHI",
  "MUMBAI",
  "NAVI MUMBAI",
  "PUNE",
  "THANE",
  "BENGALURU",
  "HYDERABAD",
  "CHENNAI",
  "KOLKATA",
  "CHANDIGARH",
  "MOHALI",
  "PANCHKULA",
  "ZIRAKPUR",
  "JAIPUR",
  "LUCKNOW",
  "AGRA",
  "MEERUT",
  "KANPUR",
  "VARANASI",
  "PRAYAGRAJ",
  "DEHRADUN",
  "HARIDWAR",
  "AHMEDABAD",
  "SURAT",
  "VADODARA",
  "INDORE",
  "BHOPAL",
  "PATNA",
  "RANCHI",
  "BHUBANESWAR",
];

export async function lookupIndianPincode(pincode: string): Promise<{
  city: string;
  district: string;
  state: string;
} | null> {
  const pin = String(pincode || "").replace(/\D/g, "");
  if (pin.length !== 6) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      Status?: string;
      PostOffice?: Array<{
        Name?: string;
        Block?: string;
        Division?: string;
        District?: string;
        State?: string;
      }>;
    }>;
    const po = data?.[0]?.PostOffice?.[0];
    if (!po || data?.[0]?.Status !== "Success") return null;
    const rawCity = (po.Block && po.Block !== "NA" ? po.Block : po.District || po.Name || "").trim();
    const rawDistrict = (po.District || "").trim();
    const rawState = (po.State || "").trim();
    return {
      city: rawCity.toUpperCase(),
      district: rawDistrict.toUpperCase(),
      state: rawState.toUpperCase(),
    };
  } catch {
    return null;
  }
}
