import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

/**
 * Synthetic lead sheets from different tools, each with the leads a person would expect to
 * find after importing it. Everything here is made up; nothing is read from the user's files.
 */

/** A lead as the user expects to see it after the import. A blank cell must stay '' . */
export interface Expected {
  name: string;
  company?: string;
  title?: string;
  mobile?: string;
  alt?: string;
  email?: string;
  linkedin?: string;
  notes?: string;
}

export interface SheetCase {
  id: string;
  title: string;
  /** Writes the file into `dir` and returns its path. */
  build(dir: string): Promise<string>;
  /** The leads expected, in order. Omit when only the behaviour is recorded. */
  expected?: Expected[];
  /** Which sheet of the workbook to import (default: the one the app opens). */
  sheet?: number;
  /** Text the Map step must show (after the sheet is opened) and the result page must show. */
  mapText?: RegExp[];
  resultText?: RegExp[];
  /** True when the app is expected to refuse the file at the Map step. */
  refuse?: RegExp;
  /** A known, reported defect: the check is expected to fail until it is fixed (see KNOWN_ISSUES.md). */
  knownFailure?: string;
  /** Skip the field-by-field check (very large files). */
  bigFile?: boolean;
}

type Cell = string | number | null | { text: string; hyperlink: string };

async function writeXlsx(file: string, sheets: { name: string; rows: Cell[][] }[]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name);
    sheet.rows.forEach((cells, r) => {
      cells.forEach((value, c) => {
        if (value === null || value === '') return;
        ws.getCell(r + 1, c + 1).value = value;
      });
    });
  }
  await workbook.xlsx.writeFile(file);
  return file;
}

