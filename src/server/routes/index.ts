import type { Router } from '../http';
import { registerAdminRoutes } from './admin';
import { registerAttachmentRoutes } from './attachments';
import { registerAuthRoutes } from './auth';
import { registerCommentRoutes } from './comments';
import { registerInvoiceRoutes } from './invoices';
import { registerPartyRoutes } from './parties';
import { registerPhotoRoutes } from './photos';
import { registerRecordRoutes } from './records';
import { registerStatementRoutes } from './statements';
import { registerUserRoutes } from './users';

export function registerRoutes(r: Router) {
  r.open('GET', '/api/health', () => ({ ok: true }));
  registerAuthRoutes(r);
  registerUserRoutes(r);
  registerAdminRoutes(r);
  registerPartyRoutes(r);
  registerRecordRoutes(r);
  registerInvoiceRoutes(r);
  registerAttachmentRoutes(r);
  registerCommentRoutes(r);
  registerPhotoRoutes(r);
  registerStatementRoutes(r);
}
