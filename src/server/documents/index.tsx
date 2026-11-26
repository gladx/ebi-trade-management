import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PageNumber, TotalPages } from 'takumi-pdf/primitives';

import { ExchangerStatementDocument } from '../../client/components/ExchangerStatementDocument';
import { DocumentFooter, StatementDocument } from '../../client/components/StatementDocument';
import type { ExchangerStatementData, StatementData } from '../../shared/api-types';
import { DEFAULT_SETTINGS, type UserSettings } from '../../shared/format';
import type { DocumentRenderer } from './render';

export { createDocumentRenderer, type DocumentRenderer, type PdfOptions } from './render';

const html = (node: ReactNode) => renderToStaticMarkup(node);

/** Every page's footer band, and the last page's, which adds the closing note above it. */
function footers(s: UserSettings, note: string, formal: boolean) {
  const format = s.digits === 'persian' ? 'persian' : 'decimal';
  const page = (
    <span>
      صفحه <PageNumber format={format} /> از <TotalPages format={format} />
    </span>
  );
  const band = (withNote: boolean) =>
    html(
      <div dir="rtl" className="light bg-white px-11 pt-3 pb-7 font-sans text-[#1c2433]">
        <DocumentFooter note={withNote ? note.trim() || undefined : undefined} page={page} formal={formal} />
      </div>,
    );
  return { footer: band(false), lastFooter: band(true) };
}

/** «صورتحساب» on A4 portrait pages, «صفحه ۱ از ۳» at the bottom of each. */
export function statementPdf(renderer: DocumentRenderer, data: StatementData, settings: UserSettings) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return renderer.pdf(html(<StatementDocument data={data} settings={s} />), {
    margin: { top: 40, bottom: 'auto' },
    ...footers(s, data.statementSettings.notes.footer, data.statementSettings.style === 'formal'),
    title: `صورتحساب ${data.customer.name}`,
  });
}

/** An exchanger's «صورتحساب» (their havalehs and deposits in a period), on A4 pages like the customer's. */
export function exchangerStatementPdf(
  renderer: DocumentRenderer,
  data: ExchangerStatementData,
  settings: UserSettings,
) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return renderer.pdf(html(<ExchangerStatementDocument data={data} settings={s} />), {
    margin: { top: 40, bottom: 'auto' },
    ...footers(s, '', data.style === 'formal'),
    title: `صورتحساب صراف ${data.exchanger.name}`,
  });
}
