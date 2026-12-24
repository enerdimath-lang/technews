import type { Lesson } from '../lesson.ts';

const G = 'https://developers.google.com/search/docs';
const GSC = 'https://support.google.com/webmasters/answer';
const GA = 'https://support.google.com/analytics/answer';

/** Track 2: Technical SEO & Marketing. One lesson per day, day 1 first. */
export const SEO: Lesson[] = [
  {
    topic: 'How Google Search works: crawl, index, serve',
    doc: `${G}/fundamentals/how-search-works`,
    video: 'how Google Search works crawling indexing',
    summary: [
      'Google Search works in three stages called crawling, indexing and serving, and a page can fail at any one of them.',
      'Crawling means a program called Googlebot downloads a page that it found through links or through a sitemap.',
      'Indexing means Google analyses the text, images and tags of the page and stores it in a very large database.',
      'A common mistake is to think every crawled page is indexed, but Google does not promise to crawl or index any page.',
      'A good rule is to ask first which stage is broken, because a crawling problem and a ranking problem need different fixes.'
    ],
    task: 'Pick five pages from a WordPress or Shopify site you maintain and note for each one whether it is crawled, indexed and shown in search results.',
    quiz: {
      q: 'A new page is in the sitemap but does not appear in Google. What should you check first?',
      options: [
        'Whether the page has enough keywords in its text',
        'Whether Google has crawled and indexed the page',
        'Whether the page has been shared on social media'
      ],
      answer: 1,
      why: 'A page must be crawled and indexed before it can be served, so you confirm those stages before you look at content or ranking.'
    },
    speak: 'Explain in simple words how a new page on a website gets from being published to appearing in Google results.'
  },
  {
    topic: 'robots.txt: controlling crawling',
    doc: `${G}/crawling-indexing/robots/intro`,
    video: 'robots.txt explained Google Search Central',
    summary: [
      'A robots.txt file is a plain text file at the root of a site that tells crawlers which paths they may request.',
      'It matters because it protects your server from too many requests and keeps crawlers away from useless pages like internal search results.',
      'The file groups rules by user agent, and each group lists allow and disallow rules that match the start of a path.',
      'A common mistake is using it to hide a page, because a blocked page can still be indexed if other sites link to it.',
      'The rule to remember is that robots.txt controls crawling and not indexing, so use the noindex rule to keep a page out of Google.'
    ],
    task: 'Write a small Node.js script that downloads the robots.txt file of a site you maintain and prints every disallow rule with its user agent.',
    quiz: {
      q: 'A client wants a page removed from Google results. Why is a robots.txt disallow rule the wrong tool?',
      options: [
        'It blocks crawling, but the address can still be indexed from links',
        'It only works for images and videos, not for normal pages',
        'It takes more than one year before Google reads the file'
      ],
      answer: 0,
      why: 'Blocking a page in robots.txt stops Google from crawling it, but the address can still be indexed and shown without a description.'
    },
    speak: 'Explain the difference between blocking a page in robots.txt and keeping a page out of the Google index.'
  },
  {
    topic: 'Meta robots and noindex',
    doc: `${G}/crawling-indexing/block-indexing`,
    video: 'noindex meta robots tag explained',
    summary: [
      'The noindex rule tells search engines not to show a page in results, even when other sites link to it.',
      'You can set it with a robots meta tag in the page head or with a response header called X-Robots-Tag.',
      'The header version is useful for files that have no page head, such as documents in PDF format and images.',
      'A common mistake is to block the same page in robots.txt, because then Google never crawls it and never sees the noindex rule.',
      'A good rule is that a page you want removed must stay crawlable until Google has seen the noindex rule and dropped it.'
    ],
    task: 'Write a Node.js script that fetches ten addresses from one site and reports the robots meta tag and the X-Robots-Tag header for each.',
    quiz: {
      q: 'A page has the noindex rule and is also disallowed in robots.txt. What happens?',
      options: [
        'Google removes the page twice as fast as normal',
        'Google shows an error for the page in search results',
        'Google cannot crawl the page, so it never sees noindex'
      ],
      answer: 2,
      why: 'Google must be able to crawl a page to read its noindex rule, so the robots.txt block makes the noindex rule invisible.'
    },
    speak: 'Describe how you would keep a thank-you page or a staging page out of Google on a WordPress or Shopify site.'
  },
  {
    topic: 'XML sitemaps',
    doc: `${G}/crawling-indexing/sitemaps/overview`,
    video: 'XML sitemap explained Google Search Central',
    summary: [
      'An XML sitemap is a file that lists the pages you want search engines to find, with one entry for each address.',
      'It helps most on large sites, new sites with few links, and sites where some pages are hard to reach by links.',
      'One sitemap file can hold fifty thousand addresses or fifty megabytes, and a sitemap index file can point to many sitemaps.',
      'A common mistake is listing redirected, broken or noindex pages, which sends Google mixed signals about what you want indexed.',
      'Google ignores the priority and change frequency values, and it uses the last modified date only when that date is honest and accurate.'
    ],
    task: 'Write a Node.js script that reads a sitemap, requests every address in it, and lists the ones that do not return status 200.',
    quiz: {
      q: 'Which pages belong in an XML sitemap?',
      options: [
        'Every address the server can return, including redirects',
        'Only the canonical pages you want indexed that return status 200',
        'Only the home page and the main category pages'
      ],
      answer: 1,
      why: 'A sitemap is a list of preferred pages, so it should contain only indexable canonical addresses that load successfully.'
    },
    speak: 'Explain what a sitemap is for and how you check that the sitemap of a WordPress or Shopify site is healthy.'
  },
  {
    topic: 'Canonical URLs and duplicate content',
    doc: `${G}/crawling-indexing/consolidate-duplicate-urls`,
    video: 'canonical URL duplicate content explained',
    summary: [
      'A canonical address is the one version of a page that Google chooses to index when several addresses show the same content.',
      'Duplicates appear easily, for example through tracking parameters, filter pages, or a product that is reachable through several collection paths.',
      'You show your preference with a redirect, a canonical link tag, or by listing only the preferred address in the sitemap.',
      'A common mistake is sending mixed signals, such as a canonical tag that points to a page that redirects or has the noindex rule.',
      'Remember that a canonical tag is a strong hint and not a command, so Google may choose a different page if signals conflict.'
    ],
    task: 'Check twenty pages of one site with a Node.js script and report any page whose canonical tag is missing, points elsewhere, or points to a redirect.',
    quiz: {
      q: 'A product page is reachable at three addresses with the same content. What is the usual fix?',
      options: [
        'Point a canonical tag on all three to one preferred address',
        'Block two of the three addresses in the robots.txt file',
        'Rewrite the text so that each address looks a little different'
      ],
      answer: 0,
      why: 'A canonical tag tells Google which address to index and lets the signals from the duplicates combine on that one page.'
    },
    speak: 'Explain duplicate content and canonical tags to a marketing manager who is not technical.'
  },
  {
    topic: 'Redirects and HTTP status codes',
    doc: `${G}/crawling-indexing/301-redirects`,
    video: '301 302 redirects SEO explained',
    summary: [
      'A redirect sends visitors and crawlers from an old address to a new one, and the status code tells Google how to treat it.',
      'Codes 301 and 308 mean a permanent move, so Google treats the new address as the canonical one and passes signals to it.',
      'Codes 302 and 307 mean a temporary move, so Google usually keeps the old address in its index.',
      'Common mistakes are long redirect chains and pages that show a not found message but return status 200, which Google calls a soft 404.',
      'A good rule is one permanent redirect straight to the most relevant new page, and keep it in place for at least one year.'
    ],
    task: 'Write a Node.js script that follows each address in a list step by step and prints the full redirect chain with every status code.',
    quiz: {
      q: 'You change a product address permanently. Which response should the old address return?',
      options: [
        'A 302 redirect to the home page of the store',
        'A 404 page with a link to the new product page',
        'A 301 redirect to the new product page'
      ],
      answer: 2,
      why: 'A 301 redirect tells Google the move is permanent, so it indexes the new address and transfers the signals from the old one.'
    },
    speak: 'Describe how you handle redirects when a page address changes on a WordPress or Shopify site.'
  },
  {
    topic: 'Site architecture and internal links',
    doc: `${G}/crawling-indexing/links-crawlable`,
    video: 'internal linking site structure SEO',
    summary: [
      'Site architecture is the way pages are grouped and linked, from the home page to categories and then to detail pages.',
      'Internal links matter because Google discovers pages through them and uses the link text to understand what the target page is about.',
      'Google follows a link reliably only when it is an anchor element with a real address in its href attribute.',
      'A common mistake is an orphan page, which is a page that no other page links to, so crawlers rarely find it.',
      'A good rule is that every important page should be reachable in a few clicks and linked with clear, descriptive text.'
    ],
    task: 'Crawl one small site from the home page with a Node.js script, then compare the pages you found with the sitemap to list orphan pages.',
    quiz: {
      q: 'Which kind of navigation link can Google follow most reliably?',
      options: [
        'A button that changes the page with a click handler',
        'An anchor element with an href that holds a real address',
        'A text label that loads content when the user scrolls'
      ],
      answer: 1,
      why: 'Google extracts links from anchor elements with an href attribute, and it does not click buttons or scroll like a person.'
    },
    speak: 'Describe how the pages on a site you maintain are organised and how you would improve its internal links.'
  },
  {
    topic: 'Title links and meta descriptions',
    doc: `${G}/appearance/title-link`,
    video: 'title tags meta descriptions Google Search Central',
    summary: [
      'The title link is the clickable headline of a search result, and Google usually builds it from the title element of the page.',
      'The meta description is a short summary that Google may show as the snippet under the title link when it fits the search.',
      'Google can rewrite both, using the main heading, visible text or link text when your version is missing, repeated or unclear.',
      'Common mistakes are the same title on many pages, titles stuffed with keywords, and long template text before the useful words.',
      'A good rule is one unique, descriptive title and one honest description for each page, written for the person who is searching.'
    ],
    task: 'Export the titles and meta descriptions of twenty pages from a WordPress or Shopify site and mark any that are missing or duplicated.',
    quiz: {
      q: 'Google shows a different title in results than the one you wrote. What is the most likely reason?',
      options: [
        'Your title was unclear, repeated or did not match the page',
        'Google always replaces titles that are shorter than ten words',
        'The page was missing the meta keywords tag in its head'
      ],
      answer: 0,
      why: 'Google builds title links from several sources and may choose another one when the title element does not describe the page well.'
    },
    speak: 'Explain how you write a page title and a meta description when you update a product or blog page.'
  },
  {
    topic: 'Helpful, people-first content',
    doc: `${G}/fundamentals/creating-helpful-content`,
    video: 'helpful content people first Google guidelines',
    summary: [
      'People-first content is written to help a real reader, not mainly to attract visits from search engines.',
      'It matters because the ranking systems of Google are designed to reward content that is helpful, reliable and satisfying.',
      'Google suggests asking who created the content, how it was created, and why it was created.',
      'A common mistake is publishing many pages on topics you have no experience with, only because the keywords have high search volume.',
      'A useful rule is that experience, expertise, authority and trust guide quality, and trust is the most important of the four.'
    ],
    task: 'Review one blog post or product page with the self-assessment questions in the Google guide and write three specific improvements.',
    quiz: {
      q: 'According to Google, what is the best sign that content is people-first?',
      options: [
        'It reaches a fixed word count that Google prefers',
        'It repeats the main keyword in every paragraph',
        'A reader leaves feeling they learned enough for their goal'
      ],
      answer: 2,
      why: 'Google describes helpful content as content that leaves the reader satisfied, and it has no preferred word count or keyword density.'
    },
    speak: 'Explain how you decide whether a page on a site you maintain is helpful to visitors or needs to be improved.'
  },
  {
    topic: 'Structured data and JSON-LD basics',
    doc: `${G}/appearance/structured-data/intro-structured-data`,
    video: 'structured data JSON-LD introduction Google',
    summary: [
      'Structured data is a standard way to label the facts on a page, such as a product price or an article author.',
      'It matters because Google uses it to understand the page and to show richer results, such as star ratings or prices.',
      'Google recommends the JSON-LD format, which is a small block of data that sits apart from the visible page layout.',
      'A common mistake is marking up information that visitors cannot see on the page, which breaks the structured data rules of Google.',
      'Remember that valid markup makes a page eligible for a rich result, but Google never guarantees that it will show one.'
    ],
    task: 'Write a Node.js function that turns one product or article record from a database into valid JSON-LD and test the output.',
    quiz: {
      q: 'What does valid structured data guarantee?',
      options: [
        'A higher position than pages without structured data',
        'Only that the page is eligible for a rich result',
        'That Google shows star ratings within one week'
      ],
      answer: 1,
      why: 'Structured data makes a page eligible for rich results, but Google decides case by case whether to show them.'
    },
    speak: 'Explain what structured data is and why a store or a blog would add it to its pages.'
  },
  {
    topic: 'Product, Article, FAQ and Breadcrumb schema',
    doc: `${G}/appearance/structured-data/search-gallery`,
    video: 'Rich Results Test product schema tutorial',
    summary: [
      'Product markup describes the name, image, price, availability and reviews of an item so results can show those details.',
      'Article markup helps Google pick the right headline, image and date, and Breadcrumb markup shows the position of a page in the site.',
      'The Rich Results Test checks one page or one piece of code and reports which rich results it is eligible for.',
      'A common mistake is expecting FAQ rich results on a normal business site, because Google now limits them to well-known government and health sites.',
      'A good rule is to fill every required property, add recommended ones when the data is real, and test again after each theme change.'
    ],
    task: 'Run one product page and one blog post from a site you maintain through the Rich Results Test and list every error and warning.',
    quiz: {
      q: 'A client asks for FAQ markup on a shop page to get FAQ rich results. What do you tell them?',
      options: [
        'It will work if the page has more than five questions',
        'It works only when the questions are hidden from visitors',
        'Google limits FAQ rich results to well-known government and health sites'
      ],
      answer: 2,
      why: 'Google reduced FAQ rich results in 2023, so a normal business site will not get them even with valid markup.'
    },
    speak: 'Describe how you would check and fix the structured data on a product page.'
  },
  {
    topic: 'Search Console: setup and verification',
    doc: `${GSC}/9008080`,
    video: 'Google Search Console setup verify site',
    summary: [
      'Google Search Console is a free tool that shows how Google crawls, indexes and displays your site in search results.',
      'You must prove that you own the site before you can see its data, and this step is called verification.',
      'A domain property covers every subdomain and protocol and is verified with a record in the domain name system.',
      'A URL prefix property covers one exact address prefix and can be verified with a file, a tag or a Google Analytics account.',
      'A common mistake is removing the verification file or record later, because Google checks it again and access can be lost.'
    ],
    task: 'Open Search Console for a site you maintain, write down the property type and verification method, and list who has access.',
    quiz: {
      q: 'Which property type covers all subdomains and both the secure and non-secure versions of a site?',
      options: [
        'A domain property verified with a DNS record',
        'A URL prefix property verified with an HTML file',
        'A URL prefix property verified with a meta tag'
      ],
      answer: 0,
      why: 'A domain property includes every subdomain and protocol, and it can only be verified through a record in the domain name system.'
    },
    speak: 'Explain how you would set up Search Console for a new client site and which property type you would choose.'
  },
  {
    topic: 'Search Console: Performance report',
    doc: `${GSC}/7576553`,
    video: 'Search Console Performance report tutorial',
    summary: [
      'The Performance report shows how often your site appeared in Google Search and how often people clicked on it.',
      'Its four metrics are clicks, impressions, click-through rate and average position, and the data goes back sixteen months.',
      'You can break the data down by query, page, country, device, search appearance and date, and compare two date ranges.',
      'A common mistake is trusting average position alone, because it mixes many queries and changes when new low positions appear.',
      'A useful habit is to find pages with many impressions but a low click-through rate, then improve their titles and descriptions.'
    ],
    task: 'In the Performance report of a real site, compare the last 28 days with the previous period and note three pages that lost clicks.',
    quiz: {
      q: 'A page has many impressions and a good position but very few clicks. What is the most sensible first action?',
      options: [
        'Add the page to the robots.txt file',
        'Improve the title and description shown in results',
        'Submit the page for indexing again every day'
      ],
      answer: 1,
      why: 'Many impressions with few clicks means people see the result but do not choose it, so the title and snippet are the first things to improve.'
    },
    speak: 'Describe how you use the Search Console Performance report to decide which pages to update.'
  },
  {
    topic: 'Search Console: Page indexing and URL Inspection',
    doc: `${GSC}/7440203`,
    video: 'Search Console page indexing report URL inspection',
    summary: [
      'The Page indexing report counts which known pages are indexed and groups the rest by the reason they are not indexed.',
      'Typical reasons are a redirect, a noindex rule, a not found error, a duplicate page, or crawled but currently not indexed.',
      'The URL Inspection tool shows what Google knows about one address and can run a live test on the current page.',
      'A common mistake is treating every not indexed page as an error, because redirects and duplicates are meant to stay out of the index.',
      'The goal is that every important canonical page is indexed, not that every address on the site is indexed.'
    ],
    task: 'Open the Page indexing report for a real site, pick the two largest reasons, inspect one example address for each, and write the fix.',
    quiz: {
      q: 'The report shows many pages as "Page with redirect". What does that usually mean?',
      options: [
        'Google has given the site a manual penalty',
        'The sitemap file is broken and must be rebuilt',
        'Nothing is wrong, because redirected addresses should not be indexed'
      ],
      answer: 2,
      why: 'A redirected address is not indexed because Google indexes the target page instead, so this status is normally expected.'
    },
    speak: 'Explain how you investigate a page that is not indexed, step by step, using Search Console.'
  },
  {
    topic: 'Core Web Vitals',
    doc: 'https://web.dev/articles/vitals',
    video: 'Core Web Vitals LCP INP CLS explained',
    summary: [
      'Core Web Vitals are three measurements of real user experience that cover loading speed, response to input, and visual stability.',
      'Largest Contentful Paint measures when the main content appears, and a good value is two and a half seconds or less.',
      'Interaction to Next Paint measures how fast the page reacts to a click or tap, and a good value is two hundred milliseconds or less.',
      'Cumulative Layout Shift measures unexpected movement of content, and a good score is zero point one or less.',
      'A common mistake is still naming First Input Delay, which was replaced by Interaction to Next Paint in March 2024.'
    ],
    task: 'Check the Core Web Vitals report in Search Console for one site and write down which metric fails and on which group of pages.',
    quiz: {
      q: 'Which metric replaced First Input Delay as a Core Web Vital?',
      options: [
        'Interaction to Next Paint',
        'Time to First Byte',
        'First Contentful Paint'
      ],
      answer: 0,
      why: 'Interaction to Next Paint became a Core Web Vital in March 2024 because it measures responsiveness across the whole visit.'
    },
    speak: 'Explain the three Core Web Vitals in words that a store owner would understand.'
  },
  {
    topic: 'PageSpeed Insights and Lighthouse',
    doc: 'https://developers.google.com/speed/docs/insights/v5/about',
    video: 'PageSpeed Insights Lighthouse tutorial',
    summary: [
      'PageSpeed Insights reports the speed of one page on mobile and desktop and suggests ways to improve it.',
      'It shows field data from real Chrome users over the last 28 days and lab data from one Lighthouse test run.',
      'Field data decides whether a page passes Core Web Vitals, and lab data is for finding and debugging the cause.',
      'A common mistake is chasing a perfect Lighthouse score, although the score is a lab estimate and changes between runs.',
      'Typical fixes are smaller images, less unused script, faster server response, and reserved space for images and embedded content.'
    ],
    task: 'Run PageSpeed Insights on the home page and one product page of a real site and write the top three fixes for each.',
    quiz: {
      q: 'In PageSpeed Insights, which data shows whether real visitors have a good experience?',
      options: [
        'The Lighthouse performance score out of one hundred',
        'The field data collected from real Chrome users',
        'The list of passed audits at the bottom'
      ],
      answer: 1,
      why: 'Field data comes from real visits, while the Lighthouse score is a simulated lab test on one device and connection.'
    },
    speak: 'Describe how you would find out why a page is slow and what you would fix first.'
  },
  {
    topic: 'Mobile-first indexing',
    doc: `${G}/crawling-indexing/mobile/mobile-sites-mobile-first-indexing`,
    video: 'mobile-first indexing best practices Google',
    summary: [
      'Mobile-first indexing means Google uses the mobile version of a page, crawled by its smartphone crawler, for indexing and ranking.',
      'It matters because content that exists only on the desktop version may never be seen by Google.',
      'The mobile page needs the same main content, headings, structured data, robots meta tags and image descriptions as the desktop page.',
      'A common mistake is hiding or removing text, links or markup on small screens to make the layout simpler.',
      'Google recommends responsive design, where one address and one set of code adapts to every screen size.'
    ],
    task: 'Open three key pages of a real site on a phone and compare the content, links and structured data with the desktop version.',
    quiz: {
      q: 'A site shows a long product description on desktop but removes it on mobile. What is the risk?',
      options: [
        'Google indexes both versions and merges the text',
        'Google ignores the mobile page and uses only desktop',
        'Google indexes the mobile version, so the text may not count'
      ],
      answer: 2,
      why: 'With mobile-first indexing Google mainly uses the mobile version, so content missing there is missing from the index.'
    },
    speak: 'Explain what mobile-first indexing means and how you check that a theme is safe for it.'
  },
  {
    topic: 'JavaScript SEO',
    doc: `${G}/crawling-indexing/javascript/javascript-seo-basics`,
    video: 'JavaScript SEO basics Google Search Central',
    summary: [
      'JavaScript SEO is about making sure content that is built in the browser can still be crawled, rendered and indexed.',
      'Google handles such pages in three phases, which are crawling, rendering with a recent version of Chrome, and indexing.',
      'Rendering can wait in a queue, so content that needs scripts may be indexed later than plain server content.',
      'A common mistake is content that appears only after a click or scroll, because Googlebot does not interact with the page.',
      'A good rule is to send the important content, links, title and canonical tag from the server whenever possible.'
    ],
    task: 'Compare the raw server response of one page with the rendered version in the URL Inspection tool and list what appears only after rendering.',
    quiz: {
      q: 'Product reviews load only after the visitor clicks a "Show reviews" button. Will Google index them?',
      options: [
        'Probably not, because Googlebot does not click buttons',
        'Yes, because Googlebot clicks every button it finds',
        'Yes, but only after the page is one year old'
      ],
      answer: 0,
      why: 'Googlebot renders the page but does not click or scroll like a person, so content behind an action is usually not seen.'
    },
    speak: 'Explain to a front-end developer why server rendering helps search engines and how you would test a page built with scripts.'
  },
  {
    topic: 'hreflang and international sites',
    doc: `${G}/specialty/international/localized-versions`,
    video: 'hreflang tags international SEO explained',
    summary: [
      'The hreflang annotation tells Google which language or regional version of a page to show to each searcher.',
      'It matters for sites with the same content in several languages or for several countries, such as American and British stores.',
      'You can add it in the page head, in a response header, or in the sitemap, and one method is enough.',
      'A common mistake is a missing return link, because every version must list itself and all other versions or Google ignores the set.',
      'Use a language code with an optional country code, and add the x-default value for visitors who match no version.'
    ],
    task: 'Write a Node.js script that reads the hreflang annotations of two language versions of a page and checks that each one links back.',
    quiz: {
      q: 'Page A lists page B as its German version, but page B does not list page A. What does Google do?',
      options: [
        'It follows the annotation because one direction is enough',
        'It may ignore the annotation because the link is not confirmed',
        'It removes both pages from the index as duplicates'
      ],
      answer: 1,
      why: 'Annotations in hreflang must be confirmed in both directions, otherwise Google cannot trust them and may ignore them.'
    },
    speak: 'Explain how you would set up a store that sells in two countries with two languages so that Google shows the right version.'
  },
  {
    topic: 'Image SEO',
    doc: `${G}/appearance/google-images`,
    video: 'image SEO best practices alt text',
    summary: [
      'Image SEO helps Google find, understand and show your images in normal results and in Google Images.',
      'Google indexes images that use a standard image element in the page, but it does not index images set as backgrounds in style sheets.',
      'Alt text describes the image for people who use screen readers and gives Google the most useful context about it.',
      'A common mistake is stuffing keywords into alt text or uploading very large files that make the page slow.',
      'A good rule is a descriptive file name, short honest alt text, a modern format such as WebP, and a set width and height.'
    ],
    task: 'Write a Node.js script that lists every image on one page with its alt text, file size and format, and flag the ones that need work.',
    quiz: {
      q: 'What is the main purpose of alt text on an image?',
      options: [
        'To hold as many keywords as the field allows',
        'To make the image file download more quickly',
        'To describe the image for people and search engines'
      ],
      answer: 2,
      why: 'Alt text is first for accessibility and also gives Google context, so it should describe the image clearly without keyword stuffing.'
    },
    speak: 'Describe how you prepare and upload product or blog images so that they load fast and are understood by Google.'
  },
  {
    topic: 'WordPress SEO setup',
    doc: 'https://wordpress.org/documentation/article/search-engine-optimization/',
    video: 'WordPress SEO setup tutorial beginners',
    summary: [
      'WordPress gives a good technical base for SEO, and a plugin such as Yoast or Rank Math adds control over titles and tags.',
      'The permalink setting decides the address format, and the post name option gives short, readable addresses.',
      'WordPress has created a basic sitemap automatically since version five point five, and SEO plugins usually replace it with their own.',
      'A common mistake is leaving the box that discourages search engines ticked after launch, which adds the noindex rule to the whole site.',
      'A good rule is one SEO plugin only, few other plugins, and a check of titles, canonicals and the sitemap after each update.'
    ],
    task: 'On a WordPress site, check the search engine visibility box, the permalink setting, the sitemap address, and the title of five pages.',
    quiz: {
      q: 'A new WordPress site has been live for a month and no page is indexed. What do you check first?',
      options: [
        'The search engine visibility box under Reading settings',
        'The number of blog posts published each week',
        'The colour contrast and font size of the theme'
      ],
      answer: 0,
      why: 'If the visibility box is ticked, WordPress asks search engines not to index the site, which is a common mistake after moving from staging.'
    },
    speak: 'Describe the SEO checks you do on a WordPress site after a new page or a plugin update goes live.'
  },
  {
    topic: 'Shopify SEO setup',
    doc: 'https://shopify.dev/docs/storefronts/themes/seo',
    video: 'Shopify SEO tutorial technical setup',
    summary: [
      'Shopify creates the sitemap, the robots.txt file and canonical tags for a store automatically.',
      'You edit the title, meta description and address handle of each product, collection and page in its search engine listing section.',
      'The address structure is fixed, so products and collections always sit under set folders that you cannot rename.',
      'A common mistake is changing a handle without keeping the redirect, or linking to products through collection paths that create duplicates.',
      'Theme code controls structured data and speed, so test the product markup and remove unused apps after a theme change.'
    ],
    task: 'On a Shopify store, review the search engine listing of five products and check the sitemap, robots.txt file and product structured data.',
    quiz: {
      q: 'On Shopify, a product can be reached under a collection path and under its own product path. How is duplication handled?',
      options: [
        'Shopify blocks the product path in the robots.txt file',
        'The canonical tag points to the main product address',
        'Shopify deletes the collection path after thirty days'
      ],
      answer: 1,
      why: 'Shopify themes output a canonical tag that points to the main product address, so the collection path version is treated as a duplicate.'
    },
    speak: 'Explain what Shopify handles automatically for SEO and what you still need to check or edit by hand.'
  },
  {
    topic: 'GA4 basics: events and properties',
    doc: `${GA}/9322688`,
    video: 'Google Analytics 4 events explained beginners',
    summary: [
      'Google Analytics 4 records every interaction as an event, such as a page view, a scroll, or a purchase.',
      'An account holds properties, and each property holds data streams for a website or an app.',
      'There are automatically collected events, enhanced measurement events, recommended events with fixed names, and custom events you define yourself.',
      'A common mistake is inventing a custom event when a recommended event already exists, which loses the standard reports for that event.',
      'Each event carries parameters with extra detail, and a custom parameter must be registered as a custom dimension to appear in reports.'
    ],
    task: 'Open the realtime report in GA4 for a site, trigger five different events yourself, and write down the name and parameters of each.',
    quiz: {
      q: 'How does GA4 record a page view?',
      options: [
        'As a session, which is the basic unit of all data',
        'As a hit type that is separate from events',
        'As an event, like every other interaction'
      ],
      answer: 2,
      why: 'GA4 uses an event-based model, so a page view is simply an event named page view with its own parameters.'
    },
    speak: 'Explain how Google Analytics 4 collects data and what an event and a parameter are.'
  },
  {
    topic: 'GA4 key events and UTM tagging',
    doc: `${GA}/9267568`,
    video: 'GA4 key events UTM parameters tutorial',
    summary: [
      'A key event is an event you mark as important for the business, such as a purchase or a contact form submission.',
      'Google renamed conversions to key events in 2024, and the word conversion is now used for Google Ads reporting.',
      'UTM parameters are labels added to a link that tell GA4 the source, medium and campaign of each visit.',
      'A common mistake is putting UTM parameters on internal links, which starts a new session source and hides where the visitor really came from.',
      'A good rule is a shared naming list in lowercase, so that the same email campaign never appears under three different spellings.'
    ],
    task: 'Mark one meaningful event as a key event in a GA4 property and build a tagged link for an email campaign with the campaign URL builder.',
    quiz: {
      q: 'Where should you never add UTM parameters?',
      options: [
        'On links between pages of your own site',
        'On links inside an email newsletter',
        'On links in a paid social media post'
      ],
      answer: 0,
      why: 'UTM parameters on internal links overwrite the original traffic source, so reports no longer show how the visitor first arrived.'
    },
    speak: 'Describe how you would track which email campaign brings the most form submissions or orders.'
  },
  {
    topic: 'GA4 with Search Console and Looker Studio',
    doc: `${GA}/10737381`,
    video: 'connect Search Console GA4 Looker Studio',
    summary: [
      'Linking Search Console to GA4 lets you see search queries and landing pages next to on-site behaviour.',
      'The link is created in the GA4 admin area, and it joins one Search Console property to one web data stream.',
      'Looker Studio is a free reporting tool that connects to both sources and builds dashboards that refresh automatically.',
      'A common mistake is expecting clicks in Search Console to equal sessions in GA4, although the two tools count different things.',
      'A good client report shows clicks, impressions, top queries, top landing pages and key events on one page with a clear date range.'
    ],
    task: 'Build a one-page Looker Studio report with a Search Console source showing clicks, impressions and the top ten queries and pages.',
    quiz: {
      q: 'Why do clicks in Search Console differ from organic sessions in GA4?',
      options: [
        'One of the two tools is always configured wrongly',
        'They measure different things in different ways',
        'Search Console counts visits from every search engine'
      ],
      answer: 1,
      why: 'A click is counted by Google Search while a session is counted by a script on the site, and consent, blockers and time zones change the totals.'
    },
    speak: 'Describe the monthly SEO report you would build for a small business owner and which numbers you would include.'
  },
  {
    topic: 'Programmatic SEO: templates and data',
    doc: `${G}/essentials`,
    video: 'programmatic SEO tutorial templates data',
    summary: [
      'Programmatic SEO means creating many pages from one template and one structured dataset instead of writing each page by hand.',
      'It works well when people search the same question with many variations, such as a service in each city or a tool for each integration.',
      'Each page is built from a database row, so data quality decides whether the page is useful.',
      'A common mistake is changing only one word, like the city name, so every page has the same text and no unique value.',
      'A good rule is that every generated page needs unique data, a clear purpose, internal links, and a place in the sitemap.'
    ],
    task: 'Design a page template and a PostgreSQL table for twenty programmatic pages, and write a Node.js script that renders three sample pages.',
    quiz: {
      q: 'What makes a programmatic page worth indexing?',
      options: [
        'It is longer than one thousand words',
        'It was generated on a fast server',
        'It has unique, useful data for its specific search'
      ],
      answer: 2,
      why: 'Google rewards pages that help the searcher, so each generated page needs real, specific information and not only a changed keyword.'
    },
    speak: 'Explain how you would use your database and backend skills to build a set of programmatic SEO pages for a client.'
  },
  {
    topic: 'Programmatic SEO guardrails and spam policies',
    doc: `${G}/essentials/spam-policies`,
    video: 'Google spam policies scaled content abuse',
    summary: [
      'The spam policies of Google describe practices that can make a page or a whole site rank lower or disappear from results.',
      'Scaled content abuse means producing many pages mainly to manipulate rankings, with little value for the people who visit them.',
      'The policy applies whether the pages are made by people, by automation, by artificial intelligence, or by a mix.',
      'A common mistake is launching thousands of thin pages at once, or doorway pages that all lead visitors to the same destination.',
      'A safe rule is to launch in small batches, check indexing and engagement, and remove or noindex pages that have nothing unique.'
    ],
    task: 'Write a quality checklist for generated pages and a SQL query that finds rows with too little data to deserve their own page.',
    quiz: {
      q: 'According to Google, what decides whether mass-produced pages are scaled content abuse?',
      options: [
        'Whether the pages exist mainly to manipulate rankings without helping users',
        'Whether the pages were written with artificial intelligence tools',
        'Whether the site publishes more than one hundred pages a month'
      ],
      answer: 0,
      why: 'The policy looks at purpose and value, not at the method or the number, so helpful pages made with automation are allowed.'
    },
    speak: 'Explain how you would keep a programmatic SEO project safe from being treated as spam by Google.'
  },
  {
    topic: 'Automating audits with Search Console APIs',
    doc: 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query',
    video: 'Search Console API tutorial Node.js',
    summary: [
      'The Search Console API lets a script read performance data, manage sitemaps and inspect addresses without opening the website.',
      'The Search Analytics query method returns clicks, impressions, click-through rate and position, grouped by dimensions such as query, page or date.',
      'One request returns at most twenty-five thousand rows, so a script must page through results with a start row value.',
      'The URL Inspection API returns the index status of one address and is limited to about two thousand requests a day for each property.',
      'A common mistake is using the Indexing API for normal pages, although Google supports it only for job posting and livestream pages.'
    ],
    task: 'Write a Node.js script that calls the Search Analytics query method for the last 28 days and saves the rows to a PostgreSQL table.',
    quiz: {
      q: 'You need the index status of five hundred product pages every week. Which tool fits best?',
      options: [
        'The Indexing API, which requests indexing for any page',
        'The URL Inspection API, called once for each address',
        'The Search Analytics method with a page filter'
      ],
      answer: 1,
      why: 'The URL Inspection API returns the indexed status of a single address, and five hundred calls fit well inside the daily quota.'
    },
    speak: 'Describe an SEO audit that you could automate with a script and how it would save time for an agency.'
  },
  {
    topic: 'Crawl budget and log file analysis',
    doc: `${G}/crawling-indexing/large-site-managing-crawl-budget`,
    video: 'crawl budget log file analysis SEO',
    summary: [
      'Crawl budget is the number of pages Google can and wants to crawl on a site in a given time.',
      'It depends on how many requests the server can handle and on how much Google wants the content.',
      'It matters mainly for very large sites or sites that change very often, and small sites rarely need to worry about it.',
      'A common mistake is letting filters and parameters create endless address combinations, which wastes crawling on duplicates.',
      'Server logs show exactly which addresses Googlebot requested, and the Crawl Stats report in Search Console gives a summary.'
    ],
    task: 'Write a Node.js script that reads a web server access log, keeps the Googlebot requests, and counts them by path and status code.',
    quiz: {
      q: 'A blog with three hundred pages asks you to optimise its crawl budget. What is the honest answer?',
      options: [
        'It is urgent, because every site has a daily limit of one hundred pages',
        'It needs a noindex rule on most pages to save budget',
        'It is rarely needed, because Google crawls small sites easily'
      ],
      answer: 2,
      why: 'Google says crawl budget is mostly a concern for very large or rapidly changing sites, so a small blog should focus on content and links.'
    },
    speak: 'Explain what crawl budget is and how server logs help you understand what Googlebot does on a site.'
  },
  {
    topic: 'Mock interview: audit a site in 30 minutes',
    doc: `${G}/fundamentals/seo-starter-guide`,
    video: 'technical SEO audit step by step',
    summary: [
      'A quick technical audit follows the same order as Google, which is crawling first, then indexing, then how the result appears.',
      'Start with the robots.txt file, the sitemap, the status codes and the redirects of the most important pages.',
      'Next check the noindex rules, the canonical tags and the Page indexing report to see what Google has actually kept.',
      'Then review titles, structured data, mobile layout and Core Web Vitals on one example of each page type.',
      'A common mistake is giving a long list with no order, so finish with the three fixes that have the most impact and the least effort.'
    ],
    task: 'Set a 30-minute timer, audit one small public site in this order, and write a half-page summary with your top three fixes.',
    quiz: {
      q: 'An interviewer gives you thirty minutes to audit a site. Where do you start?',
      options: [
        'Check that key pages can be crawled and indexed',
        'Rewrite the meta descriptions of every page',
        'Count the keywords on the home page'
      ],
      answer: 0,
      why: 'Nothing else matters if Google cannot crawl and index the important pages, so access and indexing come before content details.'
    },
    speak: 'Describe how you would audit a website you have never seen before if you had only thirty minutes.'
  }
];
