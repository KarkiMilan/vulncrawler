/**
 * Every place the crawler visits. Add / remove freely.
 *
 * type: "feed"    -> RSS/Atom feed (fetched through Playwright's request context)
 *       "github"  -> GitHub repo security advisories page (rendered with Playwright)
 *       "links"   -> any HTML page; collects <a> tags whose href matches linkPattern
 *       "cisa"    -> CISA Known Exploited Vulnerabilities JSON
 *
 * filter (optional RegExp): keep only items whose title matches.
 */

const githubRepos = [
  // JavaScript / TypeScript
  "facebook/react",
  "vercel/next.js",
  "angular/angular",
  "vuejs/core",
  "nuxt/nuxt",
  "sveltejs/svelte",
  "remix-run/react-router",
  "expressjs/express",
  "fastify/fastify",
  "nestjs/nest",
  "koajs/koa",
  "strapi/strapi",
  "vitejs/vite",
  // Python
  "pallets/flask",
  "fastapi/fastapi",
  "encode/django-rest-framework",
  // PHP
  "laravel/framework",
  "symfony/symfony",
  "yiisoft/yii2",
  // Java / .NET / Ruby / Go
  "spring-projects/spring-framework",
  "spring-projects/spring-boot",
  "dotnet/aspnetcore",
  "rails/rails",
  "gin-gonic/gin",
  "gofiber/fiber",
];

export const sources = [
  // ---- Official vendor feeds ------------------------------------------------
  { name: "Node.js", type: "feed", emoji: "🟩", url: "https://nodejs.org/en/feed/vulnerability.xml" },
  { name: "WordPress", type: "feed", emoji: "📰", url: "https://wordpress.org/news/category/security/feed/" },
  {
    name: "Django",
    type: "feed",
    emoji: "🎸",
    url: "https://www.djangoproject.com/rss/weblog/",
    filter: /security|cve|vulnerab/i,
  },
  { name: "Ruby on Rails", type: "feed", emoji: "💎", url: "https://discuss.rubyonrails.org/c/security-announcements/9.rss" },
  { name: "Drupal", type: "feed", emoji: "💧", url: "https://www.drupal.org/security/rss.xml" },

  // ---- Plain HTML pages (link scraping) --------------------------------------
  { name: "Spring Security", type: "links", emoji: "🍃", url: "https://spring.io/security", linkPattern: /\/security\/cve-/i },
  {
    name: "Symfony Advisories",
    type: "links",
    emoji: "🎼",
    url: "https://symfony.com/blog/category/security-advisories",
    linkPattern: /\/blog\/(cve|security|[a-z0-9-]*vulnerab)/i,
  },
  {
    name: "Apache Struts",
    type: "links",
    emoji: "🪶",
    url: "https://cwiki.apache.org/confluence/display/WW/Security+Bulletins",
    linkPattern: /\/display\/WW\/S2-\d+/i,
  },

  // ---- Exploited-in-the-wild list ---------------------------------------------
  {
    name: "CISA KEV",
    type: "cisa",
    emoji: "🚨",
    url: "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
  },

  // ---- GitHub security advisories per framework -------------------------------
  ...githubRepos.map((repo) => ({
    name: `GitHub: ${repo}`,
    type: "github",
    emoji: "🐙",
    repo,
    url: `https://github.com/${repo}/security/advisories`,
  })),
];
