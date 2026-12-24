const ExcelJS = require('exceljs');
const path = require('path');
const { formatDateForExcel } = require('./dateFilter');

/**
 * Export jobs to Excel file
 * @param {Array} jobs - Array of job objects
 * @returns {Promise<Buffer>} Excel file buffer
 */
async function exportToExcel(jobs) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Job Aggregator API';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Jobs', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  // Define columns
  worksheet.columns = [
    { header: 'Job Title', key: 'job_title', width: 40 },
    { header: 'Company', key: 'company_name', width: 25 },
    { header: 'Location', key: 'location', width: 20 },
    { header: 'Job Type', key: 'job_type', width: 15 },
    { header: 'Apply Link', key: 'apply_link', width: 50 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Salary', key: 'salary', width: 20 },
    { header: 'Posted Date', key: 'posted_date', width: 18 },
    { header: 'Source', key: 'source', width: 15 },
    { header: 'Tags/Skills', key: 'tags', width: 40 }
  ];

  // Style header row
  worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: '4472C4' }
  };
  worksheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  // Add data rows
  jobs.forEach((job, index) => {
    const row = worksheet.addRow({
      job_title: job.job_title || 'N/A',
      company_name: job.company_name || 'N/A',
      location: job.location || 'Remote',
      job_type: job.job_type || 'Full-time',
      apply_link: job.apply_link || 'N/A',
      email: job.email || 'N/A',
      salary: job.salary || 'Not specified',
      posted_date: formatDateForExcel(job.posted_date),
      source: job.source || 'Unknown',
      tags: Array.isArray(job.tags) ? job.tags.join(', ') : (job.tags || 'N/A')
    });

    // Make apply_link clickable
    if (job.apply_link && job.apply_link !== 'N/A') {
      row.getCell('apply_link').value = {
        text: job.apply_link,
        hyperlink: job.apply_link
      };
      row.getCell('apply_link').font = { color: { argb: '0563C1' }, underline: true };
    }

    // Alternate row colors
    if (index % 2 === 1) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'F2F2F2' }
      };
    }
  });

  // Auto-filter
  worksheet.autoFilter = {
    from: 'A1',
    to: `J${jobs.length + 1}`
  };

  // Generate buffer
  const buffer = await workbook.xlsx.writeBuffer();
  return buffer;
}

/**
 * Save Excel file to disk
 * @param {Array} jobs - Array of job objects
 * @param {string} filename - Output filename
 * @returns {Promise<string>} File path
 */
async function saveExcelFile(jobs, filename = null) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Job Aggregator API';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Jobs');

  // Same column setup as above
  worksheet.columns = [
    { header: 'Job Title', key: 'job_title', width: 40 },
    { header: 'Company', key: 'company_name', width: 25 },
    { header: 'Location', key: 'location', width: 20 },
    { header: 'Job Type', key: 'job_type', width: 15 },
    { header: 'Apply Link', key: 'apply_link', width: 50 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Salary', key: 'salary', width: 20 },
    { header: 'Posted Date', key: 'posted_date', width: 18 },
    { header: 'Source', key: 'source', width: 15 },
    { header: 'Tags/Skills', key: 'tags', width: 40 }
  ];

  jobs.forEach(job => {
    worksheet.addRow({
      job_title: job.job_title || 'N/A',
      company_name: job.company_name || 'N/A',
      location: job.location || 'Remote',
      job_type: job.job_type || 'Full-time',
      apply_link: job.apply_link || 'N/A',
      email: job.email || 'N/A',
      salary: job.salary || 'Not specified',
      posted_date: formatDateForExcel(job.posted_date),
      source: job.source || 'Unknown',
      tags: Array.isArray(job.tags) ? job.tags.join(', ') : (job.tags || 'N/A')
    });
  });

  const outputDir = path.join(__dirname, '../../output');
  const outputFilename = filename || `jobs_${new Date().toISOString().split('T')[0]}.xlsx`;
  const filePath = path.join(outputDir, outputFilename);

  await workbook.xlsx.writeFile(filePath);
  return filePath;
}

/**
 * Export the referral-hunt job list to Excel.
 * Columns match the /referral.html table — Company | Job Title | Job ID |
 * Location | Match Score | Job URL | Posted. No apply-link styling beyond
 * the hyperlink, since this list is for outreach, not applications.
 *
 * @param {Array<{job_id,job_title,company_name,location,match_score,apply_link,posted_date}>} jobs
 * @returns {Promise<Buffer>}
 */
async function exportReferralExcel(jobs) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Job Aggregator API';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Referral Jobs', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  ws.columns = [
    { header: 'Company',     key: 'company_name', width: 28 },
    { header: 'Job Title',   key: 'job_title',    width: 42 },
    { header: 'Job ID',      key: 'job_id',       width: 22 },
    { header: 'Location',    key: 'location',     width: 22 },
    { header: 'Match Score', key: 'match_score',  width: 13 },
    { header: 'Job URL',     key: 'apply_link',   width: 55 },
    { header: 'Posted Date', key: 'posted_date',  width: 18 }
  ];

  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '4472C4' } };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  jobs.forEach((j, idx) => {
    const row = ws.addRow({
      company_name: j.company_name || 'N/A',
      job_title:    j.job_title || 'N/A',
      job_id:       j.job_id || 'N/A',
      location:     j.location || 'Remote',
      match_score:  j.match_score ?? 0,
      apply_link:   j.apply_link || 'N/A',
      posted_date:  formatDateForExcel(j.posted_date)
    });

    if (j.apply_link) {
      row.getCell('apply_link').value = { text: j.apply_link, hyperlink: j.apply_link };
      row.getCell('apply_link').font = { color: { argb: '0563C1' }, underline: true };
    }

    if (idx % 2 === 1) {
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F2F2F2' } };
    }
  });

  ws.autoFilter = { from: 'A1', to: `G${jobs.length + 1}` };
  return workbook.xlsx.writeBuffer();
}

/**
 * Export the manually-curated referral leads (manual_jobs) for outreach.
 * Columns: Company | Job Title | Job ID | Career URL | Notes.
 *
 * @param {Array<{company_name,job_title,job_id,job_url,notes}>} rows
 * @returns {Promise<Buffer>}
 */
async function exportHuntExcel(rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Job Aggregator API';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Manual Hunt', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  ws.columns = [
    { header: 'Company',    key: 'company_name', width: 28 },
    { header: 'Job Title',  key: 'job_title',    width: 38 },
    { header: 'Job ID',     key: 'job_id',       width: 20 },
    { header: 'Career URL', key: 'job_url',      width: 55 },
    { header: 'Notes',      key: 'notes',        width: 40 }
  ];

  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '4472C4' } };
  ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

  rows.forEach((r, idx) => {
    const row = ws.addRow({
      company_name: r.company_name || 'N/A',
      job_title:    r.job_title || '',
      job_id:       r.job_id || '',
      job_url:      r.job_url || '',
      notes:        r.notes || ''
    });
    if (r.job_url) {
      row.getCell('job_url').value = { text: r.job_url, hyperlink: r.job_url };
      row.getCell('job_url').font = { color: { argb: '0563C1' }, underline: true };
    }
    if (idx % 2 === 1) {
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F2F2F2' } };
    }
  });

  if (rows.length) ws.autoFilter = { from: 'A1', to: `E${rows.length + 1}` };
  return workbook.xlsx.writeBuffer();
}

module.exports = {
  exportToExcel,
  saveExcelFile,
  exportReferralExcel,
  exportHuntExcel
};
