import PDFDocument from 'pdfkit';
import { getDb, getRiskFreeRate } from './database.ts';
import { getSchemeNavPoints } from './etl.ts';
import { computeDrawdownSeries, computeRollingReturns } from './analytics.ts';

function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return v.toFixed(digits);
}

function fmtInr(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `INR ${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function recordGeneratedReport(
  reportType: string,
  title: string,
  schemeCodes: number[],
  format: 'PDF' | 'CSV'
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO generated_reports (report_type, title, scheme_codes, format, created_at)
     VALUES (?, ?, ?, ?, datetime('now'))`
  ).run(reportType, title, schemeCodes.join(','), format);
}

function drawPdfHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string): void {
  doc.rect(0, 0, doc.page.width, 78).fill('#0F172A');
  doc.fillColor('#38BDF8').font('Helvetica-Bold').fontSize(11).text('FUNDSCOPE ANALYTICS & INTELLIGENCE', 48, 22);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(title, 48, 38, { width: doc.page.width - 96 });
  doc.fillColor('#94A3B8').font('Helvetica').fontSize(9).text(subtitle, 48, 60);
  doc.moveDown(2.5);
  doc.fillColor('#1E293B');
}

function drawPdfFooterAndDisclaimer(doc: PDFKit.PDFDocument, riskFreeRate: number): void {
  if (doc.y > doc.page.height - 140) {
    doc.addPage();
  }
  doc.moveDown(1);
  doc.strokeColor('#CBD5E1').lineWidth(0.5).moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).stroke();
  doc.moveDown(0.7);
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text('Methodology & Data Attribution');
  doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text(
    `Data Source: MFAPI.in public Indian Mutual Fund NAV repository. CAGR uses actual calendar days / 365.25. ` +
      `Annualized Volatility uses sample daily return std dev * sqrt(252). Sharpe & Sortino Ratios assume a configurable risk-free rate of ${(riskFreeRate * 100).toFixed(2)}% p.a. ` +
      `Beta and Alpha are computed only where >= 60 overlapping daily observations exist against the configured Nifty 50 Index benchmark.`,
    { align: 'left' }
  );
  doc.moveDown(0.5);
  doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(8).text(
    'Disclaimer: This report is generated for educational, research, and analytical purposes only. It does not constitute personalized investment advice. Mutual fund investments are subject to market risks.',
    { align: 'left' }
  );
}