function csvLine(cells: string[], delimiter = ','): string {
  return cells
    .map((c) => (/[",;\r\n\t]/.test(c) || c !== c.trim() ? `"${c.replace(/"/g, '""')}"` : c))
    .join(delimiter);
}
function writeCsv(file: string, rows: string[][], options: { delimiter?: string; bom?: boolean; eol?: string } = {}): string {
  const text = rows.map((r) => csvLine(r, options.delimiter)).join(options.eol ?? '\r\n') + (options.eol ?? '\r\n');
  fs.writeFileSync(file, (options.bom ? '﻿' : '') + text, 'utf8');
  return file;
}

const at = (dir: string, name: string) => path.join(dir, name);

/* ------------------------------------------------------------------ the cases */

export const CASES: SheetCase[] = [
  {
    id: '01-old-nine-columns',
    title: 'Old nine-column format, notes typed in unheaded columns',
    async build(dir) {
      const head = ['First Name', 'Last Name', 'Title', 'Company Name', 'Email', 'Mobile Phone', 'Person Linkedin Url', 'Website', 'Remarks'];
      return writeXlsx(at(dir, '01-old-nine.xlsx'), [
        {
          name: 'Leads',
          rows: [
            head,
            ['Asha', 'Rao', 'Purchase Manager', 'Rao Textiles Pvt Ltd', 'asha.rao@example.com', '+91 98765 43210', 'https://www.linkedin.com/in/asha-rao', 'https://raotextiles.example', 'Called twice, interested in samples', 'Send brochure', 'Call after Diwali'],
            ['Bela', 'Shah', null, 'Shah & Sons', null, '9876500002', null, null, null, 'only a note in column J'],
            ['Chitra', null, 'CEO', 'Chitra Labs', 'c@example.com', null, null, null, null],
            [null, 'Desai', null, 'Desai Co', null, '9876500004', null, null, null],
            ['Dev', 'Patel', 'Head', 'Patel Inc', 'dev@example.com', '9876500005', null, null, 'Remark five', null, 'extra K'],
          ],
        },
      ]);
    },
    expected: [
      { name: 'Asha Rao', company: 'Rao Textiles Pvt Ltd', title: 'Purchase Manager', email: 'asha.rao@example.com', mobile: '+91 98765 43210', linkedin: 'https://www.linkedin.com/in/asha-rao', notes: 'Called twice, interested in samples\nSend brochure\nCall after Diwali' },
      { name: 'Bela Shah', company: 'Shah & Sons', mobile: '9876500002', notes: 'only a note in column J' },
      { name: 'Chitra', company: 'Chitra Labs', title: 'CEO', email: 'c@example.com' },
      { name: 'Desai', company: 'Desai Co', mobile: '9876500004' },
      { name: 'Dev Patel', company: 'Patel Inc', title: 'Head', email: 'dev@example.com', mobile: '9876500005', notes: 'Remark five\nextra K' },
    ],
  },
  {
    id: '02-sales-database',
    title: 'Sales-database export: three phone columns, many extra columns',
    async build(dir) {
      const head = ['First Name', 'Last Name', 'Title', 'Company', 'Seniority', 'Departments', 'Email', 'Email Status', 'Work Direct Phone', 'Mobile Phone', 'Corporate Phone', '# Employees', 'Industry', 'Keywords', 'Person Linkedin Url', 'Website', 'Company Linkedin Url', 'City', 'State', 'Country', 'Annual Revenue', 'SEO Description', 'Technologies'];
      const base = (n: number) => ['Seniority', 'Dept', 'Verified'].map((x) => `${x}${n}`);
      const row = (first: string, last: string, title: string, company: string, email: string, direct: string, mobile: string, corp: string, n: number) => [
        first, last, title, company, 'Senior', 'Sales', email, 'Verified', direct, mobile, corp, 250 + n, 'Textiles', 'yarn, cotton, export', `https://www.linkedin.com/in/${first.toLowerCase()}-${last.toLowerCase()}`, `https://${company.split(' ')[0]!.toLowerCase()}.example`, `https://www.linkedin.com/company/${n}`, 'Surat', 'Gujarat', 'India', `${n}M`, 'We make cloth for the world and sell it widely every year.', 'Shopify, AWS',
      ];
      void base;
      return writeXlsx(at(dir, '02-sales-db.xlsx'), [
        {
          name: 'Contacts',
          rows: [
            head,
            row('Anil', 'Mehta', 'VP Sales', 'Mehta Mills', 'anil@mehta.example', '+91 22 4000 0001', '+91 98200 00001', '+91 22 4000 0000', 1),
            row('Bina', 'Joshi', 'Buyer', 'Joshi Fabrics', 'bina@joshi.example', '+91 22 4000 0002', '', '+91 22 4000 0099', 2),
            row('Carl', 'Dsouza', 'Owner', 'Dsouza Dyes', 'carl@dsouza.example', '', '', '+91 22 4000 0003', 3),
            row('Dia', 'Nair', 'Manager', 'Nair Knits', 'dia@nair.example', '', '+91 98200 00004', '', 4),
            row('Esha', 'Pillai', 'Director', 'Pillai Prints', 'esha@pillai.example', '+91 22 4000 0005', '+91 98200 00005', '+91 22 4000 0095', 5),
          ],
        },
      ]);
    },
    // The person's own numbers (direct dial, then mobile) are kept; the company switchboard is the third column and is not.
    // Where a row has nothing in the first phone column, its second number becomes the mobile number (KI-30).
    expected: [
      { name: 'Anil Mehta', company: 'Mehta Mills', title: 'VP Sales', email: 'anil@mehta.example', mobile: '+91 22 4000 0001', alt: '+91 98200 00001', linkedin: 'https://www.linkedin.com/in/anil-mehta' },
      { name: 'Bina Joshi', company: 'Joshi Fabrics', title: 'Buyer', email: 'bina@joshi.example', mobile: '+91 22 4000 0002', linkedin: 'https://www.linkedin.com/in/bina-joshi' },
      { name: 'Carl Dsouza', company: 'Dsouza Dyes', title: 'Owner', email: 'carl@dsouza.example', linkedin: 'https://www.linkedin.com/in/carl-dsouza' },
      { name: 'Dia Nair', company: 'Nair Knits', title: 'Manager', email: 'dia@nair.example', mobile: '+91 98200 00004', linkedin: 'https://www.linkedin.com/in/dia-nair' },
      { name: 'Esha Pillai', company: 'Pillai Prints', title: 'Director', email: 'esha@pillai.example', mobile: '+91 22 4000 0005', alt: '+91 98200 00005', linkedin: 'https://www.linkedin.com/in/esha-pillai' },
    ],
  },
  {
    id: '03-phone1-phone2-alternate',
    title: 'Phone 1 / Phone 2 / Alternate',
    async build(dir) {
      return writeCsv(at(dir, '03-phones.csv'), [
        ['Name', 'Company', 'Phone 1', 'Phone 2', 'Alternate', 'Email', 'Designation'],
        ['Farid Khan', 'Khan Exports', '9811100001', '9811100002', '9811100003', 'farid@khan.example', 'MD'],
        ['Gita Rane', 'Rane Co', '', '9811100012', '', '', ''],
        ['Hari Om', 'Om Traders', '9811100021', '9811100021', '', '', ''],
        ['Indu Sen', 'Sen Co', '9811100031', '', '9811100033', '', ''],
      ]);
    },
    expected: [
      { name: 'Farid Khan', company: 'Khan Exports', title: 'MD', email: 'farid@khan.example', mobile: '9811100001', alt: '9811100002' },
      // Phone 1 empty: Phone 2 becomes the mobile number and Alternative stays blank (KI-30). "Alternate" is a third phone column and is not imported (spec 2.4).
      { name: 'Gita Rane', company: 'Rane Co', mobile: '9811100012' },
      { name: 'Hari Om', company: 'Om Traders', mobile: '9811100021' },
      { name: 'Indu Sen', company: 'Sen Co', mobile: '9811100031' },
    ],
  },
  {
    id: '04-full-name',
    title: 'One "Full Name" column',
    async build(dir) {
      return writeCsv(at(dir, '04-full-name.csv'), [
        ['Full Name', 'Job Title', 'Organisation', 'Mobile No.', 'Email ID', 'Notes'],
        ['Dr. Priya Menon', 'Chief Medical Officer', 'Menon Hospital', '9822200001', 'priya@menon.example', 'Met at expo'],
        ["Mary-Jane O'Neil", 'Buyer', 'Neil & Co', '+44 7700 900123', 'mj@neil.example', ''],
        ['Prince', 'Singer', 'Purple Records', '', '', ''],
        ['  Rahul   Verma  ', 'Head', 'Verma Group', '9822200004', '', 'Call back'],
      ]);
    },
    expected: [
      { name: 'Dr. Priya Menon', company: 'Menon Hospital', title: 'Chief Medical Officer', mobile: '9822200001', email: 'priya@menon.example', notes: 'Met at expo' },
      { name: "Mary-Jane O'Neil", company: 'Neil & Co', title: 'Buyer', mobile: '+44 7700 900123', email: 'mj@neil.example' },
      { name: 'Prince', company: 'Purple Records', title: 'Singer' },
      { name: 'Rahul Verma', company: 'Verma Group', title: 'Head', mobile: '9822200004', notes: 'Call back' },
    ],
  },
  {
    id: '05-banner-blank-rows',
    title: 'Title banner and blank rows above the headings, footer row',
    async build(dir) {
      return writeXlsx(at(dir, '05-banner.xlsx'), [
        {
          name: 'Q4',
          rows: [
            ['Q4 prospects - confidential'],
            [],
            ['Exported 2026-12-01 by Sales Ops', null, null, 'Region: West'],
            [],
            ['Sr No', 'Name', 'Company', 'Mobile', 'Email'],
            [1, 'Jaya Iyer', 'Iyer Foods', '9833300001', 'jaya@iyer.example'],
            [2, 'Kiran Bose', 'Bose Bakers', '9833300002', null],
            [],
            [3, 'Lata Nene', 'Nene Dairy', null, 'lata@nene.example'],
            ['Total records: 3'],
          ],
        },
      ]);
    },
    expected: [
      { name: 'Jaya Iyer', company: 'Iyer Foods', mobile: '9833300001', email: 'jaya@iyer.example' },
      { name: 'Kiran Bose', company: 'Bose Bakers', mobile: '9833300002' },
      { name: 'Lata Nene', company: 'Nene Dairy', email: 'lata@nene.example' },
    ],
  },
  {
    id: '06-messy-headings',
    title: 'Different order, mixed case, underscores, abbreviations',
    async build(dir) {
      return writeCsv(at(dir, '06-messy.csv'), [
        ['Comments', 'E_Mail', 'LNAME', 'fName', 'ORG', 'Designation', 'CELL', 'alt_phone', 'Linkedin_Id'],
        ['Wants a quote', 'manoj@gupta.example', 'Gupta', 'Manoj', 'Gupta Steel', 'Director', '9844400001', '9844400002', 'https://linkedin.com/in/manoj-gupta'],
        ['', 'neha@kapoor.example', 'Kapoor', 'Neha', 'Kapoor Cables', '', '9844400011', '', ''],
      ]);
    },
    expected: [
      { name: 'Manoj Gupta', company: 'Gupta Steel', title: 'Director', email: 'manoj@gupta.example', mobile: '9844400001', alt: '9844400002', linkedin: 'https://linkedin.com/in/manoj-gupta', notes: 'Wants a quote' },
      { name: 'Neha Kapoor', company: 'Kapoor Cables', email: 'neha@kapoor.example', mobile: '9844400011' },
    ],
  },
  {
    id: '07-no-heading-row',
    title: 'No heading row at all',
    async build(dir) {
      return writeCsv(at(dir, '07-no-heading.csv'), [
        ['Omar Farooq', 'Farooq Motors', 'GM', '9855500001', 'omar@farooq.example', 'https://www.linkedin.com/in/omar-farooq'],
        ['Pooja Reddy', 'Reddy Rice', 'Owner', '9855500002', 'pooja@reddy.example', ''],
        ['Qasim Ali', 'Ali Auto', 'CEO', '9855500003', '', ''],
      ]);
    },
    // Company and title cannot be known without headings; name, phone, email and LinkedIn can.
    expected: [
      { name: 'Omar Farooq', mobile: '9855500001', email: 'omar@farooq.example', linkedin: 'https://www.linkedin.com/in/omar-farooq' },
      { name: 'Pooja Reddy', mobile: '9855500002', email: 'pooja@reddy.example' },
      { name: 'Qasim Ali', mobile: '9855500003' },
    ],
  },
  {
    id: '08-phone-formats',
    title: 'Phone formats: numbers, floats, +code, punctuation, two in a cell',
    async build(dir) {
      const rows: Cell[][] = [
        ['Name', 'Mobile', 'Alternate Number'],
        ['Case a numeric', 9876543210, null],
        ['Case b numeric intl', 919876543211, null],
        ['Case c scientific', '9.19876543212E+11', null],
        ['Case d float text', '9876543213.0', null],
        ['Case e plus spaces', '+91 98765 43214', null],
        ['Case f brackets', '(022) 2345-6789', null],
        ['Case g us', '+1 (415) 555-0132', null],
        ['Case h dash', '98765-43215', null],
        ['Case i comma', '98765 43216, 98765 43217', null],
        ['Case j slash', '98765 43218 / 022-23456790', null],
        ['Case k newline', '98765 43219\n98765 43220', null],
        ['Case l leading zero', '09876543221', null],
        ['Case m three numbers', '9876543223, 9876543224, 9876543225', null],
        ['Case n placeholder', 'N/A', null],
        ['Case o apostrophe', "'9876543229", null],
        ['Case p same in alt', '9876543230', '9876543230'],
        ['Case q or', '+91-98765-43227 or +91-98765-43228', null],
        ['Case r lost digits', '9.19876E+11', null],
        ['Case s extension', '9876543231 ext 12', null],
        ['Case t both columns', 9876543232, '98765 43233'],
        ['Case u semicolon', '9876543234;9876543235', null],
        ['Case v number 2 in alt as float', null, 9876543236],
        ['Case w long scientific real number', 9.19876543237e11, null],
      ];
      return writeXlsx(at(dir, '08-phones.xlsx'), [{ name: 'Phones', rows }]);
    },
    expected: [
      { name: 'Case a numeric', mobile: '9876543210' },
      { name: 'Case b numeric intl', mobile: '919876543211' },
      { name: 'Case c scientific', mobile: '919876543212' },
      { name: 'Case d float text', mobile: '9876543213' },
      { name: 'Case e plus spaces', mobile: '+91 98765 43214' },
      { name: 'Case f brackets', mobile: '(022) 2345-6789' },
      { name: 'Case g us', mobile: '+1 (415) 555-0132' },
      { name: 'Case h dash', mobile: '98765-43215' },
      { name: 'Case i comma', mobile: '98765 43216', alt: '98765 43217' },
      { name: 'Case j slash', mobile: '98765 43218', alt: '022-23456790' },
      { name: 'Case k newline', mobile: '98765 43219', alt: '98765 43220' },
      { name: 'Case l leading zero', mobile: '09876543221' },
      { name: 'Case m three numbers', mobile: '9876543223', alt: '9876543224' },
      { name: 'Case n placeholder' },
      { name: 'Case o apostrophe', mobile: '9876543229' },
      { name: 'Case p same in alt', mobile: '9876543230' },
      { name: 'Case q or', mobile: '+91-98765-43227', alt: '+91-98765-43228' },
      // Case r: digits are gone for good; the row is reported as an error and not imported.
      // Case s: the extension is dropped with a warning and the main number is kept (KI-32).
      { name: 'Case s extension', mobile: '9876543231' },
      { name: 'Case t both columns', mobile: '9876543232', alt: '98765 43233' },
      { name: 'Case u semicolon', mobile: '9876543234', alt: '9876543235' },
      { name: 'Case v number 2 in alt as float', mobile: '9876543236' },
      { name: 'Case w long scientific real number', mobile: '919876543237' },
    ],
  },
  {
    id: '09-same-person-rows',
    title: 'Same person on several rows with different phones',
    async build(dir) {
      return writeCsv(at(dir, '09-same-person.csv'), [
        ['Name', 'Company', 'Mobile', 'Email', 'LinkedIn', 'Remarks'],
        ['Ravi Kumar', 'Acme Ltd', '9000000001', 'ravi@acme.example', 'https://www.linkedin.com/in/ravi-kumar', 'Remark A'],
        ['Ravi Kumar', 'Acme Ltd', '9000000002', '', '', 'Remark B'],
        ['ravi  kumar', 'ACME LTD', '9000000003', '', '', 'Remark C'],
        ['Sita Rao', 'Acme Ltd', '9000000010', 'info@acme.example', '', ''],
        ['Tom Lee', 'Acme Ltd', '9000000011', 'info@acme.example', '', ''],
        ['Uma Das', 'Beta Co', '', 'uma@beta.example', 'https://linkedin.com/in/uma-das/', ''],
        ['Uma Das', 'Beta Co', '9000000020', '', 'http://www.linkedin.com/in/uma-das?trk=x', 'Remark U'],
        ['Vik Rao', 'Beta Co', '9000000021', '', '', ''],
        ['Wes Day', 'Gamma', '9000000030', '', '', 'same'],
        ['Wes Day', 'Gamma', '9000000031', '', '', 'same'],
      ]);
    },
    expected: [
      { name: 'Ravi Kumar', company: 'Acme Ltd', email: 'ravi@acme.example', mobile: '9000000001', alt: '9000000002', linkedin: 'https://www.linkedin.com/in/ravi-kumar', notes: 'Remark A\nRemark B\nRemark C' },
      { name: 'Sita Rao', company: 'Acme Ltd', email: 'info@acme.example', mobile: '9000000010' },
      // Tom Lee shares a mailbox with Sita Rao: not merged, but listed as a duplicate and skipped unless the user chooses otherwise.
      { name: 'Uma Das', company: 'Beta Co', email: 'uma@beta.example', mobile: '9000000020', linkedin: 'https://linkedin.com/in/uma-das/', notes: 'Remark U' },
      { name: 'Vik Rao', company: 'Beta Co', mobile: '9000000021' },
      { name: 'Wes Day', company: 'Gamma', mobile: '9000000030', alt: '9000000031', notes: 'same' },
    ],
  },
  {
    id: '10a-csv-bom-semicolon-unicode',
    title: 'CSV: UTF-8 BOM, semicolons, accents, non-Latin, quotes, line breaks',
    async build(dir) {
      return writeCsv(
        at(dir, '10a-bom-semicolon.csv'),
        [
          ['First Name', 'Last Name', 'Title', 'Company Name', 'Email', 'Mobile Phone', 'Person Linkedin Url', 'Remarks'],
          ['José', 'Álvarez', 'Director Técnico', 'Müller & Söhne, GmbH', 'jose@example.es', '+34 612 345 678', 'https://www.linkedin.com/in/jose', 'Line one\nline two, with comma; and semicolon'],
          ['李', '雷', '经理', '北京科技有限公司', 'lilei@example.cn', '+86 138 0013 8000', '', 'He said "call me"'],
          ['Мария', 'Иванова', 'Директор', 'ООО Ромашка', '', '+7 495 123-45-67', '', ''],
          ['Zoë', "O'Brien-Smith", 'CFO', 'Brien\nSmith Ltd', '', '', '', ''],
        ],
        { delimiter: ';', bom: true },
      );
    },
    expected: [
      { name: 'José Álvarez', company: 'Müller & Söhne, GmbH', title: 'Director Técnico', email: 'jose@example.es', mobile: '+34 612 345 678', linkedin: 'https://www.linkedin.com/in/jose', notes: 'Line one\nline two, with comma; and semicolon' },
      { name: '李 雷', company: '北京科技有限公司', title: '经理', email: 'lilei@example.cn', mobile: '+86 138 0013 8000', notes: 'He said "call me"' },
      { name: 'Мария Иванова', company: 'ООО Ромашка', title: 'Директор', mobile: '+7 495 123-45-67' },
      { name: "Zoë O'Brien-Smith", company: 'Brien Smith Ltd', title: 'CFO' },
    ],
  },
  {
    id: '10b-csv-windows-1252',
    title: 'CSV saved in the Windows (1252) encoding',
    async build(dir) {
      const file = at(dir, '10b-cp1252.csv');
      const text = 'Name,Company,Mobile,Email\r\nRené Dupré,Café Société,+33 6 12 34 56 78,rene@example.fr\r\n';
      // Latin-1 bytes for the accented letters (windows-1252 agrees with them here).
      fs.writeFileSync(file, Buffer.from(text, 'latin1'));
      return file;
    },
    expected: [{ name: 'René Dupré', company: 'Café Société', mobile: '+33 6 12 34 56 78', email: 'rene@example.fr' }],
  },
  {
    id: '10c-csv-utf16',
    title: 'CSV saved as UTF-16 with a byte-order mark',
    async build(dir) {
      const file = at(dir, '10c-utf16.csv');
      const text = 'Name,Company,Mobile\r\nŁukasz Nowak,Zażółć Sp. z o.o.,+48 600 100 200\r\n';
      fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
      return file;
    },
    expected: [{ name: 'Łukasz Nowak', company: 'Zażółć Sp. z o.o.', mobile: '+48 600 100 200' }],
  },
  {
    id: '11a-two-sheets-cover-first',
    title: 'Workbook: a cover sheet first, then Leads and Archive',
    async build(dir) {
      return writeXlsx(at(dir, '11a-cover.xlsx'), [
        { name: 'Read me', rows: [['How to use this file'], ['Fill the Leads sheet. Do not edit the Archive sheet.'], ['Contact: ops@example.com']] },
        { name: 'Leads', rows: [['Name', 'Company', 'Mobile'], ['Sana Qureshi', 'Qureshi Co', '9866600001'], ['Tara Bhat', 'Bhat Co', '9866600002']] },
        { name: 'Archive', rows: [['Name', 'Company', 'Mobile'], ['Old Person', 'Old Co', '9866600099']] },
      ]);
    },
    // No manual choice: the app opens the Leads sheet by itself and says so (KI-35a).
    mapText: [/The first sheet "Read me" has no column that holds contact names, so "Leads"/, /Only the sheet "Leads" will be imported\. Not imported: "Read me", "Archive"/],
    resultText: [/Imported the sheet "Leads"\. The other sheets were not imported: "Read me", "Archive"/],
    expected: [
      { name: 'Sana Qureshi', company: 'Qureshi Co', mobile: '9866600001' },
      { name: 'Tara Bhat', company: 'Bhat Co', mobile: '9866600002' },
    ],
  },
  {
    id: '11b-two-data-sheets',
    title: 'Workbook with two data sheets (the app opens the first)',
    async build(dir) {
      return writeXlsx(at(dir, '11b-two-data.xlsx'), [
        { name: 'North', rows: [['Name', 'Company', 'Mobile'], ['Uday North', 'North Co', '9877700001']] },
        { name: 'South', rows: [['Name', 'Company', 'Mobile'], ['Vani South', 'South Co', '9877700002']] },
      ]);
    },
    mapText: [/This file has 2 sheets\. Only the sheet "North" will be imported\. Not imported: "South"/],
    resultText: [/Imported the sheet "North"\. The other sheet was not imported: "South"/],
    expected: [{ name: 'Uday North', company: 'North Co', mobile: '9877700001' }],
  },
  {
    id: '13-hyperlink-cells',
    title: 'Cells that hold a link with different display text',
    async build(dir) {
      return writeXlsx(at(dir, '13-hyperlinks.xlsx'), [
        {
          name: 'Links',
          rows: [
            ['Name', 'Company', 'Email', 'LinkedIn', 'Mobile'],
            ['Yash Link', 'Link Co', { text: 'yash@link.example', hyperlink: 'mailto:yash@link.example' }, { text: 'View profile', hyperlink: 'https://www.linkedin.com/in/yash-link' }, '9888800001'],
            ['Zara Link', 'Link Co', { text: 'Email Zara', hyperlink: 'mailto:zara@link.example' }, { text: 'linkedin.com/in/zara-link', hyperlink: 'https://www.linkedin.com/in/zara-link' }, '9888800002'],
          ],
        },
      ]);
    },
    expected: [
      { name: 'Yash Link', company: 'Link Co', email: 'yash@link.example', linkedin: 'https://www.linkedin.com/in/yash-link', mobile: '9888800001' },
      { name: 'Zara Link', company: 'Link Co', email: 'zara@link.example', linkedin: 'linkedin.com/in/zara-link', mobile: '9888800002' },
    ],
  },
  {
    id: '14-crm-export-trap-headings',
    title: 'CRM export with owner, domain, status and date columns',
    async build(dir) {
      return writeCsv(at(dir, '14-crm-export.csv'), [
        ['Record ID', 'Account Owner', 'First Name', 'Last Name', 'Email', 'Company Domain Name', 'Company Name', 'Phone Number', 'Mobile Phone Number', 'Job Title', 'Lead Status', 'Contact owner', 'City', 'Create Date', 'Last Activity Date', 'Lifecycle Stage', 'Number of Employees', 'Account Notes'],
        ['101', 'Sam Seller', 'Aarav', 'Singh', 'aarav@singh.example', 'singh.example', 'Singh Steel', '+91 11 4000 0001', '+91 98100 00001', 'GM', 'Open', 'Rita Rep', 'Delhi', '2026-01-01', '2026-02-02', 'Lead', '120', 'prefers evenings'],
        ['102', 'Sam Seller', 'Bhavna', 'Sethi', 'bhavna@sethi.example', 'sethi.example', 'Sethi Silks', '', '+91 98100 00002', 'Owner', 'New', 'Rita Rep', 'Agra', '2026-01-03', '', 'Lead', '10', ''],
      ]);
    },
    expected: [
      { name: 'Aarav Singh', company: 'Singh Steel', title: 'GM', email: 'aarav@singh.example', mobile: '+91 11 4000 0001', alt: '+91 98100 00001', notes: 'prefers evenings' },
      { name: 'Bhavna Sethi', company: 'Sethi Silks', title: 'Owner', email: 'bhavna@sethi.example', mobile: '+91 98100 00002' },
    ],
  },
  {
    id: '15-blanks-and-placeholders',
    title: 'Blank cells, placeholders, invalid rows, whitespace',
    async build(dir) {
      return writeXlsx(at(dir, '15-blanks.xlsx'), [
        {
          name: 'Data',
          rows: [
            ['Name', 'Company', 'Title', 'Mobile', 'Email', 'LinkedIn', 'Remarks'],
            ['Blank Cells', null, null, '9899900001', null, null, null],
            ['Whitespace Cells', '   ', '  ', '9899900002', '  ', '  ', '   '],
            ['Placeholder Email', 'Ph Co', 'N/A', '9899900003', 'N/A', '-', 'none'],
            ['Dash Phone', 'Dash Co', '-', '-', 'dash@example.com', null, null],
            [null, null, null, '9899900005', null, null, null],
            [null, 'Only Company', null, null, null, null, null],
            ['Bad Email', 'Bad Co', null, '9899900007', 'abc@', null, null],
            ['No Contact Info', 'Nada Co', null, null, null, null, null],
            [null, null, null, null, null, null, null],
            ['Linkedin No Scheme', 'Li Co', null, '9899900010', null, 'linkedin.com/in/no-scheme', null],
          ],
        },
      ]);
    },
    expected: [
      { name: 'Blank Cells', mobile: '9899900001' },
      { name: 'Whitespace Cells', mobile: '9899900002' },
      // "N/A", "-" and "none" in the title, LinkedIn and remarks cells are blank too (KI-33).
      { name: 'Placeholder Email', company: 'Ph Co', mobile: '9899900003' },
      { name: 'Dash Phone', company: 'Dash Co', email: 'dash@example.com' },
      { name: 'No Contact Info', company: 'Nada Co' },
      { name: 'Linkedin No Scheme', company: 'Li Co', mobile: '9899900010', linkedin: 'linkedin.com/in/no-scheme' },
    ],
  },
  {
    id: '16-camel-case-headings',
    title: 'Headings written in camelCase (scraper style)',
    async build(dir) {
      return writeCsv(at(dir, '16-camel.csv'), [
        ['profileUrl', 'fullName', 'firstName', 'lastName', 'companyName', 'jobTitle', 'phoneNumber', 'emailAddress', 'companyUrl', 'location'],
        ['https://www.linkedin.com/in/abe-lincoln', 'Abe Lincoln', 'Abe', 'Lincoln', 'Lincoln Logs', 'Founder', '+1 555 010 0001', 'abe@lincoln.example', 'https://lincoln.example', 'Springfield'],
        ['https://www.linkedin.com/in/bea-arthur', 'Bea Arthur', 'Bea', 'Arthur', 'Arthur Antiques', 'Curator', '+1 555 010 0002', '', '', 'Boston'],
      ]);
    },
    expected: [
      { name: 'Abe Lincoln', company: 'Lincoln Logs', title: 'Founder', mobile: '+1 555 010 0001', email: 'abe@lincoln.example', linkedin: 'https://www.linkedin.com/in/abe-lincoln' },
      { name: 'Bea Arthur', company: 'Arthur Antiques', title: 'Curator', mobile: '+1 555 010 0002', linkedin: 'https://www.linkedin.com/in/bea-arthur' },
    ],
  },
  {
    id: '17-local-style-sheet',
    title: 'Local-style headings: Name of Person, Name of Company, Mob, Contact (holds a phone)',
    async build(dir) {
      return writeXlsx(at(dir, '17-local-style.xlsx'), [
        {
          name: 'Sheet1',
          rows: [
            ['S.No', 'Name of Person', 'Designation', 'Name of Company', 'Contact', 'Mob', 'E-mail ID', 'Remark', 'Call Status', 'Feedback'],
            [1, 'Rajesh Kumar', 'Purchase Head', 'Kumar Industries', '0141-2345678', '9414000001', 'rajesh@kumar.example', 'Interested', 'Connected', 'Send price list'],
            [2, 'Sunita Devi', 'Owner', 'Devi Handicrafts', '0141-2345679', '9414000002', '', '', 'DNP', ''],
          ],
        },
      ]);
    },
    expected: [
      // "Remark" and "Feedback" are both notes columns: their text is joined, in column order (KI-31).
      { name: 'Rajesh Kumar', company: 'Kumar Industries', title: 'Purchase Head', mobile: '0141-2345678', alt: '9414000001', email: 'rajesh@kumar.example', notes: 'Interested\nSend price list' },
      { name: 'Sunita Devi', company: 'Devi Handicrafts', title: 'Owner', mobile: '0141-2345679', alt: '9414000002' },
    ],
  },
  {
    id: '18-lead-tool-two-emails-hq-phone-nbsp',
    title: 'Lead-tool export: Email 1 / Email 2, HQ phone, non-breaking spaces in headings',
    async build(dir) {
      return writeCsv(at(dir, '18-lead-tool.csv'), [
        ['First Name', 'Last Name', 'Job Title', 'Company', 'Email 1', 'Email 2', 'Direct Phone Number', 'Mobile phone', 'Company HQ Phone', 'LinkedIn Contact Profile URL', 'Management Level', 'Job Function'],
        ['Cleo', 'Patra', 'VP', 'Nile Corp', 'cleo@nile.example', 'cleo.personal@example.com', '+20 2 1000 0001', '+20 100 000 0001', '+20 2 1000 0000', 'https://www.linkedin.com/in/cleo-patra', 'VP-Level', 'Sales'],
        ['Dario', 'Rossi', 'CTO', 'Roma Spa', 'dario@roma.example', '', '', '+39 333 000 0002', '+39 06 1000 0000', '', 'C-Level', 'IT'],
      ]);
    },
    expected: [
      { name: 'Cleo Patra', company: 'Nile Corp', title: 'VP', email: 'cleo@nile.example', mobile: '+20 2 1000 0001', alt: '+20 100 000 0001', linkedin: 'https://www.linkedin.com/in/cleo-patra' },
      { name: 'Dario Rossi', company: 'Roma Spa', title: 'CTO', email: 'dario@roma.example', mobile: '+39 333 000 0002' },
    ],
  },
  {
    id: '19-contact-column-is-phone',
    title: 'A column headed "Contact" that holds phones, and long and short notes',
    async build(dir) {
      return writeCsv(at(dir, '19-contact-phone.csv'), [
        ['Name', 'Company', 'Contact', 'Notes'],
        ['Elena Petrova', 'Petrov Ltd', '9977700001', 'Asked to call in the evening after six, wants a quotation for 500 units by Friday'],
        ['Farhan Azmi', 'Azmi Co', '9977700002', 'Short note'],
      ]);
    },
    expected: [
      { name: 'Elena Petrova', company: 'Petrov Ltd', mobile: '9977700001', notes: 'Asked to call in the evening after six, wants a quotation for 500 units by Friday' },
      { name: 'Farhan Azmi', company: 'Azmi Co', mobile: '9977700002', notes: 'Short note' },
    ],
  },
  {
    id: '20-notes-like-columns',
    title: 'Notes-like columns beside the real ones (Company Notes, Lead Owner, Comments + Remarks)',
    async build(dir) {
      return writeCsv(at(dir, '20-notes-like.csv'), [
        ['Name', 'Company Notes', 'Company', 'Lead Owner', 'Mobile', 'Remarks', 'Comments'],
        ['Gus Hall', 'Big account, handle with care', 'Hall Ltd', 'Rita Rep', '9966600001', 'Remark text', 'Comment text'],
      ]);
    },
    // "Company Notes" stays ignored; Remarks and Comments are joined (KI-31).
    expected: [{ name: 'Gus Hall', company: 'Hall Ltd', mobile: '9966600001', notes: 'Remark text\nComment text' }],
  },
  {
    id: '21-fix-pass-mixed',
    title: 'Several notes columns, extensions, placeholders and a lone second phone in one sheet',
    async build(dir) {
      return writeCsv(at(dir, '21-fix-pass.csv'), [
        ['Name', 'Company', 'Title', 'Phone 1', 'Phone 2', 'Remark', 'Feedback', 'Comments', 'LinkedIn'],
        ['Ann Ext', 'Ext Co', 'Buyer', '9770000001 ext 12', '', 'Called', 'Called', 'Call back', 'N/A'],
        ['Ben Second', 'Second Co', 'n/a', '', '9770000012', '', 'Wants a quote', '', '--'],
        ['Cat Real', 'Nano Co', 'Nilgiri Head', '9770000021', '9770000022 (office)', 'None', '', '', 'linkedin.com/in/cat-real'],
      ]);
    },
    mapText: [/"Remark", "Feedback", "Comments" are all joined into Remarks, in column order/],
    expected: [
      { name: 'Ann Ext', company: 'Ext Co', title: 'Buyer', mobile: '9770000001', notes: 'Called\nCall back' },
      { name: 'Ben Second', company: 'Second Co', mobile: '9770000012', notes: 'Wants a quote' },
      { name: 'Cat Real', company: 'Nano Co', title: 'Nilgiri Head', mobile: '9770000021', alt: '9770000022', linkedin: 'linkedin.com/in/cat-real' },
    ],
  },
];

/* ----------------------------------------------------------- limit and bad files */

function bigRows(count: number): string[][] {
  const rows: string[][] = [['First Name', 'Last Name', 'Company Name', 'Mobile Phone', 'Email']];
  for (let i = 1; i <= count; i++) {
    rows.push([`First${i}`, `Last${i}`, `Company ${i % 700}`, `+91 9${String(i).padStart(9, '0')}`, `p${i}@example.com`]);
  }
  return rows;
}

export const LIMIT_CASES: SheetCase[] = [
  { id: '12a-10000-csv', title: '10,000 data rows (CSV)', bigFile: true, build: async (dir) => writeCsv(at(dir, '12a-10000.csv'), bigRows(10000)) },
  {
    id: '12b-10000-xlsx',
    title: '10,000 data rows (xlsx)',
    bigFile: true,
    build: async (dir) => writeXlsx(at(dir, '12b-10000.xlsx'), [{ name: 'Big', rows: bigRows(10000) }]),
  },
  { id: '12c-10001-csv', title: '10,001 data rows (CSV)', bigFile: true, refuse: /10,001 rows/, build: async (dir) => writeCsv(at(dir, '12c-10001.csv'), bigRows(10001)) },
  {
    id: '12d-10001-xlsx',
    title: '10,001 data rows (xlsx)',
    bigFile: true,
    refuse: /10,001 rows/,
    build: async (dir) => writeXlsx(at(dir, '12d-10001.xlsx'), [{ name: 'Big', rows: bigRows(10001) }]),
  },
];

export const BAD_FILES: { id: string; title: string; build(dir: string): Promise<string>; message: RegExp }[] = [
  { id: '12e-empty-xlsx', title: 'Zero-byte .xlsx', build: async (dir) => (fs.writeFileSync(at(dir, '12e-empty.xlsx'), ''), at(dir, '12e-empty.xlsx')), message: /empty/i },
  { id: '12f-empty-csv', title: 'Zero-byte .csv', build: async (dir) => (fs.writeFileSync(at(dir, '12f-empty.csv'), ''), at(dir, '12f-empty.csv')), message: /empty/i },
  { id: '12g-blank-lines-csv', title: 'CSV with only blank lines', build: async (dir) => (fs.writeFileSync(at(dir, '12g-blank.csv'), '\r\n\r\n,,\r\n'), at(dir, '12g-blank.csv')), message: /empty/i },
  { id: '12h-headings-only-xlsx', title: 'xlsx with only headings', build: (dir) => writeXlsx(at(dir, '12h-headings.xlsx'), [{ name: 'S', rows: [['Name', 'Company', 'Mobile']] }]), message: /no rows to import/i },
  { id: '12i-headings-only-csv', title: 'CSV with only headings', build: async (dir) => writeCsv(at(dir, '12i-headings.csv'), [['Name', 'Company', 'Mobile']]), message: /no rows to import/i },
  { id: '12j-text-as-xlsx', title: 'A text file renamed .xlsx', build: async (dir) => (fs.writeFileSync(at(dir, '12j-text.xlsx'), 'Name,Company\r\nA,B\r\n'), at(dir, '12j-text.xlsx')), message: /could not be read/i },
  { id: '12k-binary-as-csv', title: 'Binary data renamed .csv', build: async (dir) => (fs.writeFileSync(at(dir, '12k-binary.csv'), Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 1, 2, 3, 0, 0, 9])), at(dir, '12k-binary.csv')), message: /does not look like a CSV/i },
  {
    id: '12l-wide-150',
    title: 'Very wide sheet (150 columns)',
    build: async (dir) => {
      const head = Array.from({ length: 150 }, (_, i) => (i === 0 ? 'Name' : `Extra ${i}`));
      const row = Array.from({ length: 150 }, (_, i) => (i === 0 ? 'Wide Person' : `v${i}`));
      return writeCsv(at(dir, '12l-wide.csv'), [head, row]);
    },
    message: /more than 100 columns/i,
  },
  {
    id: '12m-oversize',
    title: 'File over 10 MB',
    build: async (dir) => {
      const file = at(dir, '12m-oversize.csv');
      fs.writeFileSync(file, `Name,Notes\r\n${'Big Person,' + 'x'.repeat(1000) + '\r\n'.repeat(1)}`.repeat(1) + ('Big Person,' + 'x'.repeat(1000) + '\r\n').repeat(11000));
      return file;
    },
    message: /larger than 10 MB/i,
  },
  { id: '12n-xls', title: 'Old .xls file', build: async (dir) => (fs.writeFileSync(at(dir, '12n-old.xls'), 'x'), at(dir, '12n-old.xls')), message: /\.xls files are not supported/i },
  { id: '12o-txt', title: 'A .txt file', build: async (dir) => (fs.writeFileSync(at(dir, '12o-leads.txt'), 'Name\nA\n'), at(dir, '12o-leads.txt')), message: /Excel \(\.xlsx\) or CSV/i },
];
