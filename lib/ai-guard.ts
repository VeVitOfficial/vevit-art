// lib/ai-guard.ts
// Rozpoznání AI robotů a skriptových stahovačů podle User-Agent.
// Pozn.: User-Agent jde podvrhnout. Tohle zastaví roboty, kteří se
// poctivě představí. Podvržené roboty chytá Vercel Firewall (Bot Management → AI Bots).
// Seznam jednou za měsíc porovnej s https://github.com/ai-robots-txt/ai.robots.txt
// a doplň sem i do public/robots.txt.
//
// Žádné importy z Node.js: soubor používá middleware.ts, které na Vercelu běží na Edge.

/** AI crawlery, asistenti a stahovače datových sad (porovnání bez ohledu na velikost písmen). */
const AI_BOT_PATTERNS: RegExp[] = [
  /GPTBot/i, /ChatGPT-User/i, /OAI-SearchBot/i, /\bOperator\b/i,
  /ClaudeBot/i, /Claude-User/i, /Claude-SearchBot/i, /Claude-Web/i, /anthropic-ai/i,
  /Google-Extended/i, /Google-CloudVertexBot/i, /GoogleOther/i,
  /Gemini-Deep-Research/i, /GoogleAgent-Mariner/i,
  /Applebot-Extended/i, /Amazonbot/i, /NovaAct/i,
  /meta-externalagent/i, /meta-externalfetcher/i, /FacebookBot/i,
  /PerplexityBot/i, /Perplexity-User/i,
  /CCBot/i, /Bytespider/i, /TikTokSpider/i,
  /cohere-ai/i, /cohere-training-data-crawler/i,
  /MistralAI-User/i, /DeepSeekBot/i, /PanguBot/i, /PetalBot/i,
  /AI2Bot/i, /Ai2Bot-Dolma/i, /YouBot/i, /PhindBot/i, /DuckAssistBot/i,
  /Diffbot/i, /ImagesiftBot/i, /img2dataset/i,
  /Omgili/i, /Webzio-Extended/i, /Timpibot/i, /iaskspider/i,
  /ICC-Crawler/i, /Cotoyogi/i, /FirecrawlAgent/i, /Crawlspace/i,
  /VelenPublicWebCrawler/i, /SBIntuitionsBot/i, /Panscient/i,
  /QualifiedBot/i, /FriendlyCrawler/i, /\bDevin\b/i, /TwinAgent/i,
  /YandexAdditional/i, /Scrapy/i,
];

/** Knihovny a nástroje, které běžný návštěvník nepoužívá. Blokují se jen u souborů děl. */
const SCRIPT_CLIENT_PATTERNS: RegExp[] = [
  /^curl\//i, /^Wget/i, /python-requests/i, /python-urllib/i, /aiohttp/i,
  /httpx/i, /Go-http-client/i, /^Java\//i, /okhttp/i, /node-fetch/i,
  /axios/i, /undici/i, /^node$/i, /libwww-perl/i, /HttpClient/i,
  /HeadlessChrome/i, /PhantomJS/i, /Puppeteer/i, /Playwright/i, /Selenium/i,
];

export function isAiBot(userAgent: string): boolean {
  return AI_BOT_PATTERNS.some((re) => re.test(userAgent));
}

export function isScriptClient(userAgent: string): boolean {
  return SCRIPT_CLIENT_PATTERNS.some((re) => re.test(userAgent));
}

/** Soubory, které musí číst každý robot, aby se o zákazu vůbec dozvěděl. */
export const ALWAYS_PUBLIC_PATHS = new Set([
  "/robots.txt",
  "/ai.txt",
  "/llms.txt",
  "/ai-policy",
]);

export const AI_POLICY_URL = "https://vevit.art/ai-policy";
