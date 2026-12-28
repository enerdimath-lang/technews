const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const relativeTime = require('dayjs/plugin/relativeTime');

dayjs.extend(utc);
dayjs.extend(relativeTime);

/**
 * Check if a date is within the specified hours from now
 * @param {string|Date} dateValue - The date to check
 * @param {number} hours - Number of hours (default 720 = 30 days)
 * @returns {boolean}
 */
function isWithinHours(dateValue, hours = 720) {
  if (!dateValue) {
    // If no date provided, include it (assume recent)
    return true;
  }

  try {
    const jobDate = dayjs(dateValue);

    // If invalid date, include the job
    if (!jobDate.isValid()) {
      return true;
    }

    const now = dayjs();
    const diffHours = now.diff(jobDate, 'hour');

    // Include jobs within the time window (or if date is in future/invalid)
    return diffHours <= hours;
  } catch (error) {
    // If date parsing fails, include the job
    return true;
  }
}

/**
 * Parse various date formats from job APIs
 * @param {string|number|Date} dateValue
 * @returns {dayjs.Dayjs}
 */
function parseJobDate(dateValue) {
  if (!dateValue) return null;

  // Handle Unix timestamp (seconds)
  if (typeof dateValue === 'number') {
    // Check if it's in seconds or milliseconds
    if (dateValue < 10000000000) {
      return dayjs.unix(dateValue);
    }
    return dayjs(dateValue);
  }

  // Handle ISO string or other formats
  return dayjs(dateValue);
}

/**
 * Format date for Excel output
 * @param {string|number|Date} dateValue
 * @returns {string}
 */
function formatDateForExcel(dateValue) {
  const parsed = parseJobDate(dateValue);
  if (!parsed || !parsed.isValid()) {
    return 'N/A';
  }
  return parsed.format('YYYY-MM-DD HH:mm');
}

/**
 * Filter jobs by date
 * @param {Array} jobs - Array of job objects
 * @param {number} hours - Hours window (default 24)
 * @returns {Array}
 */
function filterByDate(jobs, hours = 24) {
  return jobs.filter(job => {
    const dateField = job.posted_date || job.date || job.publication_date || job.created_at;
    return isWithinHours(dateField, hours);
  });
}

module.exports = {
  isWithinHours,
  parseJobDate,
  formatDateForExcel,
  filterByDate
};
