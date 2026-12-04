/**
 * Approximate coordinates (country / popular-destination centroids) used only
 * to place the agency's own destinations on the map. Destinations that aren't
 * recognised are listed beside the map instead of being guessed.
 */
const RAW = `
afghanistan:33,66|albania:41,20|algeria:28,3|andorra:42.5,1.5|angola:-12,18|argentina:-34,-64|armenia:40,45|australia:-25,134|austria:47.5,14.5|azerbaijan:40.5,47.5|
bahamas:24.5,-77.5|bahrain:26,50.5|bangladesh:24,90|barbados:13.2,-59.5|belarus:53.5,28|belgium:50.6,4.6|belize:17.2,-88.7|bhutan:27.5,90.5|bolivia:-17,-65|bosnia:44,18|botswana:-22,24|brazil:-10,-52|bulgaria:42.7,25.5|
cambodia:12.5,105|cameroon:6,12|canada:56,-106|chile:-33,-71|china:35,104|colombia:4,-73|costa rica:10,-84|croatia:45.1,15.5|cuba:21.5,-79|cyprus:35,33|czechia:49.8,15.5|czech republic:49.8,15.5|
denmark:56,10|dominican republic:19,-70.5|ecuador:-1.5,-78|egypt:26.8,30.8|estonia:58.6,25|ethiopia:9,40|fiji:-17.7,178|finland:64,26|france:46.6,2.4|french polynesia:-17.6,-149.4|
georgia:42.3,43.4|germany:51,10.4|ghana:7.9,-1|greece:39,22|greenland:72,-40|guatemala:15.7,-90.2|hong kong:22.3,114.2|hungary:47.2,19.5|iceland:65,-18.5|india:21,78|indonesia:-2.5,118|iran:32,53|iraq:33,44|ireland:53.2,-8|israel:31.4,35|italy:42.8,12.6|
jamaica:18.1,-77.3|japan:36.2,138.3|jordan:31,36|kazakhstan:48,67|kenya:0,38|kuwait:29.3,47.5|kyrgyzstan:41.2,74.8|laos:19.9,102.5|latvia:56.9,24.6|lebanon:33.9,35.9|lithuania:55.2,23.9|luxembourg:49.8,6.1|
macau:22.2,113.5|madagascar:-19,46.9|malaysia:4.2,102|maldives:3.2,73.2|malta:35.9,14.4|mauritius:-20.3,57.6|mexico:23.6,-102.5|monaco:43.7,7.4|mongolia:46.9,103.8|montenegro:42.7,19.4|morocco:31.8,-7.1|mozambique:-18.7,35.5|myanmar:21.9,95.9|
namibia:-22.9,18.5|nepal:28.4,84.1|netherlands:52.1,5.3|new zealand:-41,174|nicaragua:12.9,-85.2|nigeria:9.1,8.7|north macedonia:41.6,21.7|norway:61,8.5|oman:21.5,55.9|pakistan:30.4,69.3|panama:8.5,-80.8|paraguay:-23.4,-58.4|peru:-9.2,-75|philippines:12.9,121.8|poland:51.9,19.1|portugal:39.4,-8.2|puerto rico:18.2,-66.5|qatar:25.3,51.2|
romania:45.9,25|russia:61.5,90|rwanda:-1.9,29.9|saudi arabia:23.9,45.1|scotland:56.5,-4.2|senegal:14.5,-14.5|serbia:44,21|seychelles:-4.7,55.5|singapore:1.35,103.8|slovakia:48.7,19.7|slovenia:46.2,14.9|south africa:-30.6,22.9|south korea:35.9,127.8|korea:35.9,127.8|spain:40.5,-3.7|sri lanka:7.9,80.8|sweden:60.1,18.6|switzerland:46.8,8.2|
taiwan:23.7,121|tanzania:-6.4,34.9|zanzibar:-6.1,39.3|thailand:15.9,100.9|tunisia:33.9,9.5|turkey:39,35.2|türkiye:39,35.2|turkiye:39,35.2|uganda:1.4,32.3|ukraine:48.4,31.2|united arab emirates:23.4,53.8|uae:23.4,53.8|united kingdom:54,-2.5|uk:54,-2.5|england:52.4,-1.5|united states:39.8,-98.6|usa:39.8,-98.6|us:39.8,-98.6|uruguay:-32.5,-55.8|uzbekistan:41.4,64.6|
vatican:41.9,12.45|venezuela:6.4,-66.6|vietnam:14.1,108.3|zambia:-13.1,27.8|zimbabwe:-19,29.2|
dubai:25.2,55.3|abu dhabi:24.45,54.4|bali:-8.4,115.2|phuket:7.9,98.4|bangkok:13.75,100.5|paris:48.86,2.35|london:51.5,-0.13|rome:41.9,12.5|barcelona:41.39,2.17|madrid:40.42,-3.7|lisbon:38.72,-9.14|amsterdam:52.37,4.9|berlin:52.52,13.4|vienna:48.2,16.37|prague:50.08,14.43|budapest:47.5,19.04|athens:37.98,23.73|santorini:36.4,25.43|mykonos:37.45,25.33|crete:35.24,24.9|istanbul:41,28.98|cappadocia:38.64,34.83|antalya:36.9,30.7|
tokyo:35.68,139.7|kyoto:35.01,135.77|osaka:34.69,135.5|seoul:37.57,126.98|beijing:39.9,116.4|shanghai:31.23,121.47|new york:40.71,-74|los angeles:34.05,-118.24|miami:25.76,-80.19|las vegas:36.17,-115.14|orlando:28.54,-81.38|hawaii:20.8,-156.3|cancun:21.16,-86.85|toronto:43.65,-79.38|vancouver:49.28,-123.12|
marrakech:31.63,-8|cairo:30.04,31.24|sharm el sheikh:27.9,34.33|cape town:-33.92,18.42|nairobi:-1.29,36.82|tel aviv:32.08,34.78|jerusalem:31.77,35.21|eilat:29.56,34.95|petra:30.33,35.44|doha:25.29,51.53|muscat:23.59,58.41|
sydney:-33.87,151.21|melbourne:-37.81,144.96|auckland:-36.85,174.76|kuala lumpur:3.14,101.69|hanoi:21.03,105.85|ho chi minh city:10.82,106.63|siem reap:13.36,103.86|male:4.18,73.51|goa:15.3,74.12|delhi:28.61,77.21|new delhi:28.61,77.21|mumbai:19.08,72.88|kathmandu:27.72,85.32|colombo:6.93,79.86|
reykjavik:64.15,-21.94|dublin:53.35,-6.26|edinburgh:55.95,-3.19|venice:45.44,12.32|florence:43.77,11.26|milan:45.46,9.19|naples:40.85,14.27|amalfi:40.63,14.6|sicily:37.6,14.02|sardinia:40.12,9.01|nice:43.7,7.27|zurich:47.38,8.54|geneva:46.2,6.14|munich:48.14,11.58|copenhagen:55.68,12.57|stockholm:59.33,18.07|oslo:59.91,10.75|helsinki:60.17,24.94|
rio de janeiro:-22.91,-43.17|buenos aires:-34.6,-58.38|lima:-12.05,-77.04|cusco:-13.53,-71.97|mexico city:19.43,-99.13|havana:23.11,-82.37|punta cana:18.58,-68.4|tenerife:28.29,-16.63|canary islands:28.29,-16.63|mallorca:39.7,3.02|ibiza:38.91,1.43|madeira:32.76,-16.96|azores:37.74,-25.67|
`;

const TABLE: Map<string, { lat: number; lng: number }> = new Map(
  RAW.split(/[|\n]/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const [name, coords] = s.split(":");
    const [lat, lng] = coords!.split(",").map(Number);
    return [name!.trim(), { lat: lat!, lng: lng! }];
  }),
);

/** Looks up the grouping key first, then each part of the full destination text. */
export function geoLookup(key: string, full: string): { lat: number; lng: number } | null {
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z֐-ۿ ]/g, " ").replace(/\s+/g, " ").trim();
  const k = norm(key);
  if (TABLE.has(k)) return TABLE.get(k)!;
  for (const part of full.split(/[,/–-]/).map(norm).filter(Boolean)) if (TABLE.has(part)) return TABLE.get(part)!;
  if (k.startsWith("the ") && TABLE.has(k.slice(4))) return TABLE.get(k.slice(4))!;
  return null;
}