function drawNavSparkline(doc: PDFKit.PDFDocument, points: { nav_date: string; nav: number }[], label: string): void {
  if (points.length < 5) return;
  const x = 48;
  const y = doc.y + 6;
  const w = doc.page.width - 96;
  const h = 110;

  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text(label, x, doc.y);
  const chartY = doc.y + 6;
  doc.rect(x, chartY, w, h).fillAndStroke('#F8FAFC', '#E2E8F0');

  const sampled = points.length > 180 ? points.filter((_, idx) => idx % Math.ceil(points.length / 180) === 0) : points;
  const minNav = Math.min(...sampled.map((p) => p.nav));
  const maxNav = Math.max(...sampled.map((p) => p.nav));
  const span = Math.max(1e-6, maxNav - minNav);

  doc.save();
  doc.strokeColor('#2563EB').lineWidth(1.5);
  sampled.forEach((pt, idx) => {
    const px = x + 10 + (idx / Math.max(1, sampled.length - 1)) * (w - 20);
    const py = chartY + h - 14 - ((pt.nav - minNav) / span) * (h - 28);
    if (idx === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  });
  doc.stroke();
  doc.restore();

  doc.fillColor('#64748B').font('Helvetica').fontSize(7.5);
  doc.text(`${sampled[0].nav_date} (${fmtInr(sampled[0].nav)})`, x + 8, chartY + h - 11);
  doc.text(
    `${sampled[sampled.length - 1].nav_date} (${fmtInr(sampled[sampled.length - 1].nav)})`,
    x + w - 160,
    chartY + h - 11,
    { width: 152, align: 'right' }
  );
  doc.y = chartY + h + 14;
}

function renderKeyValueGrid(doc: PDFKit.PDFDocument, rows: [string, string][]): void {
  const startX = 48;
  const colW = (doc.page.width - 96) / 2;
  let rowY = doc.y;
  rows.forEach(([k, v], i) => {
    const col = i % 2;
    if (col === 0 && i > 0) rowY += 22;
    const cellX = startX + col * colW;
    doc.rect(cellX, rowY, colW - 8, 19).fill('#F8FAFC');
    doc.fillColor('#475569').font('Helvetica').fontSize(8.5).text(k, cellX + 6, rowY + 5, { width: colW * 0.55 });
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(v, cellX + colW * 0.52, rowY + 5, {
      width: colW * 0.42,
      align: 'right',
    });
  });
  doc.y = rowY + 30;
}

export async function buildIndividualFundPdf(schemeCode: number, mode: 'fund' | 'performance' = 'fund'): Promise<Buffer> {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.*, ar.*
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       WHERE s.scheme_code = ?`
    )
    .get(schemeCode) as Record<string, any> | undefined;

  if (!row) {
    throw new Error(`Scheme ${schemeCode} not found in database.`);
  }

  const navPoints = getSchemeNavPoints(schemeCode);
  const riskFreeRate = getRiskFreeRate();
  const rolling1Y = computeRollingReturns(navPoints, 1);
  const dd = computeDrawdownSeries(navPoints);

  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));

  const title = mode === 'performance' ? 'Performance & Quantitative Risk Report' : 'Mutual Fund Analytical Fact Sheet';
  drawPdfHeader(doc, title, `Generated ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Scheme Code: ${schemeCode}`);

  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(13).text(row.scheme_name, 48, doc.y);
  doc.fillColor('#475569').font('Helvetica').fontSize(9.5).text(
    `${row.fund_house ?? 'AMC N/A'}  ·  ${row.scheme_category ?? row.broad_category}  ·  Risk: ${row.risk_level ?? 'N/A'}`
  );
  doc.moveDown(0.8);

  renderKeyValueGrid(doc, [
    ['Latest NAV', `${fmtInr(row.latest_nav)} (${row.latest_nav_date ?? 'N/A'})`],
    ['Analysis Window', `${row.first_nav_date ?? 'N/A'} to ${row.latest_nav_date ?? 'N/A'}`],
    ['1-Year Return', fmtPct(row.return_1y)],
    ['3-Year CAGR', fmtPct(row.cagr_3y)],
    ['5-Year CAGR', fmtPct(row.cagr_5y)],
    ['Full-Period CAGR', fmtPct(row.cagr)],
    ['Annualized Volatility', fmtPct(row.volatility)],
    ['Maximum Drawdown', fmtPct(dd.maxDrawdown ?? row.max_drawdown)],
    ['Sharpe Ratio', fmtNum(row.sharpe_ratio)],
    ['Sortino Ratio', fmtNum(row.sortino_ratio)],
    ['Benchmark Beta', fmtNum(row.beta)],
    ['CAPM Alpha', fmtPct(row.alpha)],
  ]);

  drawNavSparkline(doc, navPoints, 'Historical NAV Trajectory (INR)');

  if (rolling1Y.summary.count > 0) {
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text('1-Year Rolling Return Consistency');
    doc.moveDown(0.3);
    renderKeyValueGrid(doc, [
      ['Rolling Observations', String(rolling1Y.summary.count)],
      ['Positive 1Y Windows', fmtPct(rolling1Y.summary.positivePct, 1)],
      ['Median 1Y Rolling Return', fmtPct(rolling1Y.summary.median)],
      ['Best / Worst 1Y Window', `${fmtPct(rolling1Y.summary.max)} / ${fmtPct(rolling1Y.summary.min)}`],
    ]);
  }

  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text('Quantitative Interpretation');
  doc.fillColor('#334155').font('Helvetica').fontSize(9).text(
    `Over ${row.observations_count ?? navPoints.length} tracked NAV observations, this ${row.broad_category} scheme delivered a full-period CAGR of ${fmtPct(row.cagr)} ` +
      `with annualized volatility of ${fmtPct(row.volatility)}. Its Sharpe ratio of ${fmtNum(row.sharpe_ratio)} measures excess return per unit of total volatility relative to a ${(riskFreeRate * 100).toFixed(2)}% risk-free benchmark.`,
    { align: 'left' }
  );

  drawPdfFooterAndDisclaimer(doc, riskFreeRate);
  doc.end();

  recordGeneratedReport(
    mode === 'performance' ? 'Performance Analytics PDF' : 'Individual Fund PDF',
    `${row.scheme_name} (${schemeCode})`,
    [schemeCode],
    'PDF'
  );

  return await new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function buildComparisonPdf(schemeCodes: number[]): Promise<Buffer> {
  const db = getDb();
  const riskFreeRate = getRiskFreeRate();
  const placeholders = schemeCodes.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.broad_category, ar.*
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       WHERE s.scheme_code IN (${placeholders})`
    )
    .all(...schemeCodes) as Record<string, any>[];

  if (rows.length === 0) {
    throw new Error('No matching schemes found for comparison report.');
  }

  const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));

  drawPdfHeader(
    doc,
    'Multi-Fund Comparative Analytics Report',
    `Generated ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Comparing ${rows.length} Mutual Funds`
  );

  const cols = [
    { label: 'Scheme Name', w: 220 },
    { label: 'Cat.', w: 55 },
    { label: 'NAV (INR)', w: 68 },
    { label: '1Y Ret', w: 58 },
    { label: '3Y CAGR', w: 62 },
    { label: '5Y CAGR', w: 62 },
    { label: 'Vol.', w: 58 },
    { label: 'Sharpe', w: 54 },
    { label: 'Max DD', w: 62 },
    { label: 'Beta', w: 48 },
  ];

  let curX = 40;
  let curY = doc.y;
  doc.rect(40, curY, doc.page.width - 80, 22).fill('#1E293B');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
  cols.forEach((c) => {
    doc.text(c.label, curX + 4, curY + 7, { width: c.w - 8, align: c.label === 'Scheme Name' ? 'left' : 'right' });
    curX += c.w;
  });
  curY += 24;

  rows.forEach((r, idx) => {
    doc.rect(40, curY, doc.page.width - 80, 26).fill(idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
    let x = 40;
    const vals = [
      String(r.scheme_name).slice(0, 48),
      String(r.broad_category),
      r.latest_nav ? Number(r.latest_nav).toFixed(2) : 'N/A',
      fmtPct(r.return_1y),
      fmtPct(r.cagr_3y),
      fmtPct(r.cagr_5y),
      fmtPct(r.volatility),
      fmtNum(r.sharpe_ratio),
      fmtPct(r.max_drawdown),
      fmtNum(r.beta),
    ];
    cols.forEach((c, ci) => {
      doc.text(vals[ci], x + 4, curY + 8, { width: c.w - 8, align: ci === 0 ? 'left' : 'right' });
      x += c.w;
    });
    curY += 27;
  });

  doc.y = curY + 14;
  const bestSharpe = [...rows].sort((a, b) => (b.sharpe_ratio ?? -99) - (a.sharpe_ratio ?? -99))[0];
  if (bestSharpe) {
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10).text('Comparative Summary');
    doc.fillColor('#334155').font('Helvetica').fontSize(9).text(
      `Among the ${rows.length} evaluated schemes, ${bestSharpe.scheme_name} recorded the highest historical Sharpe Ratio (${fmtNum(bestSharpe.sharpe_ratio)}) ` +
        `with ${fmtPct(bestSharpe.return_1y)} 1-year return and ${fmtPct(bestSharpe.max_drawdown)} maximum drawdown.`
    );
  }

  drawPdfFooterAndDisclaimer(doc, riskFreeRate);
  doc.end();

  recordGeneratedReport(
    'Fund Comparison PDF',
    `Comparison (${rows.length} Funds)`,
    schemeCodes,
    'PDF'
  );

  return await new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function buildPortfolioPdf(analysisPayload: {
  totalInvestmentAmount: number;
  overlappingDays: number;
  dateRange: { start: string; end: string };
  riskFreeRate: number;
  currentPortfolio: {
    expectedReturnPct: number;
    volatilityPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
    projected1YValue: number;
    allocations: {
      schemeCode: number;
      schemeName: string;
      weightPct: number;
      amountInr: number;
      individualAnnReturnPct: number;
      individualVolPct: number;
    }[];
  };
  maxSharpeCandidate: {
    expectedReturnPct: number;
    volatilityPct: number;
    sharpeRatio: number;
  };
}): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));

  drawPdfHeader(
    doc,
    'Portfolio Risk & Markowitz Optimization Report',
    `Generated ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Overlapping Window: ${analysisPayload.dateRange.start} to ${analysisPayload.dateRange.end}`
  );

  renderKeyValueGrid(doc, [
    ['Total Portfolio Capital', fmtInr(analysisPayload.totalInvestmentAmount)],
    ['Overlapping Observations', `${analysisPayload.overlappingDays} trading days`],
    ['Expected Annual Return', `${analysisPayload.currentPortfolio.expectedReturnPct.toFixed(2)}%`],
    ['Portfolio Volatility', `${analysisPayload.currentPortfolio.volatilityPct.toFixed(2)}%`],
    ['Portfolio Sharpe Ratio', analysisPayload.currentPortfolio.sharpeRatio.toFixed(3)],
    ['Historical Max Drawdown', `${analysisPayload.currentPortfolio.maxDrawdownPct.toFixed(2)}%`],
    ['Max-Sharpe Frontier Return', `${analysisPayload.maxSharpeCandidate.expectedReturnPct.toFixed(2)}%`],
    ['Max-Sharpe Frontier Sharpe', analysisPayload.maxSharpeCandidate.sharpeRatio.toFixed(3)],
  ]);

  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10.5).text('Portfolio Constituents & Allocation');
  doc.moveDown(0.4);

  let y = doc.y;
  doc.rect(48, y, doc.page.width - 96, 20).fill('#1E293B');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
  doc.text('Scheme', 54, y + 6, { width: 220 });
  doc.text('Weight', 280, y + 6, { width: 55, align: 'right' });
  doc.text('Capital (INR)', 340, y + 6, { width: 85, align: 'right' });
  doc.text('Ann. Ret', 430, y + 6, { width: 55, align: 'right' });
  doc.text('Vol.', 490, y + 6, { width: 50, align: 'right' });
  y += 22;

  analysisPayload.currentPortfolio.allocations.forEach((a, idx) => {
    doc.rect(48, y, doc.page.width - 96, 22).fill(idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
    doc.text(a.schemeName.slice(0, 44), 54, y + 6, { width: 220 });
    doc.text(`${a.weightPct}%`, 280, y + 6, { width: 55, align: 'right' });
    doc.text(a.amountInr.toLocaleString('en-IN'), 340, y + 6, { width: 85, align: 'right' });
    doc.text(`${a.individualAnnReturnPct}%`, 430, y + 6, { width: 55, align: 'right' });
    doc.text(`${a.individualVolPct}%`, 490, y + 6, { width: 50, align: 'right' });
    y += 23;
  });

  doc.y = y + 14;
  drawPdfFooterAndDisclaimer(doc, analysisPayload.riskFreeRate);
  doc.end();

  recordGeneratedReport(
    'Portfolio Analysis PDF',
    `Portfolio (${analysisPayload.currentPortfolio.allocations.length} Holdings)`,
    analysisPayload.currentPortfolio.allocations.map((a) => a.schemeCode),
    'PDF'
  );

  return await new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function toCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSchemesCsv(): string {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.fund_house, s.scheme_category, s.scheme_type, s.broad_category,
              ar.latest_nav, ar.latest_nav_date, ar.absolute_return, ar.return_1y, ar.cagr_3y, ar.cagr_5y,
              ar.cagr, ar.volatility, ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown, ar.beta, ar.alpha,
              ar.observations_count, ar.first_nav_date, ar.risk_level
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       ORDER BY ar.return_1y DESC`
    )
    .all() as Record<string, unknown>[];

  const headers = [
    'scheme_code',
    'scheme_name',
    'fund_house',
    'scheme_category',
    'scheme_type',
    'broad_category',
    'latest_nav',
    'latest_nav_date',
    'absolute_return',
    'return_1y',
    'cagr_3y',
    'cagr_5y',
    'cagr',
    'volatility',
    'sharpe_ratio',
    'sortino_ratio',
    'max_drawdown',
    'beta',
    'alpha',
    'observations_count',
    'first_nav_date',
    'risk_level',
  ];

  const lines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(',')),
  ];

  recordGeneratedReport('Dataset Export CSV', 'All Tracked Schemes & Metrics', [], 'CSV');
  // UTF-8 BOM for Excel compatibility
  return '\uFEFF' + lines.join('\r\n');
}

export function buildSchemeNavCsv(schemeCode: number): string {
  const db = getDb();
  const scheme = db.prepare('SELECT scheme_name FROM schemes WHERE scheme_code = ?').get(schemeCode) as
    | { scheme_name: string }
    | undefined;
  const rows = getSchemeNavPoints(schemeCode);
  const lines = ['scheme_code,nav_date,nav', ...rows.map((r) => `${schemeCode},${r.nav_date},${r.nav}`)];
  recordGeneratedReport(
    'Historical NAV CSV',
    `${scheme?.scheme_name ?? schemeCode} NAV Series`,
    [schemeCode],
    'CSV'
  );
  return '\uFEFF' + lines.join('\r\n');
}

export function buildComparisonCsv(schemeCodes: number[]): string {
  const db = getDb();
  const placeholders = schemeCodes.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT s.scheme_code, s.scheme_name, s.fund_house, s.broad_category,
              ar.latest_nav, ar.latest_nav_date, ar.return_1y, ar.cagr_3y, ar.cagr_5y,
              ar.cagr, ar.volatility, ar.sharpe_ratio, ar.sortino_ratio, ar.max_drawdown, ar.beta, ar.alpha, ar.risk_level
       FROM schemes s
       LEFT JOIN analysis_results ar ON ar.scheme_code = s.scheme_code
       WHERE s.scheme_code IN (${placeholders})`
    )
    .all(...schemeCodes) as Record<string, unknown>[];

  const headers = [
    'scheme_code',
    'scheme_name',
    'fund_house',
    'broad_category',
    'latest_nav',
    'latest_nav_date',
    'return_1y',
    'cagr_3y',
    'cagr_5y',
    'cagr',
    'volatility',
    'sharpe_ratio',
    'sortino_ratio',
    'max_drawdown',
    'beta',
    'alpha',
    'risk_level',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(',')),
  ];
  recordGeneratedReport('Comparison CSV', `Fund Comparison (${rows.length} Funds)`, schemeCodes, 'CSV');
  return '\uFEFF' + lines.join('\r\n');
}
