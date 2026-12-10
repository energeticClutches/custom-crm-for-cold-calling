import type { TemplateKind } from '../constants/domain';

export interface Template {
  id: number;
  kind: TemplateKind;
  name: string;
  category: string;
  /** Empty for WhatsApp templates. */
  subject: string;
  body: string;
  updatedAt: string;
}
