const axios = require('axios');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'HackerNews';
const HN_API_BASE = 'https://hacker-news.firebaseio.com/v0';

/**
 * Fetch jobs from HackerNews Who's Hiring thread
 * This requires finding the latest "Who is hiring?" thread
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  try {
    // Search for the latest "Who is hiring" thread
    // By date and by the account that posts the monthly thread: a relevance
    // search returned a similar question from 2020.
    const searchUrl = 'https://hn.algolia.com/api/v1/search_by_date?query=%22who%20is%20hiring%22&tags=story,author_whoishiring&hitsPerPage=1';

    const searchResponse = await axios.get(searchUrl, { timeout: 10000 });
    const latestThread = searchResponse.data?.hits?.[0];

    if (!latestThread) {
      console.log(`[${SOURCE_NAME}] No hiring thread found`);
      return [];
    }

    // Get the thread details
    const threadId = latestThread.objectID;
    const threadResponse = await axios.get(`${HN_API_BASE}/item/${threadId}.json`, {
      timeout: 10000
    });

    const thread = threadResponse.data;
    const commentIds = thread?.kids || [];

    // Fetch first 50 comments (job postings)
    const jobPromises = commentIds.slice(0, 50).map(async (id) => {
      try {
        const commentResponse = await axios.get(`${HN_API_BASE}/item/${id}.json`, {
          timeout: 5000
        });
        return commentResponse.data;
      } catch {
        return null;
      }
    });

    const comments = await Promise.all(jobPromises);
    const validComments = comments.filter(c => c && c.text && !c.deleted && !c.dead);

    return validComments.map(comment => normalizeJob(comment, thread.time));
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
    return [];
  }
}

/**
 * Normalize job data to standard format
 */
function normalizeJob(comment, threadTime) {
  const text = comment.text || '';

  // Parse common patterns from HN job posts
  const companyMatch = text.match(/^([^|<\n]+)/);
  const locationMatch = text.match(/\|\s*([^|<\n]+(?:remote|on-?site|hybrid)[^|<\n]*)/i) ||
    text.match(/location[:\s]+([^<\n|]+)/i);
  const salaryMatch = text.match(/\$[\d,]+k?\s*-?\s*\$?[\d,]*k?/i);
  const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);

  // Extract title - usually first line has company and role
  const firstLine = text.split(/[<\n]/)[0];
  const titleMatch = firstLine.match(/\|\s*([^|]+(?:engineer|developer|devops)[^|]*)/i);

  return {
    job_title: titleMatch ? titleMatch[1].trim() : extractRole(text),
    company_name: companyMatch ? stripHtml(companyMatch[1]).trim() : 'Unknown',
    location: locationMatch ? stripHtml(locationMatch[1]).trim() : 'Not specified',
    job_type: 'Full-time',
    apply_link: `https://news.ycombinator.com/item?id=${comment.id}`,
    email: emailMatch ? emailMatch[1] : '',
    salary: salaryMatch ? salaryMatch[0] : 'Not specified',
    posted_date: comment.time ? new Date(comment.time * 1000) : new Date(threadTime * 1000),
    source: SOURCE_NAME,
    tags: extractTags(text),
    description: stripHtml(text.replace(/<p>/g, ' ').replace(/&#x2F;/g, '/').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')).slice(0, 8000)
  };
}

function stripHtml(text) {
  return (text || '').replace(/<[^>]*>/g, '').trim();
}

function extractRole(text) {
  const roleMatch = text.match(/(software|backend|frontend|full\s*stack|devops|node\.?js|java)\s*(engineer|developer)/i);
  return roleMatch ? roleMatch[0] : 'Software Engineer';
}

function extractTags(text) {
  const tags = [];
  const techKeywords = ['javascript', 'typescript', 'python', 'java', 'node', 'react', 'vue', 'angular', 'aws', 'docker', 'kubernetes', 'golang', 'rust'];

  techKeywords.forEach(tech => {
    if (text.toLowerCase().includes(tech)) {
      tags.push(tech);
    }
  });

  return tags;
}

module.exports = { fetchJobs };
